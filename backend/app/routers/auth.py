from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.db import get_db
from app.core.rate_limit import rate_limiter
from app.schemas.auth import (
    LoginIn,
    OtpSendIn,
    OtpVerifyIn,
    RegisterIn,
    ResendIn,
    TokenOut,
    VerifyIn,
)
from app.services.auth import (
    authenticate_user,
    issue_tokens,
    register_user,
    resend_verification,
    revoke_refresh_token,
    rotate_refresh_token,
    send_phone_otp,
    verify_email_code,
    verify_otp_and_auth,
)
from app.services.email import EmailSender, get_email_sender
from app.services.sms import SmsSender, get_sms_sender

router = APIRouter(prefix="/auth", tags=["auth"])
REFRESH_COOKIE_NAME = "commutepool_refresh"


def _set_refresh_cookie(response: Response, raw_refresh: str) -> None:
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=raw_refresh,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        max_age=settings.refresh_token_expire_days * 86400,
        path="/",
    )


@router.post("/otp/send")
async def otp_send(
    body: OtpSendIn,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    sms_sender: Annotated[SmsSender, Depends(get_sms_sender)],
) -> dict:
    client_ip = request.client.host if request.client else "unknown"
    rate_limiter.check(f"otp_ip:{client_ip}", max_attempts=10, window_seconds=60)
    rate_limiter.check(f"otp_phone:{body.phone}", max_attempts=5, window_seconds=300)
    code = await send_phone_otp(db, body.phone, body.purpose, sms_sender)
    payload: dict = {"sent": True, "phone": body.phone}
    if (
        settings.env.lower() != "production"
        and settings.allow_dev_otp
        and settings.sms_provider.strip().lower() == "console"
    ):
        payload["dev_otp"] = code
    return payload


@router.post("/otp/verify", response_model=TokenOut)
async def otp_verify(
    body: OtpVerifyIn,
    request: Request,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TokenOut:
    client_ip = request.client.host if request.client else "unknown"
    rate_limiter.check(f"otp_verify_ip:{client_ip}", max_attempts=10, window_seconds=60)
    rate_limiter.check(f"otp_verify_phone:{body.phone}", max_attempts=10, window_seconds=300)
    user = await verify_otp_and_auth(db, body)
    access_token, raw_refresh = await issue_tokens(db, user)
    _set_refresh_cookie(response, raw_refresh)
    return TokenOut(access_token=access_token)


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(
    body: RegisterIn,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    email_sender: Annotated[EmailSender, Depends(get_email_sender)],
) -> dict:
    client_ip = request.client.host if request.client else "unknown"
    rate_limiter.check(f"register:{client_ip}")
    user = await register_user(db, body, email_sender)
    return {
        "id": user.id,
        "phone": user.phone,
        "email": user.email,
        "verified": user.verified_at is not None,
    }


@router.post("/verify")
async def verify(
    body: VerifyIn,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    client_ip = request.client.host if request.client else "unknown"
    rate_limiter.check(f"verify:{client_ip}")
    user = await verify_email_code(db, body.email, body.code)
    return {"verified": True, "user_id": user.id}


@router.post("/resend", status_code=status.HTTP_202_ACCEPTED)
async def resend(
    body: ResendIn,
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    email_sender: Annotated[EmailSender, Depends(get_email_sender)],
) -> dict:
    client_ip = request.client.host if request.client else "unknown"
    rate_limiter.check(f"resend:{client_ip}")
    await resend_verification(db, body.email, email_sender)
    return {"sent": True}


@router.post("/login", response_model=TokenOut)
async def login(
    body: LoginIn,
    request: Request,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> TokenOut:
    client_ip = request.client.host if request.client else "unknown"
    ident = (body.identifier or "").strip().lower()
    rate_limiter.check(f"login_ip:{client_ip}")
    rate_limiter.check(f"login:{client_ip}:{ident}")
    user = await authenticate_user(db, ident, body.password)
    access_token, raw_refresh = await issue_tokens(db, user)
    _set_refresh_cookie(response, raw_refresh)
    return TokenOut(access_token=access_token)


@router.post("/refresh", response_model=TokenOut)
async def refresh(
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
    commutepool_refresh: Annotated[str | None, Cookie()] = None,
) -> TokenOut:
    if not commutepool_refresh:
        from fastapi import HTTPException

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing refresh cookie"
        )
    access_token, new_refresh = await rotate_refresh_token(db, commutepool_refresh)
    _set_refresh_cookie(response, new_refresh)
    return TokenOut(access_token=access_token)


@router.post("/logout")
async def logout(
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
    commutepool_refresh: Annotated[str | None, Cookie()] = None,
) -> dict:
    await revoke_refresh_token(db, commutepool_refresh)
    response.delete_cookie(key=REFRESH_COOKIE_NAME, path="/")
    return {"logged_out": True}
