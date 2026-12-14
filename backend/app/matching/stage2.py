import asyncio
from typing import Literal

from app.geo import LatLng, blur_point, trim_route
from app.matching.stage1 import Stage1Candidate, _circular_time_diff_s, _time_to_seconds
from app.models.commute import RiderRequest
from app.routing import RouteResult, RoutingProvider, UnroutableError
from app.schemas.auth import UserPublicOut
from app.schemas.match import (
    LatLngOut,
    MatchDateOut,
    MatchItemOut,
    MatchOptionDetailOut,
)
from app.scoring import (
    MeetingOptionInput,
    compute_score,
    pick_best_meeting_option,
)
from app.scoring.cost_share import (
    compute_rider_share_from_rate_paise,
    suggested_and_max_rate_paise,
)

SortMode = Literal["best", "earliest", "least_walk"]


async def _safe_route(
    routing: RoutingProvider,
    waypoints: list[LatLng],
) -> RouteResult | None:
    try:
        return await routing.route(waypoints)
    except UnroutableError:
        return None


async def _evaluate_one(
    cand: Stage1Candidate,
    request: RiderRequest,
    routing: RoutingProvider,
    cost_per_km_paise: int,
) -> tuple[MatchItemOut, float] | None:
    c = cand.commute
    origin: LatLng = (c.origin_lat, c.origin_lng)
    dest: LatLng = (c.dest_lat, c.dest_lng)
    pickup: LatLng = (request.pickup_lat, request.pickup_lng)
    dropoff: LatLng = (request.dropoff_lat, request.dropoff_lng)
    meet_pickup = cand.p_proj.snapped_point
    meet_dropoff = cand.d_proj.snapped_point

    # Exactly 2 routing calls per candidate: Door pickup + Meet on route
    door_res, route_res = await asyncio.gather(
        _safe_route(routing, [origin, pickup, dropoff, dest]),
        _safe_route(routing, [origin, meet_pickup, meet_dropoff, dest]),
    )

    req_time_s = float(_time_to_seconds(request.window_start_local))
    depart_s = float(_time_to_seconds(c.depart_local_time))
    max_detour_s = float(c.max_detour_min * 60)
    max_walk_m = float(request.max_walk_m)
    time_window_s = float(request.window_min * 60)

    inputs: list[MeetingOptionInput] = []
    option_details: list[MatchOptionDetailOut] = []

    if door_res is not None:
        door_detour_s = max(0.0, door_res.duration_s - c.route_duration_s)
        door_pickup_s = (depart_s + cand.p_proj.fraction * door_res.duration_s) % 86400.0
        door_time_diff = _circular_time_diff_s(door_pickup_s, req_time_s)
        inputs.append(
            MeetingOptionInput(
                mode="door",
                detour_s=door_detour_s,
                walk_m=0.0,
                time_diff_s=door_time_diff,
            )
        )
        option_details.append(
            MatchOptionDetailOut(
                mode="door",
                detour_min=round(door_detour_s / 60.0),
                walk_m=0,
                time_diff_min=round(abs(door_time_diff) / 60.0),
                score=compute_score(
                    door_detour_s, max_detour_s, 0.0, max_walk_m, door_time_diff, time_window_s
                ),
            )
        )

    if route_res is not None:
        route_detour_s = max(0.0, route_res.duration_s - c.route_duration_s)
        walk_m = cand.p_proj.distance_m + cand.d_proj.distance_m
        route_pickup_s = (depart_s + cand.p_proj.fraction * route_res.duration_s) % 86400.0
        route_time_diff = _circular_time_diff_s(route_pickup_s, req_time_s)
        inputs.append(
            MeetingOptionInput(
                mode="route",
                detour_s=route_detour_s,
                walk_m=walk_m,
                time_diff_s=route_time_diff,
            )
        )
        option_details.append(
            MatchOptionDetailOut(
                mode="route",
                detour_min=round(route_detour_s / 60.0),
                walk_m=round(walk_m),
                time_diff_min=round(abs(route_time_diff) / 60.0),
                score=compute_score(
                    route_detour_s, max_detour_s, walk_m, max_walk_m, route_time_diff, time_window_s
                ),
            )
        )

    best = pick_best_meeting_option(
        inputs,
        max_detour_s=max_detour_s,
        max_walk_m=max_walk_m,
        time_window_s=time_window_s,
    )
    if best is None:
        return None

    shared_distance_m = max(0.0, (cand.d_proj.fraction - cand.p_proj.fraction) * c.route_distance_m)
    v_type = getattr(cand.driver.vehicle, "vehicle_type", "car") if cand.driver.vehicle else "car"
    v_cc = getattr(cand.driver.vehicle, "engine_cc", None) if cand.driver.vehicle else None
    suggested_rate, max_cap = suggested_and_max_rate_paise(v_type, v_cc)
    rate_paise_per_km = (
        min(c.custom_rate_paise_per_km, max_cap)
        if getattr(c, "custom_rate_paise_per_km", None) is not None
        else suggested_rate
    )
    rider_paise = compute_rider_share_from_rate_paise(shared_distance_m, rate_paise_per_km)

    # Apply privacy rules: ~300 m grid blur on driver points + 500 m route-end trimming
    origin_approx = blur_point(origin)
    dest_approx = blur_point(dest)
    mp_approx = blur_point(pickup if best.mode == "door" else meet_pickup)
    md_approx = blur_point(dropoff if best.mode == "door" else meet_dropoff)
    raw_route: list[LatLng] = [(float(pt[0]), float(pt[1])) for pt in c.route_coords]
    trimmed = trim_route(raw_route, trim_m=500.0)

    item = MatchItemOut(
        commute_id=c.id,
        driver=UserPublicOut.from_user(cand.driver),
        category=c.category or "general",
        depart_local_time=c.depart_local_time,
        days_mask=c.days_mask,
        seats_left_min=cand.min_seats_left,
        meeting_mode=best.mode,
        detour_min=round(best.detour_s / 60.0),
        walk_m=round(best.walk_m),
        time_diff_min=round(abs(best.time_diff_s) / 60.0),
        score=best.score,
        reason=best.reason,
        estimated_cost_share_paise=rider_paise,
        rate_paise_per_km=rate_paise_per_km,
        vehicle_options=list(getattr(c, "vehicle_options", None) or []),
        driver_origin_approx=LatLngOut(lat=origin_approx[0], lng=origin_approx[1]),
        driver_dest_approx=LatLngOut(lat=dest_approx[0], lng=dest_approx[1]),
        meeting_pickup_approx=LatLngOut(lat=mp_approx[0], lng=mp_approx[1]),
        meeting_dropoff_approx=LatLngOut(lat=md_approx[0], lng=md_approx[1]),
        trimmed_route=[LatLngOut(lat=pt[0], lng=pt[1]) for pt in trimmed],
        available_dates=[
            MatchDateOut(ride_id=rid, ride_date=rdate, seats_left=seats_left)
            for rid, rdate, seats_left in cand.available_dates
        ],
        options=option_details,
    )
    return item, cand.est_pickup_s


async def evaluate_stage2_matches(
    candidates: list[Stage1Candidate],
    request: RiderRequest,
    routing: RoutingProvider,
    cost_per_km_paise: int,
    sort_by: SortMode = "best",
) -> list[MatchItemOut]:
    """Evaluate Stage 1 candidates with RoutingProvider and return ranked matches."""
    if not candidates:
        return []

    evaluated = await asyncio.gather(
        *[_evaluate_one(cand, request, routing, cost_per_km_paise) for cand in candidates]
    )
    valid = [row for row in evaluated if row is not None]

    if sort_by == "earliest":
        valid.sort(key=lambda row: (row[1], -row[0].score, row[0].commute_id))
    elif sort_by == "least_walk":
        valid.sort(key=lambda row: (row[0].walk_m, -row[0].score, row[0].commute_id))
    else:
        valid.sort(key=lambda row: (-row[0].score, row[0].commute_id))

    return [row[0] for row in valid]
