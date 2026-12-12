import hashlib
import secrets
from datetime import UTC, datetime, timedelta

import bcrypt
import jwt

from app.core.config import settings

# Pre-computed dummy hash for constant-time check when email does not exist
_DUMMY_HASH = bcrypt.hashpw(b"commutepool-dummy-password", bcrypt.gensalt())


def validate_password_bytes(password: str) -> bytes:
    """Validate password is 8 to 72 UTF-8 bytes (bcrypt limit) and return encoded bytes."""
    encoded = password.encode("utf-8")
    if len(encoded) < 8 or len(encoded) > 72:
        raise ValueError("Password must be between 8 and 72 bytes")
    return encoded


def hash_password(password: str) -> str:
    """Hash a validated password using bcrypt."""
    encoded = validate_password_bytes(password)
    return bcrypt.hashpw(encoded, bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    """Verify password against bcrypt hash without silently truncating >72 bytes."""
    encoded = password.encode("utf-8")
    if len(encoded) < 8 or len(encoded) > 72:
        return False
    return bcrypt.checkpw(encoded, password_hash.encode("utf-8"))


def dummy_verify(password: str) -> None:
    """Run a bcrypt comparison to equalize timing when a user record does not exist."""
    encoded = password.encode("utf-8")[:72]
    bcrypt.checkpw(encoded, _DUMMY_HASH)


def create_access_token(user_id: int, community_id: int) -> str:
    """Create a short-lived HS256 JWT access token."""
    now = datetime.now(UTC)
    payload = {
        "sub": str(user_id),
        "cid": community_id,
        "iat": now,
        "exp": now + timedelta(minutes=settings.access_token_expire_minutes),
        "type": "access",
    }
    return jwt.encode(payload, settings.secret_key, algorithm="HS256")


def decode_access_token(token: str) -> dict:
    """Decode and validate an access token, raising jwt.PyJWTError on failure."""
    payload = jwt.decode(token, settings.secret_key, algorithms=["HS256"])
    if payload.get("type") != "access":
        raise jwt.InvalidTokenError("Invalid token type")
    return payload


def generate_opaque_token() -> str:
    """Generate a URL-safe 32-byte opaque refresh token."""
    return secrets.token_urlsafe(32)


def generate_6digit_code() -> str:
    """Generate a cryptographically random 6-digit verification code."""
    return f"{secrets.randbelow(1_000_000):06d}"


def hash_token(raw: str) -> str:
    """Hash a token or verification code using SHA-256."""
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()
