import asyncio
import logging

from apscheduler.schedulers.asyncio import AsyncIOScheduler

from app.core.config import settings
from app.core.db import async_session_factory
from app.services.notifications import dispatch_email_outbox, expire_past_pending_bookings
from app.services.ride_gen import extend_all_active_commutes

logger = logging.getLogger(__name__)


async def run_daily_ride_generation() -> None:
    """Daily 60-day ride extension + pending booking expiry."""
    async with async_session_factory() as db:
        created = await extend_all_active_commutes(db)
        expired = await expire_past_pending_bookings(db)
    logger.info("Daily job created %d rides, expired %d bookings", created, expired)


async def run_email_outbox() -> None:
    """Interval job dispatching queued emails."""
    async with async_session_factory() as db:
        sent = await dispatch_email_outbox(db)
    if sent:
        logger.info("Dispatched %d outbox emails", sent)


async def _serve() -> None:
    scheduler = AsyncIOScheduler(timezone=settings.tz)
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
    logger.info("Starting CommutePool async worker scheduler (%s)", settings.tz)
    scheduler.start()
    while True:
        await asyncio.sleep(3600)


def main() -> None:
    asyncio.run(_serve())


if __name__ == "__main__":
    main()
