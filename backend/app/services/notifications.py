import logging
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.booking import Booking
from app.models.commute import Ride
from app.models.safety import EmailOutbox, Notification
from app.services.ride_gen import today_local

logger = logging.getLogger(__name__)


async def emit_notification(
    db: AsyncSession,
    user_id: int,
    notif_type: str,
    payload: dict,
    dedupe_key: str,
    email_template: str | None = None,
) -> bool:
    """Create an in-app notification and queued email once per dedupe_key."""
    with db.no_autoflush:
        exists = await db.scalar(
            select(Notification.id).where(Notification.dedupe_key == dedupe_key)
        )
    if exists is not None:
        return False

    db.add(
        Notification(
            user_id=user_id,
            type=notif_type,
            payload=payload,
            dedupe_key=dedupe_key,
        )
    )
    if email_template is not None:
        db.add(
            EmailOutbox(
                to_user_id=user_id,
                template=email_template,
                payload=payload,
                status="pending",
            )
        )
    return True


async def expire_past_pending_bookings(db: AsyncSession, today: date | None = None) -> int:
    """Mark pending bookings as expired once their ride date has passed."""
    ref_today = today or today_local()
    past_ride_ids = (
        await db.scalars(select(Ride.id).where(Ride.ride_date < ref_today))
    ).all()
    if not past_ride_ids:
        return 0
    res = await db.execute(
        update(Booking)
        .where(Booking.ride_id.in_(past_ride_ids), Booking.status == "pending")
        .values(status="expired", decided_at=datetime.now(UTC))
    )
    await db.commit()
    return int(res.rowcount or 0)


async def dispatch_email_outbox(db: AsyncSession, batch_size: int = 50) -> int:
    """Dispatch pending email_outbox rows with exponential backoff on failures."""
    now = datetime.now(UTC)
    rows = (
        await db.scalars(
            select(EmailOutbox)
            .where(EmailOutbox.status == "pending", EmailOutbox.next_try_at <= now)
            .order_by(EmailOutbox.id.asc())
            .limit(batch_size)
        )
    ).all()
    sent_count = 0
    for row in rows:
        try:
            logger.info("Outbox email %s template=%s user=%s", row.id, row.template, row.to_user_id)
            row.status = "sent"
            sent_count += 1
        except Exception:
            row.attempts += 1
            if row.attempts >= 5:
                row.status = "failed"
            else:
                row.next_try_at = now + timedelta(minutes=2**row.attempts)
    await db.commit()
    return sent_count
