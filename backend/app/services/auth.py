from datetime import UTC, datetime, timedelta
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import settings
from app.core.db import get_db
from app.core.security import (
    create_access_token,
    decode_access_token,
    dummy_verify,
    generate_6digit_code,
    generate_opaque_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.models.auth import (
    Community,
    CommunityDomain,
    EmailVerification,
    RefreshToken,
    User,
    Vehicle,
)
from app.schemas.auth import RegisterIn, VehiclePutIn
from app.services.email import EmailSender

bearer_scheme = HTTPBearer(auto_error=False)
REFRESH_REUSE_GRACE_SECONDS = 5


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt


async def register_user(
    db: AsyncSession,
    data: RegisterIn,
    email_sender: EmailSender,
) -> User:
    """Register a user with any valid email, matching domain community or default open pool."""
    domain = data.email.split("@", 1)[1].lower()
    dom_row = await db.scalar(select(CommunityDomain).where(CommunityDomain.domain == domain))
    if dom_row is not None:
        community_id = dom_row.community_id
    else:
        open_comm = await db.scalar(select(Community).where(Community.name == "CommutePool Open"))
        if open_comm is None:
            open_comm = Community(name="CommutePool Open", timezone=settings.tz)
            db.add(open_comm)
            try:
                await db.flush()
            except IntegrityError:
                await db.rollback()
                open_comm = await db.scalar(
                    select(Community).where(Community.name == "CommutePool Open")
                )
        community_id = open_comm.id

    existing = await db.scalar(select(User).where(User.email == data.email))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "email_exists",
                "message": "An account with this email already exists.",
            },
        )

    user = User(
        community_id=community_id,
        email=data.email,
        password_hash=hash_password(data.password),
        name=data.name.strip(),
        verified_at=None if settings.require_email_verification else datetime.now(UTC),
    )
    db.add(user)
    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "email_exists",
                "message": "An account with this email already exists.",
            },
        ) from exc

    if settings.require_email_verification:
        await _create_and_send_verification(db, user, email_sender)
    await db.commit()
    await db.refresh(user)
    return user


async def _create_and_send_verification(
    db: AsyncSession,
    user: User,
    email_sender: EmailSender,
) -> None:
    code = generate_6digit_code()
    verification = EmailVerification(
        user_id=user.id,
        code_hash=hash_token(code),
        expires_at=datetime.now(UTC)
        + timedelta(minutes=settings.verification_code_expire_minutes),
    )
    db.add(verification)
    await email_sender.send_verification(user.email, user.name, code)


async def resend_verification(
    db: AsyncSession,
    email: str,
    email_sender: EmailSender,
) -> None:
    """Issue a new verification code if the user exists and is not yet verified."""
    normalized = email.strip().lower()
    user = await db.scalar(select(User).where(User.email == normalized, User.deleted_at.is_(None)))
    if user is None or user.verified_at is not None:
        return
    await _create_and_send_verification(db, user, email_sender)
    await db.commit()


async def verify_email_code(db: AsyncSession, email: str, code: str) -> User:
    """Verify a 6-digit code within its 30-minute window."""
    normalized = email.strip().lower()
    user = await db.scalar(select(User).where(User.email == normalized, User.deleted_at.is_(None)))
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "invalid_code",
                "message": "That code is not valid or has expired.",
            },
        )

    now = datetime.now(UTC)
    code_h = hash_token(code.strip())
    record = await db.scalar(
        select(EmailVerification)
        .where(
            EmailVerification.user_id == user.id,
            EmailVerification.code_hash == code_h,
            EmailVerification.used_at.is_(None),
        )
        .order_by(EmailVerification.id.desc())
    )
    if record is None or _as_utc(record.expires_at) < now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "invalid_code",
                "message": "That code is not valid or has expired.",
            },
        )

    record.used_at = now
    if user.verified_at is None:
        user.verified_at = now
    await db.commit()
    return user


async def authenticate_user(db: AsyncSession, email: str, password: str) -> User:
    """Authenticate email + password without revealing whether the email exists."""
    normalized = email.strip().lower()
    user = await db.scalar(select(User).where(User.email == normalized, User.deleted_at.is_(None)))
    if user is None:
        dummy_verify(password)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "invalid_credentials", "message": "Email or password is incorrect"},
        )
    if not verify_password(password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "invalid_credentials", "message": "Email or password is incorrect"},
        )
    return user


