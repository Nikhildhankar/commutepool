import logging
from dataclasses import dataclass
from typing import Protocol

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class SentEmail:
    """Captured email payload for dev/test inspection."""

    to_email: str
    subject: str
    body: str
    code: str | None = None


class EmailSender(Protocol):
    """Abstraction for sending verification and notification emails."""

    async def send_verification(self, to_email: str, name: str, code: str) -> None:
        """Deliver a 6-digit verification code."""
        ...


class ConsoleEmailSender:
    """Development email sender that logs without exposing PII."""

    async def send_verification(self, to_email: str, name: str, code: str) -> None:
        domain = to_email.split("@", 1)[-1] if "@" in to_email else "unknown"
        logger.info("Verification code dispatched to @%s", domain)


class MemoryEmailSender:
    """In-memory email sender for tests."""

    def __init__(self) -> None:
        self.sent: list[SentEmail] = []

    async def send_verification(self, to_email: str, name: str, code: str) -> None:
        self.sent.append(
            SentEmail(
                to_email=to_email,
                subject="Verify your CommutePool email",
                body=f"Hi {name}, your verification code is {code}",
                code=code,
            )
        )


_email_sender: EmailSender = ConsoleEmailSender()


def get_email_sender() -> EmailSender:
    """FastAPI dependency returning active EmailSender."""
    return _email_sender
