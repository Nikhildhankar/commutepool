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
    normalize_phone,
    verify_password,
)
from app.models.auth import (
    Community,
    CommunityDomain,
    EmailVerification,
    OtpVerification,
    RefreshToken,
    User,
    Vehicle,
)
from app.schemas.auth import OtpVerifyIn, RegisterIn, VehiclePutIn
from app.services.email import EmailSender
from app.services.sms import SmsDeliveryError, SmsSender

bearer_scheme = HTTPBearer(auto_error=False)
REFRESH_REUSE_GRACE_SECONDS = 5


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt


async def _resolve_community_id(db: AsyncSession, email: str | None) -> int:
    if email and "@" in email:
        domain = email.split("@", 1)[1].lower()
        dom_row = await db.scalar(select(CommunityDomain).where(CommunityDomain.domain == domain))
        if dom_row is not None:
            return dom_row.community_id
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
    return open_comm.id


async def register_user(
    db: AsyncSession,
    data: RegisterIn,
    email_sender: EmailSender,
) -> User:
    """Register a user with phone and/or email, matching domain community or default open pool."""
    community_id = await _resolve_community_id(db, data.email)

    if data.email:
        existing_email = await db.scalar(select(User).where(User.email == data.email))
        if existing_email is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "email_exists",
                    "message": "An account with this email already exists.",
                },
            )

    if data.phone:
        existing_phone = await db.scalar(select(User).where(User.phone == data.phone))
        if existing_phone is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "phone_exists",
                    "message": "An account with this phone number already exists.",
                },
            )

    now = datetime.now(UTC)
    verified_at = None if (settings.require_email_verification and data.email) else now

    user = User(
        community_id=community_id,
        email=data.email,
        phone=data.phone,
        phone_verified_at=now if data.phone else None,
        password_hash=hash_password(data.password),
        name=data.name.strip(),
        verified_at=verified_at,
    )
    db.add(user)
    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "account_exists",
                "message": "An account with this email or phone already exists.",
            },
        ) from exc

    if settings.require_email_verification and data.email and verified_at is None:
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


async def send_phone_otp(
    db: AsyncSession,
    phone: str,
    purpose: str,
    sms_sender: SmsSender,
    user_id: int | None = None,
) -> str:
    """Create and dispatch a 6-digit SMS OTP with resend cooldown and uniqueness checks."""
    now = datetime.now(UTC)
    if purpose == "phone_change":
        conflict = await db.scalar(
            select(User).where(
                User.phone == phone,
                User.deleted_at.is_(None),
                User.id != (user_id or -1),
            )
        )
        if conflict is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "phone_exists",
                    "message": "This phone number is already linked to another account.",
                },
            )

    latest = await db.scalar(
        select(OtpVerification)
        .where(
            OtpVerification.phone == phone,
            OtpVerification.purpose == purpose,
            OtpVerification.used_at.is_(None),
        )
        .order_by(OtpVerification.id.desc())
    )
    if latest is not None:
        age = (now - _as_utc(latest.created_at)).total_seconds()
        if age < settings.otp_resend_cooldown_seconds:
            wait_s = max(1, int(settings.otp_resend_cooldown_seconds - age))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "code": "otp_cooldown",
                    "message": f"Please wait {wait_s}s before requesting another code.",
                },
            )

    code = generate_6digit_code()
    otp_row = OtpVerification(
        phone=phone,
        user_id=user_id,
        purpose=purpose,
        code_hash=hash_token(code),
        expires_at=now + timedelta(minutes=settings.otp_expire_minutes),
    )
    db.add(otp_row)
    try:
        await sms_sender.send_otp(phone, code, purpose)
    except SmsDeliveryError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={
                "code": "sms_delivery_failed",
                "message": "Could not deliver SMS OTP right now. Please try again.",
            },
        ) from exc
    await db.commit()
    return code


