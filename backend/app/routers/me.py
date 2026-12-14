from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import settings
from app.core.db import get_db
from app.core.rate_limit import rate_limiter
from app.models.auth import RefreshToken, User
from app.models.booking import AuditLog, Booking
from app.models.commute import DriverCommute, Ride, RiderRequest
from app.schemas.auth import (
    OtpSendIn,
    UserMeOut,
    UserPatchIn,
    UserPublicOut,
    VehicleOut,
    VehiclePutIn,
)
from app.schemas.safety import MyRideItemOut
from app.services.auth import (
    get_current_verified_user,
    send_phone_otp,
    upsert_vehicle,
)
from app.services.ride_gen import today_local
from app.services.sms import SmsSender, get_sms_sender

router = APIRouter(prefix="/me", tags=["me"])


def _to_me_out(user: User) -> UserMeOut:
    return UserMeOut(
        id=user.id,
        community_id=user.community_id,
        email=user.email,
        name=user.name,
        phone=user.phone,
        phone_verified_at=user.phone_verified_at,
        smoking_ok=user.smoking_ok,
        upi_id=user.upi_id,
        trusted_contact_name=user.trusted_contact_name,
        trusted_contact_phone=user.trusted_contact_phone,
        verified_at=user.verified_at,
        vehicle=VehicleOut.model_validate(user.vehicle) if user.vehicle else None,
    )


@router.get("", response_model=UserMeOut)
async def get_me(
    user: Annotated[User, Depends(get_current_verified_user)],
) -> UserMeOut:
    return _to_me_out(user)


@router.post("/phone/otp")
async def send_profile_phone_otp(
    body: OtpSendIn,
    request: Request,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    sms_sender: Annotated[SmsSender, Depends(get_sms_sender)],
) -> dict:
    client_ip = request.client.host if request.client else "unknown"
    rate_limiter.check(f"otp_ip:{client_ip}", max_attempts=10, window_seconds=60)
    rate_limiter.check(f"otp_phone:{body.phone}", max_attempts=5, window_seconds=300)
    code = await send_phone_otp(db, body.phone, "phone_change", sms_sender, user_id=user.id)
    payload: dict = {"sent": True, "phone": body.phone}
    if (
        settings.env.lower() != "production"
        and settings.allow_dev_otp
        and settings.sms_provider.strip().lower() == "console"
    ):
        payload["dev_otp"] = code
    return payload


@router.patch("", response_model=UserMeOut)
async def patch_me(
    body: UserPatchIn,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> UserMeOut:
    if body.name is not None:
        user.name = body.name.strip()
    if body.phone is not None and body.phone != user.phone:
        conflict = await db.scalar(
            select(User).where(
                User.phone == body.phone,
                User.deleted_at.is_(None),
                User.id != user.id,
            )
        )
        if conflict is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "phone_exists",
                    "message": "This phone number is already linked to another account.",
                },
            )
        user.phone = body.phone
    if body.smoking_ok is not None:
        user.smoking_ok = body.smoking_ok
    if "upi_id" in body.model_fields_set:
        user.upi_id = body.upi_id
    if "trusted_contact_name" in body.model_fields_set:
        user.trusted_contact_name = (
            body.trusted_contact_name.strip() if body.trusted_contact_name else None
        )
    if "trusted_contact_phone" in body.model_fields_set:
        user.trusted_contact_phone = body.trusted_contact_phone
    await db.commit()
    await db.refresh(user)
    return _to_me_out(user)


