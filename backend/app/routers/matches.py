from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.db import get_db
from app.matching import evaluate_stage2_matches, filter_stage1_candidates
from app.models.auth import User
from app.routing import RoutingProvider, RoutingUnavailableError
from app.schemas.match import MatchListOut
from app.services.auth import get_current_verified_user
from app.services.commutes import get_owned_request, get_routing_provider
from app.services.ride_gen import today_local

router = APIRouter(prefix="/requests", tags=["matches"])


@router.get("/{request_id}/matches", response_model=MatchListOut)
async def get_matches(
    request_id: int,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    routing: Annotated[RoutingProvider, Depends(get_routing_provider)],
    sort: Literal["best", "earliest", "least_walk"] = "best",
    day: int | None = Query(default=None, ge=0, le=6),
    category: Literal["all", "college", "office", "general"] | None = None,
) -> MatchListOut:
    req = await get_owned_request(db, request_id, user)
    candidates = await filter_stage1_candidates(
        db=db,
        request=req,
        today=today_local(),
        door_radius_m=settings.door_radius_m,
        day_filter=day,
        category_filter=category,
        limit=10,
    )
    try:
        matches = await evaluate_stage2_matches(
            candidates=candidates,
            request=req,
            routing=routing,
            cost_per_km_paise=settings.cost_per_km_paise,
            sort_by=sort,
        )
    except RoutingUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "routing_unavailable",
                "message": "Routing is temporarily unavailable. Try again shortly.",
            },
        ) from exc

    return MatchListOut(request_id=req.id, matches=matches)
