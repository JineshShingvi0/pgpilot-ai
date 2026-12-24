"""Automated Weekly Portfolio Report generator and reader."""

from __future__ import annotations

from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.billing import Payment
from app.models.complaint import Complaint
from app.models.intelligence import RiskAlert, WeeklyReport
from app.models.property import Property
from app.models.tenancy import Tenancy
from app.schemas.intelligence import WeeklyReportDetailOut, WeeklyReportSummaryOut
from app.services.analytics_service import AnalyticsService


def _default_week_start(target: date | None = None) -> date:
    ref = target or (date.today() - timedelta(days=7))
    return ref - timedelta(days=ref.weekday())


class ReportService:
    """Builds and stores weekly occupancy, collection, complaint, and risk summaries."""

    @staticmethod
    async def generate_weekly_report(
        db: AsyncSession, owner_id: UUID, week_start: date | None = None
    ) -> WeeklyReportDetailOut:
        w_start = _default_week_start(week_start)
        w_end = w_start + timedelta(days=6)
        w_start_dt = datetime.combine(w_start, time.min, tzinfo=UTC)
        w_end_dt = datetime.combine(w_end, time.max, tzinfo=UTC)

        analytics = await AnalyticsService.get_portfolio_analytics(
            db, owner_id, billing_month=w_end.replace(day=1)
        )
        kpis = analytics.kpis

        move_ins = int(
            (
                await db.execute(
                    select(func.count(Tenancy.id))
                    .join(Property, Tenancy.property_id == Property.id)
                    .where(
                        Property.owner_id == owner_id,
                        Tenancy.move_in_date >= w_start,
                        Tenancy.move_in_date <= w_end,
                    )
                )
            ).scalar_one()
        )
        move_outs = int(
            (
                await db.execute(
                    select(func.count(Tenancy.id))
                    .join(Property, Tenancy.property_id == Property.id)
                    .where(
                        Property.owner_id == owner_id,
                        Tenancy.actual_move_out_date.is_not(None),
                        Tenancy.actual_move_out_date >= w_start,
                        Tenancy.actual_move_out_date <= w_end,
                    )
                )
            ).scalar_one()
        )
        upcoming_notice_30d = int(
            (
                await db.execute(
                    select(func.count(Tenancy.id))
                    .join(Property, Tenancy.property_id == Property.id)
                    .where(
                        Property.owner_id == owner_id,
                        Tenancy.status == "notice_period",
                        Tenancy.expected_move_out_date.is_not(None),
                        Tenancy.expected_move_out_date <= date.today() + timedelta(days=30),
                    )
                )
            ).scalar_one()
        )

        collected_this_week = Decimal(
            (
                await db.execute(
                    select(func.coalesce(func.sum(Payment.amount), 0))
                    .join(Property, Payment.property_id == Property.id)
                    .where(
                        Property.owner_id == owner_id,
                        Payment.status == "captured",
                        Payment.paid_at >= w_start_dt,
                        Payment.paid_at <= w_end_dt,
                    )
                )
            ).scalar_one()
        )

        opened_week = int(
            (
                await db.execute(
                    select(func.count(Complaint.id))
                    .join(Property, Complaint.property_id == Property.id)
                    .where(
                        Property.owner_id == owner_id,
                        Complaint.created_at >= w_start_dt,
                        Complaint.created_at <= w_end_dt,
                    )
                )
            ).scalar_one()
        )
        resolved_week = int(
            (
                await db.execute(
                    select(func.count(Complaint.id))
                    .join(Property, Complaint.property_id == Property.id)
                    .where(
                        Property.owner_id == owner_id,
                        Complaint.resolved_at.is_not(None),
                        Complaint.resolved_at >= w_start_dt,
                        Complaint.resolved_at <= w_end_dt,
                    )
                )
            ).scalar_one()
        )
        top_cat_rows = (
            await db.execute(
                select(Complaint.category, func.count(Complaint.id))
                .join(Property, Complaint.property_id == Property.id)
                .where(
                    Property.owner_id == owner_id,
                    Complaint.created_at >= w_start_dt,
                    Complaint.created_at <= w_end_dt,
                )
                .group_by(Complaint.category)
                .order_by(func.count(Complaint.id).desc())
                .limit(5)
            )
        ).all()

        top_risks = list(
            (
                await db.execute(
                    select(RiskAlert)
                    .where(
                        RiskAlert.owner_id == owner_id,
                        RiskAlert.status.in_(("active", "acknowledged")),
                    )
                    .order_by(RiskAlert.score.desc())
                    .limit(5)
                )
            )
            .scalars()
            .all()
        )
        high_risk_count = int(
            (
                await db.execute(
                    select(func.count(RiskAlert.id)).where(
                        RiskAlert.owner_id == owner_id,
                        RiskAlert.status.in_(("active", "acknowledged")),
                        RiskAlert.urgency.in_(("high", "critical")),
                    )
                )
            ).scalar_one()
        )

        summary_json = {
            "occupancy": {
                "total_beds": kpis.total_beds,
                "occupied_beds": kpis.occupied_beds,
                "vacant_beds": kpis.vacant_beds,
                "occupancy_rate": kpis.occupancy_rate,
                "move_ins": move_ins,
                "move_outs": move_outs,
                "upcoming_notice_outs_30d": upcoming_notice_30d,
            },
            "collections": {
                "total_billed_this_month": float(kpis.expected_monthly_revenue),
                "collected_this_week": float(collected_this_week),
                "collected_month_to_date": float(kpis.collected_revenue),
                "collection_rate": kpis.collection_rate,
                "overdue_total": float(kpis.overdue_amount),
            },
            "complaints": {
                "opened_this_week": opened_week,
                "resolved_this_week": resolved_week,
                "currently_open": kpis.open_complaints,
                "top_categories": [
                    {"category": cat, "count": int(cnt)} for cat, cnt in top_cat_rows
                ],
            },
            "top_risks": [
                {
                    "risk_type": r.risk_type,
                    "urgency": r.urgency,
                    "reason": r.reason,
                    "recommended_action": r.recommended_action,
                }
                for r in top_risks
            ],
            "active_high_risks_count": high_risk_count,
        }

        exec_summary = (
            f"Portfolio occupancy stands at {kpis.occupancy_rate:.2f}% with {move_ins} move-in(s) "
            f"and {move_outs} move-out(s) during {w_start} to {w_end}. "
            f"Collected ₹{collected_this_week:.2f} this week ({kpis.collection_rate:.2f}% MTD collection rate); "
            f"{kpis.open_complaints} open complaint(s) and {high_risk_count} high/critical risk alert(s) require action."
        )

        existing = (
            await db.execute(
                select(WeeklyReport).where(
                    WeeklyReport.owner_id == owner_id,
                    WeeklyReport.week_start == w_start,
                )
            )
        ).scalar_one_or_none()
        now = datetime.now(UTC)

        if existing is not None:
            existing.week_end = w_end
            existing.summary_json = summary_json
            existing.executive_summary = exec_summary
            existing.generated_at = now
            report = existing
        else:
            report = WeeklyReport(
                owner_id=owner_id,
                week_start=w_start,
                week_end=w_end,
                summary_json=summary_json,
                executive_summary=exec_summary,
                generated_at=now,
            )
            db.add(report)

        await db.commit()
        await db.refresh(report)

        return WeeklyReportDetailOut(
            id=report.id,
            week_start=report.week_start,
            week_end=report.week_end,
            summary=report.summary_json,
            executive_summary=report.executive_summary,
            generated_at=report.generated_at,
        )

    @staticmethod
    async def list_reports(
        db: AsyncSession, owner_id: UUID, *, limit: int = 20, offset: int = 0
    ) -> tuple[list[WeeklyReportSummaryOut], int]:
        total = int(
            (
                await db.execute(
                    select(func.count(WeeklyReport.id)).where(WeeklyReport.owner_id == owner_id)
                )
            ).scalar_one()
        )
        reports = list(
            (
                await db.execute(
                    select(WeeklyReport)
                    .where(WeeklyReport.owner_id == owner_id)
                    .order_by(WeeklyReport.week_start.desc())
                    .limit(limit)
                    .offset(offset)
                )
            )
            .scalars()
            .all()
        )
        items = []
        for r in reports:
            occ = r.summary_json.get("occupancy", {})
            col = r.summary_json.get("collections", {})
            cmp_data = r.summary_json.get("complaints", {})
            items.append(
                WeeklyReportSummaryOut(
                    id=r.id,
                    week_start=r.week_start,
                    week_end=r.week_end,
                    occupancy_rate=float(occ.get("occupancy_rate", 0.0)),
                    collection_rate=float(col.get("collection_rate", 0.0)),
                    collected_amount=Decimal(str(col.get("collected_this_week", "0.00"))),
                    open_complaints_count=int(cmp_data.get("currently_open", 0)),
                    active_high_risks_count=int(
                        r.summary_json.get("active_high_risks_count", 0)
                    ),
                    generated_at=r.generated_at,
                )
            )
        return items, total

    @staticmethod
    async def get_report(
        db: AsyncSession, owner_id: UUID, report_id: UUID
    ) -> WeeklyReportDetailOut:
        report = (
            await db.execute(
                select(WeeklyReport).where(
                    WeeklyReport.id == report_id, WeeklyReport.owner_id == owner_id
                )
            )
        ).scalar_one_or_none()
        if report is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found")
        return WeeklyReportDetailOut(
            id=report.id,
            week_start=report.week_start,
            week_end=report.week_end,
            summary=report.summary_json,
            executive_summary=report.executive_summary,
            generated_at=report.generated_at,
        )
