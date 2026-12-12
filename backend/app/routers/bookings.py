from datetime import datetime, time, timedelta
from typing import Annotated
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Header, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import settings
from app.core.db import get_db
from app.geo import blur_point
from app.models.auth import User
from app.models.booking import Booking
from app.models.commute import DriverCommute, Ride
from app.schemas.auth import UserPublicOut
from app.schemas.booking import (
    AcceptIn,
    BookingCreateIn,
    BookingOut,
    CancelIn,
    DeclineIn,
    RequestGroupOut,
)
from app.schemas.match import LatLngOut
from app.schemas.safety import BookingDetailOut
from app.services.auth import get_current_verified_user
from app.services.bookings import (
    accept_booking_group,
    cancel_booking,
    create_booking_group,
    decline_booking_group,
)

router = APIRouter(prefix="/bookings", tags=["bookings"])

COST_DISCLAIMER = "Pay directly. CommutePool does not handle money."


@router.post("", response_model=RequestGroupOut, status_code=status.HTTP_201_CREATED)
async def post_booking_group(
    body: BookingCreateIn,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
) -> RequestGroupOut:
    return await create_booking_group(db, user, body, idempotency_key=idempotency_key)


@router.get("/{booking_id}", response_model=BookingDetailOut)
async def get_booking_detail(
    booking_id: int,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> BookingDetailOut:
    row = (
        await db.execute(
            select(Booking, Ride, DriverCommute)
            .join(Ride, Booking.ride_id == Ride.id)
            .join(DriverCommute, Ride.commute_id == DriverCommute.id)
            .where(Booking.id == booking_id, DriverCommute.community_id == user.community_id)
        )
    ).first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")

    booking, ride, commute = row
    if user.id not in (booking.rider_id, commute.user_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")

    other_id = commute.user_id if user.id == booking.rider_id else booking.rider_id
    other_user = await db.scalar(
        select(User).options(selectinload(User.vehicle)).where(User.id == other_id)
    )
    if other_user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    tz = ZoneInfo(settings.tz)
    now_local = datetime.now(tz)
    reveal_deadline = datetime.combine(ride.ride_date, time(23, 59, 59), tz) + timedelta(hours=24)
    revealed = booking.status == "accepted" and now_local <= reveal_deadline

    p_approx = blur_point((booking.pickup_lat, booking.pickup_lng))
    d_approx = blur_point((booking.dropoff_lat, booking.dropoff_lng))

    driver_user = other_user if user.id == booking.rider_id else user
    vehicle = driver_user.vehicle

    return BookingDetailOut(
        id=booking.id,
        request_group_id=booking.request_group_id,
        commute_id=commute.id,
        ride_id=ride.id,
        ride_date=ride.ride_date,
        depart_local_time=commute.depart_local_time,
        status=booking.status,
        meeting_mode=booking.meeting_mode,
        cost_share_paise=booking.cost_share_paise,
        cost_disclaimer=COST_DISCLAIMER,
        details_revealed=revealed,
        other_user=UserPublicOut.from_user(other_user),
        other_user_full_name=other_user.name if revealed else None,
        other_user_phone=other_user.phone if revealed else None,
        vehicle_plate=vehicle.plate if (revealed and vehicle) else None,
        vehicle_make=vehicle.make if vehicle else None,
        vehicle_colour=vehicle.colour if vehicle else None,
        pickup_approx=LatLngOut(lat=p_approx[0], lng=p_approx[1]),
        dropoff_approx=LatLngOut(lat=d_approx[0], lng=d_approx[1]),
        pickup_exact=(
            LatLngOut(lat=booking.pickup_lat, lng=booking.pickup_lng) if revealed else None
        ),
        dropoff_exact=(
            LatLngOut(lat=booking.dropoff_lat, lng=booking.dropoff_lng) if revealed else None
        ),
        message=booking.message,
        decision_reason=booking.decision_reason,
    )


@router.post("/groups/{group_id}/accept", response_model=RequestGroupOut)
async def post_accept_group(
    group_id: str,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    body: AcceptIn | None = None,
) -> RequestGroupOut:
    return await accept_booking_group(db, user, group_id, body or AcceptIn())


@router.post("/groups/{group_id}/decline", response_model=RequestGroupOut)
async def post_decline_group(
    group_id: str,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    body: DeclineIn | None = None,
) -> RequestGroupOut:
    return await decline_booking_group(db, user, group_id, body or DeclineIn())


@router.post("/{booking_id}/cancel", response_model=BookingOut)
async def post_cancel_booking(
    booking_id: int,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    body: CancelIn | None = None,
) -> BookingOut:
    return await cancel_booking(db, user, booking_id, body or CancelIn())
