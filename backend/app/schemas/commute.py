from datetime import date, time, timedelta
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.config import settings
from app.geo import haversine_m

RouteCategory = Literal["college", "office", "general"]
ALLOWED_WINDOWS = {5, 10, 15, 20, 30}
ALLOWED_DETOURS = {0, 5, 10, 15, 20, 25, 30}
ALLOWED_WALKS = set(range(200, 1501, 100))


def _today_local() -> date:
    from datetime import datetime

    return datetime.now(ZoneInfo(settings.tz)).date()


def _check_supported_area(lat: float, lng: float, name: str) -> None:
    lat_ok = settings.min_lat <= lat <= settings.max_lat
    lng_ok = settings.min_lng <= lng <= settings.max_lng
    if not (lat_ok and lng_ok):
        raise ValueError(f"{name} is outside the supported area")


def _validate_dates(start_date: date, end_date: date | None) -> None:
    today = _today_local()
    if start_date < today:
        raise ValueError("start_date cannot be in the past")
    if end_date is not None:
        if end_date < start_date:
            raise ValueError("end_date cannot be before start_date")
        if end_date > start_date + timedelta(days=365):
            raise ValueError("end_date cannot be more than 1 year ahead")


class CommuteCreateIn(BaseModel):
    origin_lat: float = Field(ge=-90, le=90)
    origin_lng: float = Field(ge=-180, le=180)
    dest_lat: float = Field(ge=-90, le=90)
    dest_lng: float = Field(ge=-180, le=180)
    origin_label: str = Field(min_length=1, max_length=200)
    dest_label: str = Field(min_length=1, max_length=200)
    depart_local_time: time
    window_min: int = 10
    days_mask: int = Field(ge=1, le=127)
    seats: int = Field(ge=1, le=6)
    max_detour_min: int = 10
    start_date: date
    end_date: date | None = None
    smoking_ok: bool = False
    category: RouteCategory = "general"
    return_depart_local_time: time | None = None
    custom_rate_paise_per_km: int | None = Field(default=None, ge=0, le=1000)
    vehicle_options: list[str] = Field(default_factory=list, max_length=6)

    @field_validator("window_min")
    @classmethod
    def check_window(cls, v: int) -> int:
        if v not in ALLOWED_WINDOWS:
            raise ValueError("window_min must be one of 5, 10, 15, 20, 30")
        return v

    @field_validator("max_detour_min")
    @classmethod
    def check_detour(cls, v: int) -> int:
        if v not in ALLOWED_DETOURS:
            raise ValueError("max_detour_min must be 0 to 30 in steps of 5")
        return v

    @model_validator(mode="after")
    def validate_spatial_and_dates(self) -> "CommuteCreateIn":
        _check_supported_area(self.origin_lat, self.origin_lng, "origin")
        _check_supported_area(self.dest_lat, self.dest_lng, "destination")
        if haversine_m((self.origin_lat, self.origin_lng), (self.dest_lat, self.dest_lng)) < 500.0:
            raise ValueError("Origin and destination must be at least 500 m apart")
        _validate_dates(self.start_date, self.end_date)
        return self


class CommutePatchIn(BaseModel):
    origin_lat: float | None = Field(default=None, ge=-90, le=90)
    origin_lng: float | None = Field(default=None, ge=-180, le=180)
    dest_lat: float | None = Field(default=None, ge=-90, le=90)
    dest_lng: float | None = Field(default=None, ge=-180, le=180)
    origin_label: str | None = Field(default=None, min_length=1, max_length=200)
    dest_label: str | None = Field(default=None, min_length=1, max_length=200)
    depart_local_time: time | None = None
    window_min: int | None = None
    days_mask: int | None = Field(default=None, ge=1, le=127)
    seats: int | None = Field(default=None, ge=1, le=6)
    max_detour_min: int | None = None
    active: bool | None = None
    smoking_ok: bool | None = None
    category: RouteCategory | None = None

    @field_validator("window_min")
    @classmethod
    def check_window(cls, v: int | None) -> int | None:
        if v is not None and v not in ALLOWED_WINDOWS:
            raise ValueError("window_min must be one of 5, 10, 15, 20, 30")
        return v

    @field_validator("max_detour_min")
    @classmethod
    def check_detour(cls, v: int | None) -> int | None:
        if v is not None and v not in ALLOWED_DETOURS:
            raise ValueError("max_detour_min must be 0 to 30 in steps of 5")
        return v

    @model_validator(mode="after")
    def validate_optional_coords(self) -> "CommutePatchIn":
        for attr, lo, hi in (
            ("origin_lat", settings.min_lat, settings.max_lat),
            ("origin_lng", settings.min_lng, settings.max_lng),
            ("dest_lat", settings.min_lat, settings.max_lat),
            ("dest_lng", settings.min_lng, settings.max_lng),
        ):
            val = getattr(self, attr)
            if val is not None and not (lo <= val <= hi):
                raise ValueError(f"{attr} is outside the supported area")
        return self


