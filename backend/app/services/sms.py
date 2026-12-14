import logging
from dataclasses import dataclass
from typing import Protocol

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)


class SmsDeliveryError(Exception):
    """Raised when an upstream SMS gateway fails to deliver an OTP."""


@dataclass(frozen=True, slots=True)
class SentSms:
    """Captured SMS payload for dev/test inspection."""

    to_phone: str
    code: str
    purpose: str


class SmsSender(Protocol):
    """Abstraction for delivering SMS OTP codes."""

    async def send_otp(self, to_phone: str, code: str, purpose: str) -> None:
        """Deliver a 6-digit OTP to `to_phone`."""
        ...


def _mask_phone(phone: str) -> str:
    if len(phone) <= 4:
        return "****"
    return f"{'*' * (len(phone) - 4)}{phone[-4:]}"


class ConsoleSmsSender:
    """Development SMS sender that logs OTP codes without external gateway calls."""

    async def send_otp(self, to_phone: str, code: str, purpose: str) -> None:
        if settings.allow_dev_otp:
            logger.info("DEV SMS OTP (%s) to %s: %s", purpose, _mask_phone(to_phone), code)
        else:
            logger.info("SMS OTP (%s) dispatched to %s", purpose, _mask_phone(to_phone))


class MemorySmsSender:
    """In-memory SMS sender for automated tests."""

    def __init__(self) -> None:
        self.sent: list[SentSms] = []

    async def send_otp(self, to_phone: str, code: str, purpose: str) -> None:
        self.sent.append(SentSms(to_phone=to_phone, code=code, purpose=purpose))


class Msg91SmsSender:
    """MSG91 v5 OTP API adapter for India (+91)."""

    async def send_otp(self, to_phone: str, code: str, purpose: str) -> None:
        if not settings.sms_api_key or not settings.msg91_template_id:
            raise SmsDeliveryError("MSG91 requires SMS_API_KEY and MSG91_TEMPLATE_ID")
        mobile = to_phone.lstrip("+")
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                res = await client.post(
                    "https://control.msg91.com/api/v5/otp",
                    headers={
                        "authkey": settings.sms_api_key,
                        "Content-Type": "application/json",
                    },
                    json={
                        "template_id": settings.msg91_template_id,
                        "mobile": mobile,
                        "otp": code,
                        "sender": settings.sms_sender_id,
                    },
                )
                res.raise_for_status()
        except httpx.HTTPError as exc:
            logger.warning("MSG91 delivery failed for %s: %s", _mask_phone(to_phone), exc)
            raise SmsDeliveryError("MSG91 OTP delivery failed") from exc


class TwilioSmsSender:
    """Twilio Programmable Messaging adapter."""

    async def send_otp(self, to_phone: str, code: str, purpose: str) -> None:
        if (
            not settings.twilio_account_sid
            or not settings.sms_api_key
            or not settings.twilio_from_number
        ):
            raise SmsDeliveryError(
                "Twilio requires TWILIO_ACCOUNT_SID, SMS_API_KEY, and TWILIO_FROM_NUMBER"
            )
        url = (
            "https://api.twilio.com/2010-04-01/Accounts/"
            f"{settings.twilio_account_sid}/Messages.json"
        )
        msg_body = (
            f"Your CommutePool verification code is {code}. "
            f"Valid for {settings.otp_expire_minutes} minutes."
        )
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                res = await client.post(
                    url,
                    auth=(settings.twilio_account_sid, settings.sms_api_key),
                    data={
                        "To": to_phone,
                        "From": settings.twilio_from_number,
                        "Body": msg_body,
                    },
                )
                res.raise_for_status()
        except httpx.HTTPError as exc:
            logger.warning("Twilio delivery failed for %s: %s", _mask_phone(to_phone), exc)
            raise SmsDeliveryError("Twilio OTP delivery failed") from exc


class Fast2SmsSender:
    """Fast2SMS OTP API adapter for Indian mobile numbers."""

    async def send_otp(self, to_phone: str, code: str, purpose: str) -> None:
        if not settings.sms_api_key:
            raise SmsDeliveryError("Fast2SMS requires SMS_API_KEY")
        digits = to_phone.removeprefix("+91")
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                res = await client.post(
                    "https://www.fast2sms.com/dev/bulkV2",
                    headers={
                        "authorization": settings.sms_api_key,
                        "Content-Type": "application/json",
                    },
                    json={
                        "route": "otp",
                        "variables_values": code,
                        "numbers": digits,
                    },
                )
                res.raise_for_status()
        except httpx.HTTPError as exc:
            logger.warning("Fast2SMS delivery failed for %s: %s", _mask_phone(to_phone), exc)
            raise SmsDeliveryError("Fast2SMS OTP delivery failed") from exc


_console_sender = ConsoleSmsSender()
_msg91_sender = Msg91SmsSender()
_twilio_sender = TwilioSmsSender()
_fast2sms_sender = Fast2SmsSender()


def get_sms_sender() -> SmsSender:
    """FastAPI dependency returning active SmsSender."""
    provider = settings.sms_provider.strip().lower()
    if provider == "msg91":
        return _msg91_sender
    if provider == "twilio":
        return _twilio_sender
    if provider == "fast2sms":
        return _fast2sms_sender
    return _console_sender
