from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class BookingCreateIn(BaseModel):
    commute_id: int
    rider_request_id: int
    ride_ids: list[int] = Field(min_length=1, max_length=60)
    meeting_mode: Literal["door", "route"] = "route"
    message: str | None = Field(default=None, max_length=200)


class BookingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    request_group_id: str
    ride_id: int
    ride_date: date | None = None
    rider_id: int
    rider_request_id: int
    meeting_mode: str
    status: str
    cost_share_paise: int
    message: str | None
    decision_reason: str | None
    created_at: datetime
    decided_at: datetime | None


class RequestGroupOut(BaseModel):
    request_group_id: str
    commute_id: int
    bookings: list[BookingOut]


class AcceptIn(BaseModel):
    booking_ids: list[int] | None = None


class DeclineIn(BaseModel):
    booking_ids: list[int] | None = None
    reason: str | None = Field(default=None, max_length=200)


class CancelIn(BaseModel):
    reason: str | None = Field(default=None, max_length=200)


class CancelDatesIn(BaseModel):
    ride_ids: list[int] | None = None
    cancel_all: bool = False
    reason: str | None = Field(default=None, max_length=200)
