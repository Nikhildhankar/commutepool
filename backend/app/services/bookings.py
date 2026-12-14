import asyncio
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.geo import LatLng, project_point_onto_route
from app.models.auth import User, Vehicle
from app.models.booking import AuditLog, Booking
from app.models.commute import DriverCommute, Ride
from app.models.safety import Block
from app.schemas.booking import (
    AcceptIn,
    BookingCreateIn,
    BookingOut,
    CancelDatesIn,
    CancelIn,
    DeclineIn,
    RequestGroupOut,
)
from app.scoring.cost_share import (
    compute_rider_share_from_rate_paise,
    suggested_and_max_rate_paise,
)
from app.services.commutes import get_owned_commute, get_owned_request
from app.services.notifications import emit_notification
from app.services.ride_gen import today_local

# Process-local lock to serialize critical sections on SQLite tests where FOR UPDATE is a no-op
_accept_lock = asyncio.Lock()


def _to_booking_out(b: Booking, ride_date=None) -> BookingOut:
    return BookingOut(
        id=b.id,
        request_group_id=b.request_group_id,
        ride_id=b.ride_id,
        ride_date=ride_date,
        rider_id=b.rider_id,
        rider_request_id=b.rider_request_id,
        meeting_mode=b.meeting_mode,
        status=b.status,
        cost_share_paise=b.cost_share_paise,
        message=b.message,
        decision_reason=b.decision_reason,
        created_at=b.created_at,
        decided_at=b.decided_at,
    )


async def _load_group_by_idempotency(
    db: AsyncSession, rider_id: int, idempotency_key: str
) -> RequestGroupOut | None:
    gid = await db.scalar(
        select(Booking.request_group_id).where(
            Booking.rider_id == rider_id,
            Booking.idempotency_key == idempotency_key,
        )
    )
    if gid is None:
        return None
    pairs = (
        await db.execute(
            select(Booking, Ride.ride_date, Ride.commute_id)
            .join(Ride, Booking.ride_id == Ride.id)
            .where(Booking.request_group_id == gid)
            .order_by(Ride.ride_date.asc())
        )
    ).all()
    if not pairs:
        return None
    return RequestGroupOut(
        request_group_id=gid,
        commute_id=pairs[0][2],
        bookings=[_to_booking_out(b, rdate) for b, rdate, _ in pairs],
    )


def _require_phone(user: User) -> None:
    if not (user.phone and user.phone.strip()):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "phone_required",
                "message": "Add your phone number in Profile before booking or accepting rides.",
            },
        )


