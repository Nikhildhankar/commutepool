from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.models.auth import User
from app.models.commute import RiderRequest
from app.schemas.commute import RequestCreateIn, RequestOut, RequestPatchIn
from app.services.auth import get_current_verified_user
from app.services.commutes import (
    create_request,
    delete_request,
    get_owned_request,
    update_request,
)

router = APIRouter(prefix="/requests", tags=["requests"])


@router.post("", response_model=RequestOut, status_code=status.HTTP_201_CREATED)
async def post_request(
    body: RequestCreateIn,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> RiderRequest:
    return await create_request(db, user, body)


@router.get("", response_model=list[RequestOut])
async def list_requests(
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[RiderRequest]:
    rows = await db.scalars(
        select(RiderRequest)
        .where(
            RiderRequest.user_id == user.id,
            RiderRequest.community_id == user.community_id,
            RiderRequest.active.is_(True),
        )
        .order_by(RiderRequest.id.desc())
    )
    return list(rows.all())


@router.get("/{request_id}", response_model=RequestOut)
async def get_request(
    request_id: int,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> RiderRequest:
    return await get_owned_request(db, request_id, user)


@router.patch("/{request_id}", response_model=RequestOut)
async def patch_request(
    request_id: int,
    body: RequestPatchIn,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> RiderRequest:
    return await update_request(db, user, request_id, body)


@router.delete("/{request_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_request(
    request_id: int,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> None:
    await delete_request(db, user, request_id)
