"""Scheduled background tasks for billing, early-warning risk, and weekly reports."""

from __future__ import annotations

import logging
from datetime import date

from sqlalchemy import select

from app.core.database import get_rw_session_factory
from app.models.user import User
from app.services.billing_service import BillingService
from app.services.report_service import ReportService
from app.services.risk_service import RiskService

logger = logging.getLogger(__name__)


async def run_daily_rent_job() -> None:
    """Ensure current-month rent ledgers exist on billing cycle and mark overdue dues."""
    factory = get_rw_session_factory()
    async with factory() as db:
        try:
            gen_res = await BillingService.generate_monthly_rent(
                db, billing_month=date.today().replace(day=1)
            )
            overdue_cnt = await BillingService.mark_overdue_ledgers(db)
            logger.info(
                "Daily rent job completed: created=%s skipped=%s marked_overdue=%s",
                gen_res.created_count,
                gen_res.skipped_existing_count,
                overdue_cnt,
            )
        except Exception as exc:
            logger.error("Daily rent job failed: %s", type(exc).__name__)


async def run_daily_risk_job() -> None:
    """Evaluate Early-Warning risks across all active PG owners."""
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


async def run_weekly_report_job() -> None:
    """Generate automated weekly portfolio summary reports for all active owners."""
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