async def create_booking_group(
    db: AsyncSession,
    rider: User,
    data: BookingCreateIn,
    idempotency_key: str | None = None,
) -> RequestGroupOut:
    """Create one pending booking per chosen ride date in a single request group."""
    _require_phone(rider)
    if idempotency_key:
        existing_group = await _load_group_by_idempotency(db, rider.id, idempotency_key)
        if existing_group is not None:
            return existing_group

    req = await get_owned_request(db, data.rider_request_id, rider)
    commute = await db.scalar(
        select(DriverCommute).where(
            DriverCommute.id == data.commute_id,
            DriverCommute.community_id == rider.community_id,
            DriverCommute.active.is_(True),
        )
    )
    if commute is None or commute.user_id == rider.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Commute not found")

    is_blocked = await db.scalar(
        select(Block.blocker_id).where(
            or_(
                and_(Block.blocker_id == rider.id, Block.blocked_id == commute.user_id),
                and_(Block.blocker_id == commute.user_id, Block.blocked_id == rider.id),
            )
        )
    )
    if is_blocked is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Commute not found")

    unique_ride_ids = sorted(set(data.ride_ids))
    today = today_local()
    max_date = today + timedelta(days=60)
    rides = (
        await db.scalars(
            select(Ride).where(
                Ride.id.in_(unique_ride_ids),
                Ride.commute_id == commute.id,
                Ride.status == "scheduled",
                Ride.ride_date >= today,
                Ride.ride_date <= max_date,
            )
        )
    ).all()
    if len(rides) != len(unique_ride_ids):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="One or more selected dates are invalid or outside the 60-day window.",
        )

    # Check current seat availability
    accepted_counts = dict(
        (
            await db.execute(
                select(Booking.ride_id, func.count(Booking.id))
                .where(Booking.ride_id.in_(unique_ride_ids), Booking.status == "accepted")
                .group_by(Booking.ride_id)
            )
        ).all()
    )
    full_dates = [
        str(r.ride_date)
        for r in rides
        if r.seats_total - accepted_counts.get(r.id, 0) <= 0
    ]
    if full_dates:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "rides_full",
                "message": f"No seats left on {', '.join(full_dates)}.",
                "full_dates": full_dates,
            },
        )

    route_pts: list[LatLng] = [(float(p[0]), float(p[1])) for p in commute.route_coords]
    p_proj = project_point_onto_route((req.pickup_lat, req.pickup_lng), route_pts)
    d_proj = project_point_onto_route((req.dropoff_lat, req.dropoff_lng), route_pts)
    shared_m = max(0.0, (d_proj.fraction - p_proj.fraction) * commute.route_distance_m)
    driver_vehicle = await db.scalar(select(Vehicle).where(Vehicle.user_id == commute.user_id))
    v_type = getattr(driver_vehicle, "vehicle_type", "car") if driver_vehicle else "car"
    v_cc = getattr(driver_vehicle, "engine_cc", None) if driver_vehicle else None
    suggested_rate, max_cap = suggested_and_max_rate_paise(v_type, v_cc)
    rate_paise_per_km = (
        min(commute.custom_rate_paise_per_km, max_cap)
        if getattr(commute, "custom_rate_paise_per_km", None) is not None
        else suggested_rate
    )
    rider_paise = compute_rider_share_from_rate_paise(shared_m, rate_paise_per_km)

    if data.meeting_mode == "door":
        mp = (req.pickup_lat, req.pickup_lng)
        md = (req.dropoff_lat, req.dropoff_lng)
    else:
        mp = p_proj.snapped_point
        md = d_proj.snapped_point

    group_id = str(uuid.uuid4())
    created_bookings: list[tuple[Booking, object]] = []
    for idx, r in enumerate(sorted(rides, key=lambda x: x.ride_date)):
        b = Booking(
            request_group_id=group_id,
            idempotency_key=idempotency_key if idx == 0 else None,
            ride_id=r.id,
            rider_id=rider.id,
            rider_request_id=req.id,
            meeting_mode=data.meeting_mode,
            pickup_lat=mp[0],
            pickup_lng=mp[1],
            dropoff_lat=md[0],
            dropoff_lng=md[1],
            shared_distance_m=shared_m,
            message=data.message.strip() if data.message else None,
            status="pending",
            cost_share_paise=rider_paise,
        )
        db.add(b)
        created_bookings.append((b, r.ride_date))

    await emit_notification(
        db,
        user_id=commute.user_id,
        notif_type="new_request",
        payload={"request_group_id": group_id, "commute_id": commute.id, "count": len(rides)},
        dedupe_key=f"new_request:{group_id}:{commute.user_id}",
        email_template="new_request",
    )

    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        if idempotency_key:
            existing_group = await _load_group_by_idempotency(db, rider.id, idempotency_key)
            if existing_group is not None:
                return existing_group
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "duplicate_booking",
                "message": "You already have an active booking on one of these dates.",
            },
        ) from exc

    for b, _ in created_bookings:
        await db.refresh(b)

    return RequestGroupOut(
        request_group_id=group_id,
        commute_id=commute.id,
        bookings=[_to_booking_out(b, rdate) for b, rdate in created_bookings],
    )


