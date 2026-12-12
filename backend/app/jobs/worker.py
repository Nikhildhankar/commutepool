import asyncio
import logging

from apscheduler.schedulers.blocking import BlockingScheduler

from app.core.config import settings
from app.core.db import async_session_factory
from app.services.notifications import dispatch_email_outbox, expire_past_pending_bookings
from app.services.ride_gen import extend_all_active_commutes

logger = logging.getLogger(__name__)


def run_daily_ride_generation() -> None:
    """Daily 60-day ride extension + pending booking expiry."""
    async def _run() -> tuple[int, int]:
        async with async_session_factory() as db:
            created = await extend_all_active_commutes(db)
            expired = await expire_past_pending_bookings(db)
            return created, expired

    created, expired = asyncio.run(_run())
    logger.info("Daily job created %d rides, expired %d bookings", created, expired)


def run_email_outbox() -> None:
    """Interval job dispatching queued emails."""
    async def _run() -> int:
        async with async_session_factory() as db:
            return await dispatch_email_outbox(db)

    sent = asyncio.run(_run())
    if sent:
        logger.info("Dispatched %d outbox emails", sent)


def main() -> None:
    scheduler = BlockingScheduler(timezone=settings.tz)
    scheduler.add_job(
        run_daily_ride_generation,
        trigger="cron",
        hour=0,
        minute=15,
        coalesce=True,
        max_instances=1,
    )
    scheduler.add_job(
        run_email_outbox,
        trigger="interval",
        seconds=30,
        coalesce=True,
        max_instances=1,
    )
    logger.info("Starting CommutePool worker scheduler (%s)", settings.tz)
    scheduler.start()


if __name__ == "__main__":
    main()