async def issue_tokens(db: AsyncSession, user: User) -> tuple[str, str]:
    """Create access JWT and persisted opaque refresh token."""
    raw_refresh = generate_opaque_token()
    token_row = RefreshToken(
        user_id=user.id,
        token_hash=hash_token(raw_refresh),
        expires_at=datetime.now(UTC) + timedelta(days=settings.refresh_token_expire_days),
    )
    db.add(token_row)
    await db.commit()
    access = create_access_token(user.id, user.community_id)
    return access, raw_refresh


async def rotate_refresh_token(db: AsyncSession, raw_refresh: str) -> tuple[str, str]:
    """Rotate refresh token with reuse detection (5-second grace window)."""
    token_h = hash_token(raw_refresh)
    row = await db.scalar(
        select(RefreshToken).where(RefreshToken.token_hash == token_h).with_for_update()
    )
    now = datetime.now(UTC)

    if row is None or _as_utc(row.expires_at) < now:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "invalid_refresh", "message": "Session expired. Please log in again."},
        )

    if row.revoked_at is not None:
        revoked_age = (now - _as_utc(row.revoked_at)).total_seconds()
        if revoked_age > REFRESH_REUSE_GRACE_SECONDS:
            # Reuse detected: revoke all active refresh tokens for this user
            await db.execute(
                update(RefreshToken)
                .where(RefreshToken.user_id == row.user_id, RefreshToken.revoked_at.is_(None))
                .values(revoked_at=now)
            )
            await db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "refresh_reused", "message": "Session expired. Please log in again."},
        )

    user = await db.scalar(select(User).where(User.id == row.user_id, User.deleted_at.is_(None)))
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid session")

    new_raw = generate_opaque_token()
    new_row = RefreshToken(
        user_id=user.id,
        token_hash=hash_token(new_raw),
        expires_at=now + timedelta(days=settings.refresh_token_expire_days),
    )
    db.add(new_row)
    await db.flush()

    row.revoked_at = now
    row.replaced_by = new_row.id
    await db.commit()

    return create_access_token(user.id, user.community_id), new_raw


async def revoke_refresh_token(db: AsyncSession, raw_refresh: str | None) -> None:
    """Revoke a refresh token on logout."""
    if not raw_refresh:
        return
    token_h = hash_token(raw_refresh)
    row = await db.scalar(select(RefreshToken).where(RefreshToken.token_hash == token_h))
    if row is not None and row.revoked_at is None:
        row.revoked_at = datetime.now(UTC)
        await db.commit()


async def upsert_vehicle(db: AsyncSession, user: User, data: VehiclePutIn) -> Vehicle:
    """Create or update a driver's vehicle."""
    vehicle = await db.scalar(select(Vehicle).where(Vehicle.user_id == user.id))
    if vehicle is None:
        vehicle = Vehicle(
            user_id=user.id,
            make=data.make.strip(),
            colour=data.colour.strip(),
            plate=data.plate.strip().upper(),
            seats=data.seats,
        )
        db.add(vehicle)
    else:
        vehicle.make = data.make.strip()
        vehicle.colour = data.colour.strip()
        vehicle.plate = data.plate.strip().upper()
        vehicle.seats = data.seats
    await db.commit()
    await db.refresh(vehicle)
    return vehicle


async def get_current_user(
    creds: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> User:
    """Resolve authenticated user from Bearer JWT."""
    if creds is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    try:
        payload = decode_access_token(creds.credentials)
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token"
        ) from exc

    user = await db.scalar(
        select(User)
        .options(selectinload(User.vehicle))
        .where(User.id == user_id, User.deleted_at.is_(None))
    )
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    return user


async def get_current_verified_user(
    user: Annotated[User, Depends(get_current_user)],
) -> User:
    """Enforce F-02 when require_email_verification is enabled."""
    if settings.require_email_verification and user.verified_at is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "email_not_verified",
                "message": "Please verify your email before continuing.",
            },
        )
    return user