async def _load_driver_group_bookings(
    db: AsyncSession,
    group_id: str,
    driver: User,
    booking_ids: list[int] | None,
) -> list[tuple[Booking, Ride, DriverCommute]]:
    rows = (
        await db.execute(
            select(Booking, Ride, DriverCommute)
            .join(Ride, Booking.ride_id == Ride.id)
            .join(DriverCommute, Ride.commute_id == DriverCommute.id)
            .where(
                Booking.request_group_id == group_id,
                DriverCommute.user_id == driver.id,
                DriverCommute.community_id == driver.community_id,
            )
            .order_by(Ride.id.asc())
        )
    ).all()
    if not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Request group not found")

    if booking_ids is not None:
        id_set = set(booking_ids)
        rows = [row for row in rows if row[0].id in id_set]
        if not rows:
            raise HTTPException(status_code=400, detail="No matching bookings selected")

    pending = [row for row in rows if row[0].status == "pending"]
    if not pending:
        raise HTTPException(status_code=409, detail="No pending bookings in this selection")
    return pending


async def accept_booking_group(
    db: AsyncSession,
    driver: User,
    group_id: str,
    data: AcceptIn,
) -> RequestGroupOut:
    """Atomically accept pending bookings with ascending ride.id FOR UPDATE locks."""
    _require_phone(driver)
    async with _accept_lock:
        rows = await _load_driver_group_bookings(db, group_id, driver, data.booking_ids)
        ride_ids = sorted({r.id for _, r, _ in rows})

        # Lock Ride rows in ascending id order to prevent deadlocks
        locked_rides = (
            await db.scalars(
                select(Ride)
                .where(Ride.id.in_(ride_ids))
                .order_by(Ride.id.asc())
                .with_for_update()
            )
        ).all()
        ride_map = {r.id: r for r in locked_rides}

        accepted_counts = dict(
            (
                await db.execute(
                    select(Booking.ride_id, func.count(Booking.id))
                    .where(Booking.ride_id.in_(ride_ids), Booking.status == "accepted")
                    .group_by(Booking.ride_id)
                )
            ).all()
        )

        full_rides = [
            ride_map[rid]
            for rid in ride_ids
            if ride_map[rid].status != "scheduled"
            or ride_map[rid].seats_total - accepted_counts.get(rid, 0) <= 0
        ]
        if full_rides:
            full_ids = [r.id for r in full_rides]
            full_dates = [str(r.ride_date) for r in full_rides]
            await db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "rides_full",
                    "message": "Some dates are full: " + ", ".join(full_dates),
                    "full_ride_ids": full_ids,
                    "full_dates": full_dates,
                },
            )

        now = datetime.now(UTC)
        ride_dates = {r.id: r.ride_date for _, r, _ in rows}
        commute_id = rows[0][2].id
        for b, _, _ in rows:
            b.status = "accepted"
            b.decided_at = now

        db.add(
            AuditLog(
                actor_id=driver.id,
                action="booking_group_accepted",
                entity="request_group",
                entity_id=group_id,
                payload={"booking_ids": [b.id for b, _, _ in rows], "ride_ids": ride_ids},
            )
        )
        rider_id = rows[0][0].rider_id
        await emit_notification(
            db,
            user_id=rider_id,
            notif_type="accepted",
            payload={"request_group_id": group_id, "commute_id": commute_id, "count": len(rows)},
            dedupe_key=f"accepted:{group_id}:{','.join(str(b.id) for b, _, _ in rows)}",
            email_template="booking_accepted",
        )
        await db.commit()

        return RequestGroupOut(
            request_group_id=group_id,
            commute_id=commute_id,
            bookings=[_to_booking_out(b, ride_dates[b.ride_id]) for b, _, _ in rows],
        )


async def decline_booking_group(
    db: AsyncSession,
    driver: User,
    group_id: str,
    data: DeclineIn,
) -> RequestGroupOut:
    rows = await _load_driver_group_bookings(db, group_id, driver, data.booking_ids)
    now = datetime.now(UTC)
    for b, _, _ in rows:
        b.status = "declined"
        b.decision_reason = data.reason.strip() if data.reason else None
        b.decided_at = now

    db.add(
        AuditLog(
            actor_id=driver.id,
            action="booking_group_declined",
            entity="request_group",
            entity_id=group_id,
            payload={"booking_ids": [b.id for b, _, _ in rows], "reason": data.reason},
        )
    )
    await emit_notification(
        db,
        user_id=rows[0][0].rider_id,
        notif_type="declined",
        payload={"request_group_id": group_id, "reason": data.reason},
        dedupe_key=f"declined:{group_id}:{','.join(str(b.id) for b, _, _ in rows)}",
        email_template="booking_declined",
    )
    await db.commit()
    return RequestGroupOut(
        request_group_id=group_id,
        commute_id=rows[0][2].id,
        bookings=[_to_booking_out(b, r.ride_date) for b, r, _ in rows],
    )