@router.put("/vehicle", response_model=VehicleOut)
async def put_vehicle(
    body: VehiclePutIn,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> VehicleOut:
    vehicle = await upsert_vehicle(db, user, body)
    return VehicleOut.model_validate(vehicle)


@router.get("/stats")
async def get_my_stats(
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Compute completed shared rides, km, estimated INR savings, and CO2 avoided."""
    today = today_local()
    rows = (
        await db.execute(
            select(Booking, Ride, DriverCommute)
            .join(Ride, Booking.ride_id == Ride.id)
            .join(DriverCommute, Ride.commute_id == DriverCommute.id)
            .where(
                Booking.status == "accepted",
                Ride.ride_date <= today,
                or_(Booking.rider_id == user.id, DriverCommute.user_id == user.id),
            )
        )
    ).all()
    total_m = sum(float(b.shared_distance_m or 0.0) for b, _, _ in rows)
    total_km = round(total_m / 1000.0, 1)
    # Solo auto/cab ~18 INR/km vs pooled share (~5 INR/km) -> ~13 INR/km saved
    savings_paise = int(round(total_km * 1300))
    # Avg ~0.14 kg CO2/km avoided per shared passenger-km
    co2_kg = round(total_km * 0.14, 1)
    return {
        "completed_rides": len(rows),
        "total_shared_km": total_km,
        "estimated_savings_paise": savings_paise,
        "co2_saved_kg": co2_kg,
    }


@router.get("/rides", response_model=list[MyRideItemOut])
async def get_my_rides(
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    tab: Literal["upcoming", "requests", "past"] = Query(default="upcoming"),
    limit: int = Query(default=50, ge=1, le=100),
) -> list[MyRideItemOut]:
    today = today_local()
    rows = (
        await db.execute(
            select(Booking, Ride, DriverCommute)
            .join(Ride, Booking.ride_id == Ride.id)
            .join(DriverCommute, Ride.commute_id == DriverCommute.id)
            .where(
                DriverCommute.community_id == user.community_id,
                or_(Booking.rider_id == user.id, DriverCommute.user_id == user.id),
            )
            .order_by(Ride.ride_date.asc(), Booking.id.desc())
        )
    ).all()

    other_ids = {
        commute.user_id if booking.rider_id == user.id else booking.rider_id
        for booking, _, commute in rows
    }
    users_by_id: dict[int, User] = {}
    if other_ids:
        urows = (
            await db.scalars(
                select(User).options(selectinload(User.vehicle)).where(User.id.in_(other_ids))
            )
        ).all()
        users_by_id = {u.id: u for u in urows}

    items: list[MyRideItemOut] = []
    for booking, ride, commute in rows:
        is_past_date = ride.ride_date < today
        is_finalized_non_accepted = booking.status in {
            "declined",
            "expired",
            "cancelled_by_rider",
            "cancelled_by_driver",
        }
        if tab == "upcoming" and not (booking.status == "accepted" and not is_past_date):
            continue
        if tab == "requests" and not (booking.status == "pending" and not is_past_date):
            continue
        if tab == "past" and not (is_past_date or is_finalized_non_accepted):
            continue

        is_rider = booking.rider_id == user.id
        other_id = commute.user_id if is_rider else booking.rider_id
        other_user = users_by_id.get(other_id)
        if other_user is None:
            continue

        hide_labels = is_rider and booking.status == "pending"
        items.append(
            MyRideItemOut(
                booking_id=booking.id,
                request_group_id=booking.request_group_id,
                commute_id=commute.id,
                ride_id=ride.id,
                ride_date=ride.ride_date,
                depart_local_time=commute.depart_local_time,
                origin_label="Approx. pickup area" if hide_labels else commute.origin_label,
                dest_label="Approx. drop-off area" if hide_labels else commute.dest_label,
                role="rider" if is_rider else "driver",
                other_user=UserPublicOut.from_user(other_user),
                status=booking.status,
                meeting_mode=booking.meeting_mode,
                cost_share_paise=booking.cost_share_paise,
            )
        )
        if len(items) >= limit:
            break
    return items


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
async def delete_me(
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> None:
    """Scrub PII, revoke tokens, deactivate commutes/requests, and cancel future bookings."""
    now = datetime.now(UTC)
    today = today_local()
    user.name = "Deleted User"
    user.phone = None
    user.email = f"deleted-{user.id}@deleted.invalid"
    user.deleted_at = now

    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    await db.execute(
        update(DriverCommute).where(DriverCommute.user_id == user.id).values(active=False)
    )
    await db.execute(
        update(RiderRequest).where(RiderRequest.user_id == user.id).values(active=False)
    )
    future_ride_ids = (
        await db.scalars(select(Ride.id).where(Ride.ride_date >= today))
    ).all()
    if future_ride_ids:
        await db.execute(
            update(Booking)
            .where(
                Booking.rider_id == user.id,
                Booking.ride_id.in_(future_ride_ids),
                Booking.status.in_(["pending", "accepted"]),
            )
            .values(status="cancelled_by_rider", decided_at=now)
        )
        # Also cancel future rides & bookings where the deleted user is the driver
        from app.services.notifications import emit_notification

        driver_rides = (
            await db.scalars(
                select(Ride)
                .join(DriverCommute, Ride.commute_id == DriverCommute.id)
                .where(
                    DriverCommute.user_id == user.id,
                    Ride.ride_date >= today,
                    Ride.status == "scheduled",
                )
            )
        ).all()
        if driver_rides:
            d_ride_map = {r.id: r.ride_date for r in driver_rides}
            for r in driver_rides:
                r.status = "cancelled"
            driver_bookings = (
                await db.scalars(
                    select(Booking).where(
                        Booking.ride_id.in_(list(d_ride_map.keys())),
                        Booking.status.in_(["pending", "accepted"]),
                    )
                )
            ).all()
            for b in driver_bookings:
                b.status = "cancelled_by_driver"
                b.decided_at = now
                await emit_notification(
                    db,
                    user_id=b.rider_id,
                    notif_type="cancelled",
                    payload={
                        "booking_id": b.id,
                        "ride_date": str(d_ride_map[b.ride_id]),
                        "by": "cancelled_by_driver",
                    },
                    dedupe_key=f"cancelled:{b.id}:{b.rider_id}",
                    email_template="booking_cancelled",
                )
    db.add(
        AuditLog(
            actor_id=user.id,
            action="account_deleted",
            entity="user",
            entity_id=str(user.id),
            payload={},
        )
    )
    await db.commit()
