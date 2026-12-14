import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.security import normalize_phone, validate_password_bytes


class RegisterIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    phone: str | None = Field(default=None, min_length=10, max_length=32)
    email: str | None = Field(default=None, min_length=5, max_length=255)
    password: str = Field(min_length=8, max_length=72)
    otp_code: str | None = Field(default=None, min_length=6, max_length=6)

    @field_validator("phone")
    @classmethod
    def check_phone(cls, v: str | None) -> str | None:
        return normalize_phone(v) if v is not None and v.strip() else None

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str | None) -> str | None:
        if v is None or not v.strip():
            return None
        cleaned = v.strip().lower()
        if "@" not in cleaned or cleaned.startswith("@") or cleaned.endswith("@"):
            raise ValueError("Invalid email format")
        return cleaned

    @field_validator("password")
    @classmethod
    def check_password_bytes(cls, v: str) -> str:
        validate_password_bytes(v)
        return v

    @model_validator(mode="after")
    def require_phone_or_email(self) -> "RegisterIn":
        if not self.phone and not self.email:
            raise ValueError("Phone number or email is required")
        return self


class OtpSendIn(BaseModel):
    phone: str = Field(min_length=10, max_length=32)
    purpose: Literal["login", "register", "phone_change"] = "login"

    @field_validator("phone")
    @classmethod
    def check_phone(cls, v: str) -> str:
        return normalize_phone(v)


class OtpVerifyIn(BaseModel):
    phone: str = Field(min_length=10, max_length=32)
    code: str = Field(min_length=6, max_length=6)
    name: str | None = Field(default=None, min_length=1, max_length=60)
    password: str | None = Field(default=None, min_length=8, max_length=72)
    email: str | None = Field(default=None, min_length=5, max_length=255)

    @field_validator("phone")
    @classmethod
    def check_phone(cls, v: str) -> str:
        return normalize_phone(v)

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str | None) -> str | None:
        if v is None or not v.strip():
            return None
        cleaned = v.strip().lower()
        if "@" not in cleaned or cleaned.startswith("@") or cleaned.endswith("@"):
            raise ValueError("Invalid email format")
        return cleaned

    @field_validator("password")
    @classmethod
    def check_password(cls, v: str | None) -> str | None:
        if v is not None:
            validate_password_bytes(v)
        return v


class VerifyIn(BaseModel):
    email: str
    code: str = Field(min_length=6, max_length=6)


class ResendIn(BaseModel):
    email: str


class LoginIn(BaseModel):
    identifier: str | None = None
    email: str | None = None
    phone: str | None = None
    password: str

    @model_validator(mode="after")
    def resolve_identifier(self) -> "LoginIn":
        raw = (self.identifier or self.phone or self.email or "").strip()
        if not raw:
            raise ValueError("Phone number or email is required")
        self.identifier = raw
        return self


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"


class VehicleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    make: str
    colour: str
    plate: str
    seats: int
    vehicle_type: str = "car"
    engine_cc: int | None = None


class VehiclePutIn(BaseModel):
    make: str = Field(min_length=1, max_length=60)
    colour: str = Field(min_length=1, max_length=40)
    plate: str = Field(min_length=2, max_length=32)
    seats: int = Field(ge=2, le=7)
    vehicle_type: Literal["motorcycle", "car", "suv", "ev_2w", "ev_4w"] = "car"
    engine_cc: int | None = Field(default=None, ge=50, le=5000)


class UserMeOut(BaseModel):
    id: int
    community_id: int
    email: str | None
    name: str
    phone: str | None
    phone_verified_at: datetime | None = None
    smoking_ok: bool
    upi_id: str | None = None
    trusted_contact_name: str | None = None
    trusted_contact_phone: str | None = None
    verified_at: datetime | None
    vehicle: VehicleOut | None


_UPI_RE = re.compile(r"^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$")


class UserPatchIn(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=60)
    phone: str | None = Field(default=None, min_length=6, max_length=32)
    phone_otp_code: str | None = Field(default=None, min_length=6, max_length=6)
    smoking_ok: bool | None = None
    upi_id: str | None = Field(default=None, max_length=80)
    trusted_contact_name: str | None = Field(default=None, max_length=60)
    trusted_contact_phone: str | None = Field(default=None, max_length=32)

    @field_validator("phone", "trusted_contact_phone")
    @classmethod
    def check_phone(cls, v: str | None) -> str | None:
        return normalize_phone(v) if v is not None and v.strip() else None

    @field_validator("upi_id")
    @classmethod
    def check_upi(cls, v: str | None) -> str | None:
        if v is None or not v.strip():
            return None
        cleaned = v.strip()
        if not _UPI_RE.match(cleaned):
            raise ValueError("Enter a valid UPI ID (e.g. name@okicici)")
        return cleaned


class UserPublicOut(BaseModel):
    """Public profile shown before booking acceptance — never includes phone, plate, or email."""

    id: int
    display_name: str
    community_id: int
    vehicle_make: str | None = None
    vehicle_colour: str | None = None
    vehicle_type: str | None = None
    engine_cc: int | None = None
    smoking_ok: bool

    @classmethod
    def from_user(cls, user: object) -> "UserPublicOut":
        parts = getattr(user, "name", "").strip().split()
        if len(parts) >= 2:
            display = f"{parts[0]} {parts[-1][0]}."
        elif parts:
            display = parts[0]
        else:
            display = "Member"
        vehicle = getattr(user, "vehicle", None)
        return cls(
            id=user.id,
            display_name=display,
            community_id=user.community_id,
            vehicle_make=vehicle.make if vehicle else None,
            vehicle_colour=vehicle.colour if vehicle else None,
            vehicle_type=getattr(vehicle, "vehicle_type", None) if vehicle else None,
            engine_cc=getattr(vehicle, "engine_cc", None) if vehicle else None,
            smoking_ok=user.smoking_ok,
        )
