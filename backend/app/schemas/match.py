from datetime import date, time
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.auth import UserPublicOut


class LatLngOut(BaseModel):
    lat: float
    lng: float


class MatchDateOut(BaseModel):
    ride_id: int
    ride_date: date
    seats_left: int


class MatchOptionDetailOut(BaseModel):
    mode: Literal["door", "route"]
    detour_min: int
    walk_m: int
    time_diff_min: int
    score: int


class MatchItemOut(BaseModel):
    commute_id: int
    driver: UserPublicOut
    category: str = "general"
    depart_local_time: time
    days_mask: int
    seats_left_min: int
    meeting_mode: Literal["door", "route"]
    detour_min: int
    walk_m: int
    time_diff_min: int
    score: int
    reason: str
    estimated_cost_share_paise: int
    rate_paise_per_km: int = 250
    vehicle_options: list[str] = Field(default_factory=list)
    driver_origin_approx: LatLngOut
    driver_dest_approx: LatLngOut
    meeting_pickup_approx: LatLngOut
    meeting_dropoff_approx: LatLngOut
    trimmed_route: list[LatLngOut]
    available_dates: list[MatchDateOut]
    options: list[MatchOptionDetailOut]


class MatchListOut(BaseModel):
    request_id: int
    matches: list[MatchItemOut]
