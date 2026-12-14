from fastapi import HTTPException, status
from sqlalchemy import select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.geo import haversine_m, project_point_onto_route
from app.models.auth import User
from app.models.commute import DriverCommute, Ride, RiderRequest
from app.routing import (
    FakeRoutingProvider,
    OsrmRoutingProvider,
    RoutingProvider,
    RoutingUnavailableError,
    UnroutableError,
)
from app.schemas.commute import (
    CommuteCreateIn,
    CommutePatchIn,
    RequestCreateIn,
    RequestPatchIn,
)
from app.scoring.cost_share import suggested_and_max_rate_paise
from app.services.notifications import emit_notification
from app.services.ride_gen import generate_rides_for_commute, today_local


def get_routing_provider() -> RoutingProvider:
    """FastAPI dependency returning the configured RoutingProvider."""
    if settings.use_fake_routing:
        return FakeRoutingProvider()
    return OsrmRoutingProvider(settings.osrm_url)


async def _sync_commute_postgis(db: AsyncSession, commute: DriverCommute) -> None:
    """Populate PostGIS geography columns when running on PostgreSQL."""
    if db.bind is None or db.bind.dialect.name != "postgresql":
        return
    if len(commute.route_coords) < 2:
        return
    line_wkt = "LINESTRING(" + ", ".join(f"{lng} {lat}" for lat, lng in commute.route_coords) + ")"
    await db.execute(
        text(
            "UPDATE driver_commutes SET "
            "origin_geom = ST_SetSRID(ST_MakePoint(:olng, :olat), 4326)::geography, "
            "dest_geom = ST_SetSRID(ST_MakePoint(:dlng, :dlat), 4326)::geography, "
            "route_geog = ST_GeogFromText(:wkt) "
            "WHERE id = :cid"
        ),
        {
            "olng": commute.origin_lng,
            "olat": commute.origin_lat,
            "dlng": commute.dest_lng,
            "dlat": commute.dest_lat,
            "wkt": line_wkt,
            "cid": commute.id,
        },
    )


async def _sync_request_postgis(db: AsyncSession, req: RiderRequest) -> None:
    if db.bind is None or db.bind.dialect.name != "postgresql":
        return
    await db.execute(
        text(
            "UPDATE rider_requests SET "
            "pickup_geom = ST_SetSRID(ST_MakePoint(:plng, :plat), 4326)::geography, "
            "dropoff_geom = ST_SetSRID(ST_MakePoint(:dlng, :dlat), 4326)::geography "
            "WHERE id = :rid"
        ),
        {
            "plng": req.pickup_lng,
            "plat": req.pickup_lat,
            "dlng": req.dropoff_lng,
            "dlat": req.dropoff_lat,
            "rid": req.id,
        },
    )


async def _has_future_accepted_bookings(db: AsyncSession, commute_id: int) -> bool:
    """Check if future accepted bookings exist for this commute."""
    from app.models.booking import Booking

    stmt = (
        select(Booking.id)
        .join(Ride, Booking.ride_id == Ride.id)
        .where(
            Ride.commute_id == commute_id,
            Ride.ride_date >= today_local(),
            Booking.status == "accepted",
        )
        .limit(1)
    )
    return (await db.scalar(stmt)) is not None


async def _notify_waiting_riders(db: AsyncSession, commute: DriverCommute) -> None:
    """Notify riders with notify_on_match=True whose route matches the new commute."""
    route_pts = [(float(p[0]), float(p[1])) for p in (commute.route_coords or [])]
    if len(route_pts) < 2:
        return
    waiting = (
        await db.scalars(
            select(RiderRequest).where(
                RiderRequest.community_id == commute.community_id,
                RiderRequest.active.is_(True),
                RiderRequest.notify_on_match.is_(True),
                RiderRequest.user_id != commute.user_id,
            )
        )
    ).all()
    for req in waiting:
        if (req.days_mask & commute.days_mask) == 0:
            continue
        if req.non_smoking_only and not commute.smoking_ok:
            continue
        max_dist = max(float(req.max_walk_m), float(settings.door_radius_m))
        p_proj = project_point_onto_route((req.pickup_lat, req.pickup_lng), route_pts)
        d_proj = project_point_onto_route((req.dropoff_lat, req.dropoff_lng), route_pts)
        if p_proj.distance_m <= max_dist and d_proj.distance_m <= max_dist:
            await emit_notification(
                db,
                user_id=req.user_id,
                notif_type="match_available",
                payload={
                    "commute_id": commute.id,
                    "request_id": req.id,
                    "origin_label": commute.origin_label,
                    "dest_label": commute.dest_label,
                    "depart_local_time": str(commute.depart_local_time)[:5],
                },
                dedupe_key=f"match_avail:{commute.id}:{req.id}",
                email_template="match_available",
            )


