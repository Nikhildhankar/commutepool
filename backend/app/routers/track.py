from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.db import get_db
from app.models.auth import User
from app.models.booking import Booking, RideLiveShare
from app.models.commute import DriverCommute, Ride

router = APIRouter(prefix="/track", tags=["track"])


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt


@router.get("/{share_token}")
async def get_live_track(
    share_token: str,
    db: AsyncSession = Depends(get_db),  # noqa: B008
) -> dict:
    """Public read-only live GPS tracking endpoint for friends/family (no PII)."""
    share = await db.scalar(
        select(RideLiveShare).where(RideLiveShare.share_token == share_token)
    )
    if share is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tracking link not found")

    now = datetime.now(UTC)
    if share.stopped_at is not None or _as_utc(share.expires_at) < now:
        raise HTTPException(
            status_code=status.HTTP_410_GONE, detail="This live tracking link has ended."
        )

    row = (
        await db.execute(
            select(Booking, Ride, DriverCommute)
            .join(Ride, Booking.ride_id == Ride.id)
            .join(DriverCommute, Ride.commute_id == DriverCommute.id)
            .where(Booking.id == share.booking_id)
        )
    ).first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ride not found")

    booking, ride, commute = row
    driver = await db.scalar(
        select(User).options(selectinload(User.vehicle)).where(User.id == commute.user_id)
    )
    driver_first = (driver.name.strip().split()[0] if driver and driver.name else "Driver")
    vehicle = driver.vehicle if driver else None

    return {
        "active": True,
        "expires_at": share.expires_at,
        "last_lat": share.last_lat,
        "last_lng": share.last_lng,
        "last_updated_at": share.last_updated_at,
        "origin_label": commute.origin_label,
        "dest_label": commute.dest_label,
        "ride_date": str(ride.ride_date),
        "depart_local_time": str(commute.depart_local_time)[:5],
        "trip_status": booking.trip_status,
        "driver_first_name": driver_first,
        "vehicle_make": vehicle.make if vehicle else None,
        "vehicle_colour": vehicle.colour if vehicle else None,
        "vehicle_plate": vehicle.plate if vehicle else None,
    }
