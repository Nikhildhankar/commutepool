from datetime import date, datetime, time

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.auth import UserPublicOut
from app.schemas.match import LatLngOut


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    type: str
    payload: dict
    read_at: datetime | None
    created_at: datetime


class BlockCreateIn(BaseModel):
    blocked_id: int


class BlockOut(BaseModel):
    blocked_id: int
    display_name: str
    created_at: datetime


class ReportCreateIn(BaseModel):
    reported_id: int
    booking_id: int | None = None
    reason: str = Field(min_length=2, max_length=80)
    details: str | None = Field(default=None, max_length=500)


class ReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    reported_id: int
    booking_id: int | None
    reason: str
    status: str
    created_at: datetime


class MyRideItemOut(BaseModel):
    booking_id: int
    request_group_id: str
    commute_id: int
    ride_id: int
    ride_date: date
    depart_local_time: time
    origin_label: str
    dest_label: str
    role: str
    other_user: UserPublicOut
    status: str
    meeting_mode: str
    cost_share_paise: int


class BookingDetailOut(BaseModel):
    id: int
    request_group_id: str
    commute_id: int
    ride_id: int
    ride_date: date
    depart_local_time: time
    status: str
    meeting_mode: str
    cost_share_paise: int
    cost_disclaimer: str
    details_revealed: bool
    other_user: UserPublicOut
    other_user_full_name: str | None = None
    other_user_phone: str | None = None
    driver_upi_id: str | None = None
    trip_status: str = "scheduled"
    vehicle_plate: str | None = None
    vehicle_make: str | None = None
    vehicle_colour: str | None = None
    pickup_approx: LatLngOut
    dropoff_approx: LatLngOut
    pickup_exact: LatLngOut | None = None
    dropoff_exact: LatLngOut | None = None
    message: str | None = None
    decision_reason: str | None = None
