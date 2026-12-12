from dataclasses import dataclass
from datetime import date, time, timedelta

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.db import Base
from app.geo import LatLng, ProjectionResult, project_point_onto_route
from app.models.auth import User
from app.models.commute import DriverCommute, Ride, RiderRequest

STAGE1_TIME_BUFFER_MIN = 10


@dataclass(slots=True)
class Stage1Candidate:
    """Surviving Stage 1 candidate with projections and available ride dates."""

    commute: DriverCommute
    driver: User
    p_proj: ProjectionResult
    d_proj: ProjectionResult
    available_dates: list[tuple[int, date, int]]  # (ride_id, ride_date, seats_left)
    min_seats_left: int
    est_pickup_s: float
    cheap_score: float


def _time_to_seconds(t: time) -> int:
    return t.hour * 3600 + t.minute * 60 + t.second


def _circular_time_diff_s(a_s: float, b_s: float) -> float:
    """Signed difference (a_s - b_s) wrapped to [-43200, 43200] seconds."""
    diff = (a_s - b_s) % 86400.0
    if diff > 43200.0:
        diff -= 86400.0
    return diff


async def _get_blocked_user_ids(db: AsyncSession, user_id: int) -> set[int]:
    """Return all user IDs blocked in either direction (if blocks table exists)."""
    if "blocks" not in Base.metadata.tables:
        return set()
    blocks_tbl = Base.metadata.tables["blocks"]
    rows_a = (
        await db.scalars(
            select(blocks_tbl.c.blocked_id).where(blocks_tbl.c.blocker_id == user_id)
        )
    ).all()
    rows_b = (
        await db.scalars(
            select(blocks_tbl.c.blocker_id).where(blocks_tbl.c.blocked_id == user_id)
        )
    ).all()
    return set(rows_a) | set(rows_b)


async def _get_accepted_counts(db: AsyncSession, ride_ids: list[int]) -> dict[int, int]:
    """Return {ride_id: accepted_count} when bookings table exists."""
    if not ride_ids or "bookings" not in Base.metadata.tables:
        return {}
    bookings_tbl = Base.metadata.tables["bookings"]
    rows = (
        await db.execute(
            select(bookings_tbl.c.ride_id, func.count(bookings_tbl.c.id))
            .where(
                bookings_tbl.c.ride_id.in_(ride_ids),
                bookings_tbl.c.status == "accepted",
            )
            .group_by(bookings_tbl.c.ride_id)
        )
    ).all()
    return {int(r[0]): int(r[1]) for r in rows}


async def _postgis_corridor_ids(
    db: AsyncSession,
    request: RiderRequest,
    corridor_m: float,
) -> set[int] | None:
    """Use PostGIS GiST ST_DWithin + ST_LineLocatePoint pre-filter on PostgreSQL."""
    if db.bind is None or db.bind.dialect.name != "postgresql":
        return None
    rows = (
        await db.execute(
            text(
                "SELECT id FROM driver_commutes "
                "WHERE community_id = :cid AND active = true AND user_id != :uid "
                "AND route_geog IS NOT NULL "
                "AND ST_DWithin(route_geog, "
                "ST_SetSRID(ST_MakePoint(:plng, :plat), 4326)::geography, :rad) "
                "AND ST_DWithin(route_geog, "
                "ST_SetSRID(ST_MakePoint(:dlng, :dlat), 4326)::geography, :rad)"
            ),
            {
                "cid": request.community_id,
                "uid": request.user_id,
                "plng": request.pickup_lng,
                "plat": request.pickup_lat,
                "dlng": request.dropoff_lng,
                "dlat": request.dropoff_lat,
                "rad": corridor_m,
            },
        )
    ).all()
    return {int(r[0]) for r in rows}


