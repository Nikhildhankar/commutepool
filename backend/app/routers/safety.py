from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_db
from app.models.auth import User
from app.models.booking import AuditLog, Booking
from app.models.commute import DriverCommute, Ride
from app.models.safety import Block, Report
from app.schemas.auth import UserPublicOut
from app.schemas.safety import BlockCreateIn, BlockOut, ReportCreateIn, ReportOut
from app.services.auth import get_current_verified_user
from app.services.ride_gen import today_local

router = APIRouter(tags=["safety"])


@router.get("/blocks", response_model=list[BlockOut])
async def list_blocks(
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[BlockOut]:
    rows = (
        await db.execute(
            select(Block, User)
            .join(User, Block.blocked_id == User.id)
            .where(Block.blocker_id == user.id)
            .order_by(Block.created_at.desc())
        )
    ).all()
    return [
        BlockOut(
            blocked_id=b.blocked_id,
            display_name=UserPublicOut.from_user(u).display_name,
            created_at=b.created_at,
        )
        for b, u in rows
    ]


@router.post("/blocks", status_code=status.HTTP_201_CREATED)
async def create_block(
    body: BlockCreateIn,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> dict:
    if body.blocked_id == user.id:
        raise HTTPException(status_code=400, detail="Cannot block yourself")
    target = await db.scalar(
        select(User).where(
            User.id == body.blocked_id,
            User.community_id == user.community_id,
            User.deleted_at.is_(None),
        )
    )
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    existing = await db.scalar(
        select(Block).where(Block.blocker_id == user.id, Block.blocked_id == body.blocked_id)
    )
    if existing is None:
        db.add(Block(blocker_id=user.id, blocked_id=body.blocked_id))

    # Cancel future shared bookings between the two users in either direction
    now = datetime.now(UTC)
    today = today_local()
    shared = (
        await db.execute(
            select(Booking, DriverCommute)
            .join(Ride, Booking.ride_id == Ride.id)
            .join(DriverCommute, Ride.commute_id == DriverCommute.id)
            .where(
                Ride.ride_date >= today,
                Booking.status.in_(["pending", "accepted"]),
                or_(
                    and_(Booking.rider_id == user.id, DriverCommute.user_id == body.blocked_id),
                    and_(Booking.rider_id == body.blocked_id, DriverCommute.user_id == user.id),
                ),
            )
        )
    ).all()
    for booking, commute in shared:
        booking.status = (
            "cancelled_by_driver" if commute.user_id == user.id else "cancelled_by_rider"
        )
        booking.decided_at = now

    db.add(
        AuditLog(
            actor_id=user.id,
            action="user_blocked",
            entity="user",
            entity_id=str(body.blocked_id),
            payload={"cancelled_bookings": len(shared)},
        )
    )
    await db.commit()
    return {"blocked": True, "cancelled_bookings": len(shared)}


@router.delete("/blocks/{blocked_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_block(
    blocked_id: int,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> None:
    row = await db.scalar(
        select(Block).where(Block.blocker_id == user.id, Block.blocked_id == blocked_id)
    )
    if row is not None:
        await db.delete(row)
        await db.commit()


@router.post("/reports", response_model=ReportOut, status_code=status.HTTP_201_CREATED)
async def create_report(
    body: ReportCreateIn,
    user: Annotated[User, Depends(get_current_verified_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ReportOut:
    if body.reported_id == user.id:
        raise HTTPException(status_code=400, detail="Cannot report yourself")
    target = await db.scalar(
        select(User).where(
            User.id == body.reported_id,
            User.community_id == user.community_id,
        )
    )
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    if body.booking_id is not None:
        booking_ok = await db.scalar(
            select(Booking.id)
            .select_from(Booking)
            .join(Ride, Booking.ride_id == Ride.id)
            .join(DriverCommute, Ride.commute_id == DriverCommute.id)
            .where(
                Booking.id == body.booking_id,
                DriverCommute.community_id == user.community_id,
                or_(
                    and_(Booking.rider_id == user.id, DriverCommute.user_id == body.reported_id),
                    and_(Booking.rider_id == body.reported_id, DriverCommute.user_id == user.id),
                ),
            )
        )
        if booking_ok is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")

    report = Report(
        reporter_id=user.id,
        reported_id=body.reported_id,
        booking_id=body.booking_id,
        reason=body.reason.strip(),
        details=body.details.strip() if body.details else None,
    )
    db.add(report)
    db.add(
        AuditLog(
            actor_id=user.id,
            action="user_reported",
            entity="user",
            entity_id=str(body.reported_id),
            payload={"reason": body.reason},
        )
    )
    await db.commit()
    await db.refresh(report)
    return ReportOut.model_validate(report)