async def cancel_booking(
    db: AsyncSession,
    actor: User,
    booking_id: int,
    data: CancelIn,
) -> BookingOut:
    row = (
        await db.execute(
            select(Booking, Ride, DriverCommute)
            .join(Ride, Booking.ride_id == Ride.id)
            .join(DriverCommute, Ride.commute_id == DriverCommute.id)
            .where(Booking.id == booking_id, DriverCommute.community_id == actor.community_id)
        )
    ).first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")

    booking, ride, commute = row
    if actor.id == booking.rider_id:
        new_status = "cancelled_by_rider"
    elif actor.id == commute.user_id:
        new_status = "cancelled_by_driver"
    else:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")

    if booking.status not in {"pending", "accepted"}:
        raise HTTPException(status_code=409, detail="Booking is already finalized")

    booking.status = new_status
    booking.decision_reason = data.reason.strip() if data.reason else None
    booking.decided_at = datetime.now(UTC)
    db.add(
        AuditLog(
            actor_id=actor.id,
            action=new_status,
            entity="booking",
            entity_id=str(booking.id),
            payload={"ride_id": ride.id, "reason": data.reason},
        )
    )
    recipient_id = commute.user_id if actor.id == booking.rider_id else booking.rider_id
    await emit_notification(
        db,
        user_id=recipient_id,
        notif_type="cancelled",
        payload={"booking_id": booking.id, "ride_date": str(ride.ride_date), "by": new_status},
        dedupe_key=f"cancelled:{booking.id}:{recipient_id}",
        email_template="booking_cancelled",
    )
    await db.commit()
    await db.refresh(booking)
    return _to_booking_out(booking, ride.ride_date)


async def cancel_commute_dates(
    db: AsyncSession,
    driver: User,
    commute_id: int,
    data: CancelDatesIn,
) -> dict:
    commute = await get_owned_commute(db, commute_id, driver)
    today = today_local()
    stmt = select(Ride).where(
        Ride.commute_id == commute.id,
        Ride.ride_date >= today,
        Ride.status == "scheduled",
    )
    if not data.cancel_all:
        if not data.ride_ids:
            raise HTTPException(status_code=400, detail="Provide ride_ids or cancel_all=true")
        stmt = stmt.where(Ride.id.in_(data.ride_ids))

    rides = (await db.scalars(stmt)).all()
    if not rides:
        return {"cancelled_rides": 0, "cancelled_bookings": 0}

    ride_ids = [r.id for r in rides]
    now = datetime.now(UTC)
    for r in rides:
        r.status = "cancelled"

    active_bookings = (
        await db.scalars(
            select(Booking).where(
                Booking.ride_id.in_(ride_ids),
                Booking.status.in_(["pending", "accepted"]),
            )
        )
    ).all()
    ride_date_map = {r.id: r.ride_date for r in rides}
    for b in active_bookings:
        b.status = "cancelled_by_driver"
        b.decision_reason = data.reason.strip() if data.reason else None
        b.decided_at = now
        await emit_notification(
            db,
            user_id=b.rider_id,
            notif_type="cancelled",
            payload={
                "booking_id": b.id,
                "ride_date": str(ride_date_map.get(b.ride_id, "")),
                "by": "cancelled_by_driver",
            },
            dedupe_key=f"cancelled:{b.id}:{b.rider_id}",
            email_template="booking_cancelled",
        )

    db.add(
        AuditLog(
            actor_id=driver.id,
            action="commute_dates_cancelled",
            entity="driver_commute",
            entity_id=str(commute.id),
            payload={"ride_ids": ride_ids, "reason": data.reason},
        )
    )
    await db.commit()
    return {"cancelled_rides": len(rides), "cancelled_bookings": len(active_bookings)}
