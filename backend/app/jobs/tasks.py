"""Scheduled background tasks with distributed leader locks and job priorities."""

from __future__ import annotations

import logging
from datetime import date

from sqlalchemy import select

from app.core.database import get_rw_session_factory
from app.core.redis_client import distributed_lock
from app.jobs.priority_queue import (
    JobPriority,
    drain_priority_jobs,
    enqueue_priority_job,
    register_job_handler,
)
from app.models.user import User
from app.services.billing_service import BillingService
from app.services.report_service import ReportService
from app.services.risk_service import RiskService

logger = logging.getLogger(__name__)


async def _exec_daily_rent(_payload: dict[str, object]) -> None:
    factory = get_rw_session_factory()
    async with factory() as db:
        gen_res = await BillingService.generate_monthly_rent(
            db, billing_month=date.today().replace(day=1)
        )
        overdue_cnt = await BillingService.mark_overdue_ledgers(db)
        logger.info(
            "Daily rent job completed (P1_HIGH): created=%s skipped=%s marked_overdue=%s",
            gen_res.created_count,
            gen_res.skipped_existing_count,
            overdue_cnt,
        )


async def _exec_daily_risk(_payload: dict[str, object]) -> None:
    factory = get_rw_session_factory()
    async with factory() as db:
        owner_ids = list(
            (
                await db.execute(
                    select(User.id).where(User.role == "owner", User.is_active.is_(True))
                )
            )
            .scalars()
            .all()
        )
    for owner_id in owner_ids:
        async with factory() as db:
            try:
                await RiskService.evaluate_owner_risks(db, owner_id)
            except Exception as exc:
                logger.error("Daily risk job failed for owner=%s: %s", owner_id, type(exc).__name__)


async def _exec_weekly_report(_payload: dict[str, object]) -> None:
    factory = get_rw_session_factory()
    async with factory() as db:
        owner_ids = list(
            (
                await db.execute(
                    select(User.id).where(User.role == "owner", User.is_active.is_(True))
                )
            )
            .scalars()
            .all()
        )
    for owner_id in owner_ids:
        async with factory() as db:
            try:
                await ReportService.generate_weekly_report(db, owner_id)
            except Exception as exc:
                logger.error(
                    "Weekly report job failed for owner=%s: %s", owner_id, type(exc).__name__
                )


register_job_handler("daily_rent", _exec_daily_rent)
register_job_handler("daily_risk", _exec_daily_risk)
register_job_handler("weekly_report", _exec_weekly_report)


async def run_daily_rent_job() -> None:
    """Enqueue and process high-priority daily rent ledger generation under a cluster lock."""
    async with distributed_lock("scheduler:daily_rent", ttl_ms=120_000) as acquired:
        if not acquired:
            return
        await enqueue_priority_job("daily_rent", priority=JobPriority.P1_HIGH)
        await drain_priority_jobs(max_jobs=10)


async def run_daily_risk_job() -> None:
    """Enqueue and process low-priority daily risk evaluation under a cluster lock."""
    async with distributed_lock("scheduler:daily_risk", ttl_ms=120_000) as acquired:
        if not acquired:
            return
        await enqueue_priority_job("daily_risk", priority=JobPriority.P2_LOW)
        await drain_priority_jobs(max_jobs=10)


async def run_weekly_report_job() -> None:
    """Enqueue and process low-priority weekly summary reports under a cluster lock."""
    async with distributed_lock("scheduler:weekly_report", ttl_ms=120_000) as acquired:
        if not acquired:
            return
        await enqueue_priority_job("weekly_report", priority=JobPriority.P2_LOW)
        await drain_priority_jobs(max_jobs=10)


async def run_priority_queue_tick() -> None:
    """Drain queued priority jobs cleanly on interval (P0 -> P1 -> P2)."""
    async with distributed_lock("scheduler:pq_worker", ttl_ms=14_000) as acquired:
        if not acquired:
            return
        await drain_priority_jobs(max_jobs=20)
