from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.models.auth import User
from app.models.commute import DriverCommute
from app.routing import RoutingProvider, RoutingUnavailableError, UnroutableError
from app.schemas.booking import CancelDatesIn
from app.schemas.commute import (
    CommuteCreateIn,
    CommuteOut,
    CommutePatchIn,
    RoutePreviewIn,
    RoutePreviewOut,
)
from app.services.auth import get_current_verified_user
from app.services.bookings import cancel_commute_dates
from app.services.commutes import (
    create_commute,
    delete_commute,
    get_owned_commute,
    get_routing_provider,
    update_commute,
)

router = APIRouter(prefix="/commutes", tags=["commutes"])


@router.post("/preview-route", response_model=RoutePreviewOut)
async def preview_route(
    body: RoutePreviewIn,
    _user: Annotated[User, Depends(get_current_verified_user)],
    routing: Annotated[RoutingProvider, Depends(get_routing_provider)],
) -> RoutePreviewOut:
    from fastapi import HTTPException

    try:
        res = await routing.route(
            [(body.origin_lat, body.origin_lng), (body.dest_lat, body.dest_lng)]
        )
    except UnroutableError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="We could not find a driving route between these points.",
        ) from exc
    except RoutingUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Routing is temporarily unavailable. Try again shortly.",
        ) from exc

    return RoutePreviewOut(
        distance_m=res.distance_m,
        duration_s=res.duration_s,
        geometry=[{"lat": lat, "lng": lng} for lat, lng in res.geometry],
    )


@router.post("", response_model=CommuteOut, status_code=status.HTTP_201_CREATED)
async def post_commute(
    body: CommuteCreateIn,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    routing: Annotated[RoutingProvider, Depends(get_routing_provider)],
) -> DriverCommute:
    outbound = await create_commute(db, user, body, routing)
    if body.return_depart_local_time is not None:
        return_body = body.model_copy(
            update={
                "origin_lat": body.dest_lat,
                "origin_lng": body.dest_lng,
                "dest_lat": body.origin_lat,
                "dest_lng": body.origin_lng,
                "origin_label": body.dest_label,
                "dest_label": body.origin_label,
                "depart_local_time": body.return_depart_local_time,
                "return_depart_local_time": None,
            }
        )
        await create_commute(db, user, return_body, routing)
    return outbound


@router.get("", response_model=list[CommuteOut])
async def list_commutes(
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[DriverCommute]:
    rows = await db.scalars(
        select(DriverCommute)
        .where(
            DriverCommute.user_id == user.id,
            DriverCommute.community_id == user.community_id,
            DriverCommute.active.is_(True),
        )
        .order_by(DriverCommute.id.desc())
    )
    return list(rows.all())


@router.get("/{commute_id}", response_model=CommuteOut)
async def get_commute(
    commute_id: int,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DriverCommute:
    return await get_owned_commute(db, commute_id, user)


@router.patch("/{commute_id}", response_model=CommuteOut)
async def patch_commute(
    commute_id: int,
    body: CommutePatchIn,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    routing: Annotated[RoutingProvider, Depends(get_routing_provider)],
) -> DriverCommute:
    return await update_commute(db, user, commute_id, body, routing)


@router.delete("/{commute_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_commute(
    commute_id: int,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> None:
    await delete_commute(db, user, commute_id)


@router.post("/{commute_id}/cancel-dates")
async def post_cancel_commute_dates(
    commute_id: int,
    body: CancelDatesIn,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    return await cancel_commute_dates(db, user, commute_id, body)


@router.get("/{commute_id}/demand")
async def get_commute_demand(
    commute_id: int,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    """Return anonymized (~300 m blurred) count & pickup points of waiting riders."""
    from app.core.config import settings
    from app.geo import blur_point, project_point_onto_route
    from app.models.commute import RiderRequest

    commute = await get_owned_commute(db, commute_id, user)
    route_pts = [(float(p[0]), float(p[1])) for p in (commute.route_coords or [])]
    if len(route_pts) < 2:
        return {"waiting_riders": 0, "approx_points": []}

    reqs = (
        await db.scalars(
            select(RiderRequest).where(
                RiderRequest.community_id == commute.community_id,
                RiderRequest.active.is_(True),
                RiderRequest.user_id != user.id,
            )
        )
    ).all()
    approx_points: list[dict[str, float]] = []
    for req in reqs:
        if (req.days_mask & commute.days_mask) == 0:
            continue
        max_dist = max(float(req.max_walk_m), float(settings.door_radius_m))
        p_proj = project_point_onto_route((req.pickup_lat, req.pickup_lng), route_pts)
        d_proj = project_point_onto_route((req.dropoff_lat, req.dropoff_lng), route_pts)
        if p_proj.distance_m <= max_dist and d_proj.distance_m <= max_dist:
            b_lat, b_lng = blur_point((req.pickup_lat, req.pickup_lng))
            approx_points.append({"lat": b_lat, "lng": b_lng})
    return {"waiting_riders": len(approx_points), "approx_points": approx_points}