async def create_commute(
    db: AsyncSession,
    user: User,
    data: CommuteCreateIn,
    routing: RoutingProvider,
) -> DriverCommute:
    if user.vehicle is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "vehicle_required",
                "message": "Please add your vehicle in Profile before posting a commute.",
            },
        )
    if data.seats > user.vehicle.seats - 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "seats_exceed_vehicle",
                "message": f"Seats offered cannot exceed {user.vehicle.seats - 1}.",
            },
        )
    v_type = getattr(user.vehicle, "vehicle_type", "car")
    v_cc = getattr(user.vehicle, "engine_cc", None)
    _, max_cap = suggested_and_max_rate_paise(v_type, v_cc)
    if data.custom_rate_paise_per_km is not None and data.custom_rate_paise_per_km > max_cap:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "rate_exceeds_cap",
                "message": f"Cost share cannot exceed ₹{max_cap / 100:.2f}/km for this vehicle.",
            },
        )

    try:
        route_res = await routing.route(
            [(data.origin_lat, data.origin_lng), (data.dest_lat, data.dest_lng)]
        )
    except UnroutableError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "unroutable",
                "message": "We could not find a driving route between these points.",
            },
        ) from exc
    except RoutingUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "routing_unavailable",
                "message": "Routing is temporarily unavailable. Try again shortly.",
            },
        ) from exc

    commute = DriverCommute(
        user_id=user.id,
        community_id=user.community_id,
        origin_lat=data.origin_lat,
        origin_lng=data.origin_lng,
        dest_lat=data.dest_lat,
        dest_lng=data.dest_lng,
        origin_label=data.origin_label.strip(),
        dest_label=data.dest_label.strip(),
        depart_local_time=data.depart_local_time,
        window_min=data.window_min,
        days_mask=data.days_mask,
        seats=data.seats,
        max_detour_min=data.max_detour_min,
        start_date=data.start_date,
        end_date=data.end_date,
        smoking_ok=data.smoking_ok,
        category=data.category,
        custom_rate_paise_per_km=data.custom_rate_paise_per_km,
        vehicle_options=list(data.vehicle_options),
        route_coords=[[lat, lng] for lat, lng in route_res.geometry],
        route_duration_s=route_res.duration_s,
        route_distance_m=route_res.distance_m,
    )
    db.add(commute)
    await db.flush()
    await _sync_commute_postgis(db, commute)
    await generate_rides_for_commute(db, commute)
    await _notify_waiting_riders(db, commute)
    await db.commit()
    await db.refresh(commute)
    return commute


async def get_owned_commute(db: AsyncSession, commute_id: int, user: User) -> DriverCommute:
    commute = await db.scalar(
        select(DriverCommute).where(
            DriverCommute.id == commute_id,
            DriverCommute.user_id == user.id,
            DriverCommute.community_id == user.community_id,
        )
    )
    if commute is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Commute not found")
    return commute


async def update_commute(
    db: AsyncSession,
    user: User,
    commute_id: int,
    data: CommutePatchIn,
    routing: RoutingProvider,
) -> DriverCommute:
    commute = await get_owned_commute(db, commute_id, user)
    route_changed = any(
        getattr(data, f) is not None
        for f in ("origin_lat", "origin_lng", "dest_lat", "dest_lng")
    )
    schedule_changed = (
        data.depart_local_time is not None or data.days_mask is not None
    )

    if (route_changed or schedule_changed) and await _has_future_accepted_bookings(db, commute.id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "has_accepted_bookings",
                "message": "Cancel or finish your accepted rides to change these.",
            },
        )

    if route_changed:
        olat = data.origin_lat if data.origin_lat is not None else commute.origin_lat
        olng = data.origin_lng if data.origin_lng is not None else commute.origin_lng
        dlat = data.dest_lat if data.dest_lat is not None else commute.dest_lat
        dlng = data.dest_lng if data.dest_lng is not None else commute.dest_lng
        if haversine_m((olat, olng), (dlat, dlng)) < 500.0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Origin and destination must be at least 500 m apart",
            )
        try:
            res = await routing.route([(olat, olng), (dlat, dlng)])
        except UnroutableError as exc:
            raise HTTPException(status_code=400, detail="No driving route found") from exc
        except RoutingUnavailableError as exc:
            raise HTTPException(status_code=503, detail="Routing temporarily unavailable") from exc
        commute.origin_lat, commute.origin_lng = olat, olng
        commute.dest_lat, commute.dest_lng = dlat, dlng
        commute.route_coords = [[lat, lng] for lat, lng in res.geometry]
        commute.route_duration_s = res.duration_s
        commute.route_distance_m = res.distance_m

    for field in (
        "origin_label",
        "dest_label",
        "depart_local_time",
        "window_min",
        "days_mask",
        "max_detour_min",
        "active",
        "smoking_ok",
        "category",
    ):
        val = getattr(data, field)
        if val is not None:
            setattr(commute, field, val.strip() if isinstance(val, str) else val)

    if data.seats is not None:
        if user.vehicle and data.seats > user.vehicle.seats - 1:
            raise HTTPException(status_code=400, detail="Seats exceed vehicle capacity")
        from sqlalchemy import func

        from app.models.booking import Booking

        max_booked = await db.scalar(
            select(func.max(func.count(Booking.id)))
            .select_from(Ride)
            .join(Booking, Booking.ride_id == Ride.id)
            .where(
                Ride.commute_id == commute.id,
                Ride.ride_date >= today_local(),
                Ride.status == "scheduled",
                Booking.status == "accepted",
            )
            .group_by(Ride.id)
        )
        # SQLite doesn't support nested aggregates; compute per-ride counts cleanly
        counts = (
            await db.execute(
                select(func.count(Booking.id))
                .join(Ride, Booking.ride_id == Ride.id)
                .where(
                    Ride.commute_id == commute.id,
                    Ride.ride_date >= today_local(),
                    Ride.status == "scheduled",
                    Booking.status == "accepted",
                )
                .group_by(Ride.id)
            )
        ).scalars().all()
        if any(c > data.seats for c in counts):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot reduce seats below existing accepted bookings.",
            )
        _ = max_booked
        commute.seats = data.seats
        await db.execute(
            update(Ride)
            .where(
                Ride.commute_id == commute.id,
                Ride.ride_date >= today_local(),
                Ride.status == "scheduled",
            )
            .values(seats_total=data.seats)
        )

    await _sync_commute_postgis(db, commute)
    await db.commit()
    await db.refresh(commute)
    return commute


