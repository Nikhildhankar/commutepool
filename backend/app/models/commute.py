from datetime import UTC, date, datetime, time

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Time,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class DriverCommute(Base):
    """Recurring driver commute template with stored OSRM route."""

    __tablename__ = "driver_commutes"
    __table_args__ = (
        CheckConstraint("seats >= 1 AND seats <= 6", name="ck_driver_commutes_seats"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    community_id: Mapped[int] = mapped_column(
        ForeignKey("communities.id", ondelete="CASCADE"), nullable=False, index=True
    )
    origin_lat: Mapped[float] = mapped_column(Float, nullable=False)
    origin_lng: Mapped[float] = mapped_column(Float, nullable=False)
    dest_lat: Mapped[float] = mapped_column(Float, nullable=False)
    dest_lng: Mapped[float] = mapped_column(Float, nullable=False)
    origin_label: Mapped[str] = mapped_column(String(200), nullable=False)
    dest_label: Mapped[str] = mapped_column(String(200), nullable=False)
    depart_local_time: Mapped[time] = mapped_column(Time, nullable=False)
    window_min: Mapped[int] = mapped_column(Integer, nullable=False, default=10)
    days_mask: Mapped[int] = mapped_column(Integer, nullable=False)
    seats: Mapped[int] = mapped_column(Integer, nullable=False)
    max_detour_min: Mapped[int] = mapped_column(Integer, nullable=False, default=10)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    smoking_ok: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    category: Mapped[str] = mapped_column(String(24), nullable=False, default="general")
    custom_rate_paise_per_km: Mapped[int | None] = mapped_column(Integer, nullable=True)
    vehicle_options: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    route_coords: Mapped[list] = mapped_column(JSON, nullable=False)
    route_duration_s: Mapped[float] = mapped_column(Float, nullable=False)
    route_distance_m: Mapped[float] = mapped_column(Float, nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )

    rides: Mapped[list["Ride"]] = relationship(
        back_populates="commute", cascade="all, delete-orphan"
    )


class Ride(Base):
    """One scheduled instance of a driver commute on a specific date."""

    __tablename__ = "rides"
    __table_args__ = (UniqueConstraint("commute_id", "ride_date", name="uq_rides_commute_date"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    commute_id: Mapped[int] = mapped_column(
        ForeignKey("driver_commutes.id", ondelete="CASCADE"), nullable=False, index=True
    )
    ride_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    seats_total: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="scheduled")

    commute: Mapped[DriverCommute] = relationship(back_populates="rides")


class RiderRequest(Base):
    """Saved recurring commute search for a rider."""

    __tablename__ = "rider_requests"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    community_id: Mapped[int] = mapped_column(
        ForeignKey("communities.id", ondelete="CASCADE"), nullable=False, index=True
    )
    pickup_lat: Mapped[float] = mapped_column(Float, nullable=False)
    pickup_lng: Mapped[float] = mapped_column(Float, nullable=False)
    dropoff_lat: Mapped[float] = mapped_column(Float, nullable=False)
    dropoff_lng: Mapped[float] = mapped_column(Float, nullable=False)
    pickup_label: Mapped[str] = mapped_column(String(200), nullable=False)
    dropoff_label: Mapped[str] = mapped_column(String(200), nullable=False)
    window_start_local: Mapped[time] = mapped_column(Time, nullable=False)
    window_min: Mapped[int] = mapped_column(Integer, nullable=False, default=10)
    days_mask: Mapped[int] = mapped_column(Integer, nullable=False)
    max_walk_m: Mapped[int] = mapped_column(Integer, nullable=False, default=800)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    notify_on_match: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    non_smoking_only: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    category: Mapped[str] = mapped_column(String(24), nullable=False, default="general")
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
