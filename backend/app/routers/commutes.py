from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.models.auth import User
from app.models.commute import DriverCommute
from app.routing import RoutingProvider
from app.schemas.booking import CancelDatesIn
from app.schemas.commute import CommuteCreateIn, CommuteOut, CommutePatchIn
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


@router.post("", response_model=CommuteOut, status_code=status.HTTP_201_CREATED)
async def post_commute(
    body: CommuteCreateIn,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    routing: Annotated[RoutingProvider, Depends(get_routing_provider)],
) -> DriverCommute:
    return await create_commute(db, user, body, routing)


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
