from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.commute import DriverCommute, Ride


def today_local() -> date:
    """Current date in the community timezone."""
    return datetime.now(ZoneInfo(settings.tz)).date()


async def generate_rides_for_commute(
    db: AsyncSession,
    commute: DriverCommute,
    today: date | None = None,
    horizon_days: int = 60,
) -> int:
    """Materialize scheduled Ride rows for the next horizon_days matching days_mask."""
    if not commute.active:
        return 0

    ref_today = today or today_local()
    window_start = max(commute.start_date, ref_today)
    horizon_end = ref_today + timedelta(days=horizon_days)
    window_end = min(commute.end_date, horizon_end) if commute.end_date else horizon_end
    if window_end < window_start:
        return 0

    existing_dates = set(
        (
            await db.scalars(
                select(Ride.ride_date).where(
                    Ride.commute_id == commute.id,
                    Ride.ride_date >= window_start,
                    Ride.ride_date <= window_end,
                )
            )
        ).all()
    )

    created = 0
    cursor = window_start
    while cursor <= window_end:
        if (commute.days_mask & (1 << cursor.weekday())) != 0 and cursor not in existing_dates:
            db.add(
                Ride(
                    commute_id=commute.id,
                    ride_date=cursor,
                    seats_total=commute.seats,
                    status="scheduled",
                )
            )
            created += 1
        cursor += timedelta(days=1)

    if created:
        await db.flush()
    return created


async def extend_all_active_commutes(db: AsyncSession, today: date | None = None) -> int:
    """Extend 60-day ride window for every active driver commute."""
    commutes = (await db.scalars(select(DriverCommute).where(DriverCommute.active.is_(True)))).all()
    total_created = 0
    for commute in commutes:
        total_created += await generate_rides_for_commute(db, commute, today=today)
    await db.commit()
    return total_created
