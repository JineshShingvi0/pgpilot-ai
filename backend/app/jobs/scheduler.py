"""APScheduler lifecycle manager."""

from __future__ import annotations

import logging

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger

from app.core.config import get_settings
from app.jobs.tasks import (
    run_daily_rent_job,
    run_daily_risk_job,
    run_priority_queue_tick,
    run_weekly_report_job,
)

logger = logging.getLogger(__name__)

_scheduler: AsyncIOScheduler | None = None


def start_scheduler() -> None:
    """Configure and start APScheduler if enabled."""
    global _scheduler
    settings = get_settings()
    if not settings.SCHEDULER_ENABLED or _scheduler is not None:
        return

    tz = settings.SCHEDULER_TIMEZONE
    scheduler = AsyncIOScheduler(timezone=tz)
    scheduler.add_job(
        run_daily_rent_job,
        trigger=CronTrigger.from_crontab(settings.DAILY_RENT_JOB_CRON, timezone=tz),
        id="daily_rent_job",
        replace_existing=True,
        coalesce=True,
        max_instances=1,
    )
    scheduler.add_job(
        run_daily_risk_job,
        trigger=CronTrigger.from_crontab(settings.DAILY_RISK_JOB_CRON, timezone=tz),
        id="daily_risk_job",
        replace_existing=True,
        coalesce=True,
        max_instances=1,
    )
    scheduler.add_job(
        run_weekly_report_job,
        trigger=CronTrigger.from_crontab(settings.WEEKLY_REPORT_CRON, timezone=tz),
        id="weekly_report_job",
        replace_existing=True,
        coalesce=True,
        max_instances=1,
    )
    scheduler.add_job(
        run_priority_queue_tick,
        trigger="interval",
        seconds=15,
        id="priority_queue_worker",
        replace_existing=True,
        coalesce=True,
        max_instances=1,
    )
    scheduler.start()
    _scheduler = scheduler
    logger.info("APScheduler started (timezone=%s)", tz)


def stop_scheduler() -> None:
    """Shut down APScheduler cleanly."""
    global _scheduler
    if _scheduler is not None:
        _scheduler.shutdown(wait=False)
        _scheduler = None
        logger.info("APScheduler stopped")
