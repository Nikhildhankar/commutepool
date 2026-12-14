import secrets
from datetime import UTC, datetime, time, timedelta
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import settings
from app.core.db import get_db
from app.geo import blur_point
from app.models.auth import User
from app.models.booking import Booking, RideLiveShare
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
from app.services.notifications import emit_notification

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
        driver_upi_id=driver_user.upi_id if revealed else None,
        trip_status=booking.trip_status,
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


class TripStatusIn(BaseModel):
    status: Literal["scheduled", "on_the_way", "at_pickup", "completed"]


class LiveLocationIn(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


async def _get_accepted_booking_participant(
    db: AsyncSession, booking_id: int, user: User
) -> tuple[Booking, Ride, DriverCommute]:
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
    if booking.status != "accepted":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only accepted rides support this action.",
        )
    return booking, ride, commute


@router.post("/{booking_id}/status")
async def update_trip_status(
    booking_id: int,
    body: TripStatusIn,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    booking, ride, commute = await _get_accepted_booking_participant(db, booking_id, user)
    now = datetime.now(UTC)
    booking.trip_status = body.status
    booking.trip_status_updated_at = now
    other_id = commute.user_id if user.id == booking.rider_id else booking.rider_id
    await emit_notification(
        db,
        user_id=other_id,
        notif_type=f"trip_{body.status}",
        payload={"booking_id": booking.id, "ride_date": str(ride.ride_date)},
        dedupe_key=f"trip_status:{booking.id}:{body.status}",
        email_template=None,
    )
    await db.commit()
    return {"booking_id": booking.id, "trip_status": booking.trip_status}


@router.post("/{booking_id}/share-live")
async def start_live_share(
    booking_id: int,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    booking, ride, _ = await _get_accepted_booking_participant(db, booking_id, user)
    now = datetime.now(UTC)
    existing = await db.scalar(
        select(RideLiveShare).where(
            RideLiveShare.booking_id == booking.id,
            RideLiveShare.user_id == user.id,
            RideLiveShare.stopped_at.is_(None),
            RideLiveShare.expires_at > now,
        )
    )
    if existing is not None:
        return {"share_token": existing.share_token, "expires_at": existing.expires_at}

    tz = ZoneInfo(settings.tz)
    expires_at = (
        datetime.combine(ride.ride_date, time(23, 59, 59), tz) + timedelta(hours=24)
    ).astimezone(UTC)
    share = RideLiveShare(
        booking_id=booking.id,
        user_id=user.id,
        share_token=secrets.token_urlsafe(32),
        expires_at=expires_at,
    )
    db.add(share)
    await db.commit()
    await db.refresh(share)
    return {"share_token": share.share_token, "expires_at": share.expires_at}


@router.post("/{booking_id}/location")
async def update_live_location(
    booking_id: int,
    body: LiveLocationIn,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    booking, _, _ = await _get_accepted_booking_participant(db, booking_id, user)
    now = datetime.now(UTC)
    share = await db.scalar(
        select(RideLiveShare).where(
            RideLiveShare.booking_id == booking.id,
            RideLiveShare.user_id == user.id,
            RideLiveShare.stopped_at.is_(None),
            RideLiveShare.expires_at > now,
        )
    )
    if share is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="No active live share found"
        )
    share.last_lat = body.lat
    share.last_lng = body.lng
    share.last_updated_at = now
    await db.commit()
    return {"updated": True, "last_updated_at": now}


@router.delete("/{booking_id}/share-live")
async def stop_live_share(
    booking_id: int,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    booking, _, _ = await _get_accepted_booking_participant(db, booking_id, user)
    now = datetime.now(UTC)
    shares = (
        await db.scalars(
            select(RideLiveShare).where(
                RideLiveShare.booking_id == booking.id,
                RideLiveShare.user_id == user.id,
                RideLiveShare.stopped_at.is_(None),
            )
        )
    ).all()
    for s in shares:
        s.stopped_at = now
    await db.commit()
    return {"stopped": True}