async def filter_stage1_candidates(
    db: AsyncSession,
    request: RiderRequest,
    today: date,
    door_radius_m: int = 1500,
    day_filter: int | None = None,
    category_filter: str | None = None,
    limit: int = 10,
) -> list[Stage1Candidate]:
    """Run Stage 1 candidate filter and return up to `limit` candidates sorted by cheap score."""
    corridor_m = float(max(request.max_walk_m, door_radius_m))
    blocked_ids = await _get_blocked_user_ids(db, request.user_id)
    pg_ids = await _postgis_corridor_ids(db, request, corridor_m)

    horizon_end = today + timedelta(days=60)
    req_start = max(request.start_date, today)
    req_end = min(request.end_date, horizon_end) if request.end_date else horizon_end
    if req_end < req_start:
        return []

    stmt = select(DriverCommute).where(
        DriverCommute.community_id == request.community_id,
        DriverCommute.active.is_(True),
        DriverCommute.user_id != request.user_id,
        DriverCommute.start_date <= req_end,
    )
    if pg_ids is not None:
        if not pg_ids:
            return []
        stmt = stmt.where(DriverCommute.id.in_(pg_ids))
    if request.non_smoking_only:
        stmt = stmt.where(DriverCommute.smoking_ok.is_(False))
    effective_category = category_filter if category_filter is not None else request.category
    if effective_category in ("college", "office"):
        stmt = stmt.where(DriverCommute.category.in_([effective_category, "general"]))
    elif effective_category == "general" and category_filter == "general":
        stmt = stmt.where(DriverCommute.category == "general")

    commutes = (await db.scalars(stmt)).all()
    if not commutes:
        return []

    # Load drivers with vehicles
    driver_ids = list({c.user_id for c in commutes if c.user_id not in blocked_ids})
    if not driver_ids:
        return []
    drivers_rows = (
        await db.scalars(
            select(User)
            .options(selectinload(User.vehicle))
            .where(
                User.id.in_(driver_ids),
                User.deleted_at.is_(None),
                User.verified_at.is_not(None),
            )
        )
    ).all()
    drivers_by_id = {u.id: u for u in drivers_rows}

    # Load overlapping scheduled rides within 60 days
    commute_ids = [c.id for c in commutes if c.user_id in drivers_by_id]
    if not commute_ids:
        return []
    rides = (
        await db.scalars(
            select(Ride)
            .where(
                Ride.commute_id.in_(commute_ids),
                Ride.status == "scheduled",
                Ride.ride_date >= req_start,
                Ride.ride_date <= req_end,
            )
            .order_by(Ride.ride_date.asc())
        )
    ).all()
    accepted_map = await _get_accepted_counts(db, [r.id for r in rides])

    rides_by_commute: dict[int, list[tuple[int, date, int]]] = {}
    for r in rides:
        seats_left = r.seats_total - accepted_map.get(r.id, 0)
        if seats_left <= 0:
            continue
        wd = r.ride_date.weekday()
        if (request.days_mask & (1 << wd)) == 0:
            continue
        if day_filter is not None and wd != day_filter:
            continue
        rides_by_commute.setdefault(r.commute_id, []).append((r.id, r.ride_date, seats_left))

    pickup: LatLng = (request.pickup_lat, request.pickup_lng)
    dropoff: LatLng = (request.dropoff_lat, request.dropoff_lng)
    req_time_s = float(_time_to_seconds(request.window_start_local))
    stage1_window_s = float((request.window_min + STAGE1_TIME_BUFFER_MIN) * 60)

    survivors: list[Stage1Candidate] = []
    for c in commutes:
        driver = drivers_by_id.get(c.user_id)
        if driver is None:
            continue
        if (c.days_mask & request.days_mask) == 0:
            continue
        if c.end_date is not None and c.end_date < req_start:
            continue
        avail = rides_by_commute.get(c.id)
        if not avail:
            continue

        route_pts: list[LatLng] = [(float(pt[0]), float(pt[1])) for pt in c.route_coords]
        if len(route_pts) < 2:
            continue

        p_proj = project_point_onto_route(pickup, route_pts)
        d_proj = project_point_onto_route(dropoff, route_pts)

        if p_proj.distance_m > corridor_m or d_proj.distance_m > corridor_m:
            continue
        # Direction check: pickup must precede dropoff along the route
        if p_proj.fraction >= d_proj.fraction:
            continue

        depart_s = float(_time_to_seconds(c.depart_local_time))
        est_pickup_s = (depart_s + p_proj.fraction * c.route_duration_s) % 86400.0
        time_diff_s = abs(_circular_time_diff_s(est_pickup_s, req_time_s))
        if time_diff_s > stage1_window_s:
            continue

        cheap_score = (
            (p_proj.distance_m + d_proj.distance_m) / max(1.0, corridor_m)
            + time_diff_s / max(60.0, stage1_window_s)
        )
        survivors.append(
            Stage1Candidate(
                commute=c,
                driver=driver,
                p_proj=p_proj,
                d_proj=d_proj,
                available_dates=avail,
                min_seats_left=min(a[2] for a in avail),
                est_pickup_s=est_pickup_s,
                cheap_score=cheap_score,
            )
        )

    survivors.sort(key=lambda s: (s.cheap_score, s.commute.id))
    return survivors[:limit]