class RoutePreviewIn(BaseModel):
    origin_lat: float = Field(ge=-90, le=90)
    origin_lng: float = Field(ge=-180, le=180)
    dest_lat: float = Field(ge=-90, le=90)
    dest_lng: float = Field(ge=-180, le=180)

    @model_validator(mode="after")
    def validate_points(self) -> "RoutePreviewIn":
        _check_supported_area(self.origin_lat, self.origin_lng, "origin")
        _check_supported_area(self.dest_lat, self.dest_lng, "destination")
        if haversine_m((self.origin_lat, self.origin_lng), (self.dest_lat, self.dest_lng)) < 500.0:
            raise ValueError("Origin and destination must be at least 500 m apart")
        return self


class RoutePreviewOut(BaseModel):
    distance_m: float
    duration_s: float
    geometry: list[dict[str, float]]


class CommuteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    community_id: int
    origin_lat: float
    origin_lng: float
    dest_lat: float
    dest_lng: float
    origin_label: str
    dest_label: str
    depart_local_time: time
    window_min: int
    days_mask: int
    seats: int
    max_detour_min: int
    start_date: date
    end_date: date | None
    smoking_ok: bool
    category: str
    custom_rate_paise_per_km: int | None = None
    vehicle_options: list[str] = Field(default_factory=list)
    route_duration_s: float
    route_distance_m: float
    active: bool


class RequestCreateIn(BaseModel):
    pickup_lat: float = Field(ge=-90, le=90)
    pickup_lng: float = Field(ge=-180, le=180)
    dropoff_lat: float = Field(ge=-90, le=90)
    dropoff_lng: float = Field(ge=-180, le=180)
    pickup_label: str = Field(min_length=1, max_length=200)
    dropoff_label: str = Field(min_length=1, max_length=200)
    window_start_local: time
    window_min: int = 10
    days_mask: int = Field(ge=1, le=127)
    max_walk_m: int = 800
    start_date: date
    end_date: date | None = None
    notify_on_match: bool = True
    non_smoking_only: bool = True
    category: RouteCategory = "general"

    @field_validator("window_min")
    @classmethod
    def check_window(cls, v: int) -> int:
        if v not in ALLOWED_WINDOWS:
            raise ValueError("window_min must be one of 5, 10, 15, 20, 30")
        return v

    @field_validator("max_walk_m")
    @classmethod
    def check_walk(cls, v: int) -> int:
        if v not in ALLOWED_WALKS:
            raise ValueError("max_walk_m must be 200 to 1500 in steps of 100")
        return v

    @model_validator(mode="after")
    def validate_spatial_and_dates(self) -> "RequestCreateIn":
        _check_supported_area(self.pickup_lat, self.pickup_lng, "pickup")
        _check_supported_area(self.dropoff_lat, self.dropoff_lng, "dropoff")
        dist = haversine_m(
            (self.pickup_lat, self.pickup_lng),
            (self.dropoff_lat, self.dropoff_lng),
        )
        if dist < 500.0:
            raise ValueError("Pickup and drop-off must be at least 500 m apart")
        _validate_dates(self.start_date, self.end_date)
        return self


class RequestPatchIn(BaseModel):
    window_start_local: time | None = None
    window_min: int | None = None
    days_mask: int | None = Field(default=None, ge=1, le=127)
    max_walk_m: int | None = None
    notify_on_match: bool | None = None
    non_smoking_only: bool | None = None
    active: bool | None = None
    category: RouteCategory | None = None

    @field_validator("window_min")
    @classmethod
    def check_window(cls, v: int | None) -> int | None:
        if v is not None and v not in ALLOWED_WINDOWS:
            raise ValueError("window_min must be one of 5, 10, 15, 20, 30")
        return v

    @field_validator("max_walk_m")
    @classmethod
    def check_walk(cls, v: int | None) -> int | None:
        if v is not None and v not in ALLOWED_WALKS:
            raise ValueError("max_walk_m must be 200 to 1500 in steps of 100")
        return v


class RequestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    community_id: int
    pickup_lat: float
    pickup_lng: float
    dropoff_lat: float
    dropoff_lng: float
    pickup_label: str
    dropoff_label: str
    window_start_local: time
    window_min: int
    days_mask: int
    max_walk_m: int
    start_date: date
    end_date: date | None
    notify_on_match: bool
    non_smoking_only: bool
    category: str
    active: bool