async def delete_commute(db: AsyncSession, user: User, commute_id: int) -> None:
    from datetime import UTC, datetime

    from app.models.booking import AuditLog, Booking
    from app.services.notifications import emit_notification

    commute = await get_owned_commute(db, commute_id, user)
    commute.active = False
    today = today_local()
    future_rides = (
        await db.scalars(
            select(Ride).where(
                Ride.commute_id == commute.id,
                Ride.ride_date >= today,
                Ride.status == "scheduled",
            )
        )
    ).all()
    ride_date_map = {r.id: r.ride_date for r in future_rides}
    for r in future_rides:
        r.status = "cancelled"

    if ride_date_map:
        now = datetime.now(UTC)
        bookings = (
            await db.scalars(
                select(Booking).where(
                    Booking.ride_id.in_(list(ride_date_map.keys())),
                    Booking.status.in_(["pending", "accepted"]),
                )
            )
        ).all()
        for b in bookings:
            b.status = "cancelled_by_driver"
            b.decided_at = now
            await emit_notification(
                db,
                user_id=b.rider_id,
                notif_type="cancelled",
                payload={
                    "booking_id": b.id,
                    "ride_date": str(ride_date_map[b.ride_id]),
                    "by": "cancelled_by_driver",
                },
                dedupe_key=f"cancelled:{b.id}:{b.rider_id}",
                email_template="booking_cancelled",
            )
        db.add(
            AuditLog(
                actor_id=user.id,
                action="commute_deleted",
                entity="driver_commute",
                entity_id=str(commute.id),
                payload={"cancelled_rides": len(future_rides), "cancelled_bookings": len(bookings)},
            )
        )
    await db.commit()


async def create_request(db: AsyncSession, user: User, data: RequestCreateIn) -> RiderRequest:
    req = RiderRequest(
        user_id=user.id,
        community_id=user.community_id,
        pickup_lat=data.pickup_lat,
        pickup_lng=data.pickup_lng,
        dropoff_lat=data.dropoff_lat,
        dropoff_lng=data.dropoff_lng,
        pickup_label=data.pickup_label.strip(),
        dropoff_label=data.dropoff_label.strip(),
        window_start_local=data.window_start_local,
        window_min=data.window_min,
        days_mask=data.days_mask,
        max_walk_m=data.max_walk_m,
        start_date=data.start_date,
        end_date=data.end_date,
        notify_on_match=data.notify_on_match,
        non_smoking_only=data.non_smoking_only,
        category=data.category,
    )
    db.add(req)
    await db.flush()
    await _sync_request_postgis(db, req)
    await db.commit()
    await db.refresh(req)
    return req


async def get_owned_request(db: AsyncSession, request_id: int, user: User) -> RiderRequest:
    req = await db.scalar(
        select(RiderRequest).where(
            RiderRequest.id == request_id,
            RiderRequest.user_id == user.id,
            RiderRequest.community_id == user.community_id,
        )
    )
    if req is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Request not found")
    return req


async def update_request(
    db: AsyncSession,
    user: User,
    request_id: int,
    data: RequestPatchIn,
) -> RiderRequest:
    req = await get_owned_request(db, request_id, user)
    for field in (
        "window_start_local",
        "window_min",
        "days_mask",
        "max_walk_m",
        "notify_on_match",
        "non_smoking_only",
        "active",
        "category",
    ):
        val = getattr(data, field)
        if val is not None:
            setattr(req, field, val)
    await db.commit()
    await db.refresh(req)
    return req


async def delete_request(db: AsyncSession, user: User, request_id: int) -> None:
    req = await get_owned_request(db, request_id, user)
    req.active = False
    await db.commit()