async def verify_otp_code(
    db: AsyncSession,
    phone: str,
    code: str,
    purposes: tuple[str, ...] = ("login", "register"),
) -> OtpVerification:
    """Verify a 6-digit SMS OTP with expiry and max-attempt lockout."""
    now = datetime.now(UTC)
    record = await db.scalar(
        select(OtpVerification)
        .where(
            OtpVerification.phone == phone,
            OtpVerification.purpose.in_(purposes),
            OtpVerification.used_at.is_(None),
        )
        .order_by(OtpVerification.id.desc())
    )
    if record is None or _as_utc(record.expires_at) < now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "invalid_otp",
                "message": "That OTP is invalid or has expired. Request a new code.",
            },
        )
    if record.attempts >= settings.otp_max_attempts:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={
                "code": "otp_locked",
                "message": "Too many wrong OTP attempts. Please request a new code.",
            },
        )

    if hash_token(code.strip()) != record.code_hash:
        record.attempts += 1
        if record.attempts >= settings.otp_max_attempts:
            record.used_at = now
        await db.commit()
        if record.attempts >= settings.otp_max_attempts:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "code": "otp_locked",
                    "message": "Too many wrong OTP attempts. Please request a new code.",
                },
            )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "invalid_otp",
                "message": "Incorrect OTP code. Please try again.",
            },
        )

    record.used_at = now
    await db.flush()
    return record


async def verify_otp_and_auth(db: AsyncSession, data: OtpVerifyIn) -> User:
    """Verify SMS OTP and log in existing user or register a new phone-verified user."""
    await verify_otp_code(db, data.phone, data.code, purposes=("login", "register"))
    now = datetime.now(UTC)
    user = await db.scalar(
        select(User)
        .options(selectinload(User.vehicle))
        .where(User.phone == data.phone, User.deleted_at.is_(None))
    )
    if user is not None:
        if user.phone_verified_at is None:
            user.phone_verified_at = now
        if user.verified_at is None:
            user.verified_at = now
        await db.commit()
        return user

    if not data.name or not data.name.strip():
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "name_required",
                "message": "Please enter your name to finish creating your account.",
            },
        )

    if data.email:
        email_conflict = await db.scalar(select(User).where(User.email == data.email))
        if email_conflict is not None:
            await db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "email_exists",
                    "message": "An account with this email already exists.",
                },
            )

    community_id = await _resolve_community_id(db, data.email)
    user = User(
        community_id=community_id,
        email=data.email,
        phone=data.phone,
        phone_verified_at=now,
        password_hash=hash_password(data.password) if data.password else None,
        name=data.name.strip(),
        verified_at=now,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


async def authenticate_user(db: AsyncSession, identifier: str, password: str) -> User:
    """Authenticate phone or email + password without revealing whether the account exists."""
    raw = identifier.strip()
    user: User | None = None
    if "@" in raw:
        user = await db.scalar(
            select(User).where(User.email == raw.lower(), User.deleted_at.is_(None))
        )
    else:
        try:
            normalized_phone = normalize_phone(raw)
        except ValueError:
            normalized_phone = None
        if normalized_phone:
            user = await db.scalar(
                select(User).where(User.phone == normalized_phone, User.deleted_at.is_(None))
            )

    if user is None or not user.password_hash:
        dummy_verify(password)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "invalid_credentials",
                "message": "Phone/email or password is incorrect",
            },
        )
    if not verify_password(password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "invalid_credentials",
                "message": "Phone/email or password is incorrect",
            },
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
    seats = 2 if data.vehicle_type in ("motorcycle", "ev_2w") else data.seats
    vehicle = await db.scalar(select(Vehicle).where(Vehicle.user_id == user.id))
    if vehicle is None:
        vehicle = Vehicle(
            user_id=user.id,
            make=data.make.strip(),
            colour=data.colour.strip(),
            plate=data.plate.strip().upper(),
            seats=seats,
            vehicle_type=data.vehicle_type,
            engine_cc=data.engine_cc,
        )
        db.add(vehicle)
    else:
        vehicle.make = data.make.strip()
        vehicle.colour = data.colour.strip()
        vehicle.plate = data.plate.strip().upper()
        vehicle.seats = seats
        vehicle.vehicle_type = data.vehicle_type
        vehicle.engine_cc = data.engine_cc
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
