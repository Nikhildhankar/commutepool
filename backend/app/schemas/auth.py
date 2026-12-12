from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.security import validate_password_bytes


class RegisterIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=8, max_length=72)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        cleaned = v.strip().lower()
        if "@" not in cleaned or cleaned.startswith("@") or cleaned.endswith("@"):
            raise ValueError("Invalid email format")
        return cleaned

    @field_validator("password")
    @classmethod
    def check_password_bytes(cls, v: str) -> str:
        validate_password_bytes(v)
        return v


class VerifyIn(BaseModel):
    email: str
    code: str = Field(min_length=6, max_length=6)


class ResendIn(BaseModel):
    email: str


class LoginIn(BaseModel):
    email: str
    password: str


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"


class VehicleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    make: str
    colour: str
    plate: str
    seats: int


class VehiclePutIn(BaseModel):
    make: str = Field(min_length=1, max_length=60)
    colour: str = Field(min_length=1, max_length=40)
    plate: str = Field(min_length=2, max_length=32)
    seats: int = Field(ge=2, le=7)


class UserMeOut(BaseModel):
    id: int
    community_id: int
    email: str
    name: str
    phone: str | None
    smoking_ok: bool
    verified_at: datetime | None
    vehicle: VehicleOut | None


class UserPatchIn(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=60)
    phone: str | None = Field(default=None, min_length=6, max_length=32)
    smoking_ok: bool | None = None


class UserPublicOut(BaseModel):
    """Public profile shown before booking acceptance — never includes phone, plate, or email."""

    id: int
    display_name: str
    community_id: int
    vehicle_make: str | None = None
    vehicle_colour: str | None = None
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
            smoking_ok=user.smoking_ok,
        )
