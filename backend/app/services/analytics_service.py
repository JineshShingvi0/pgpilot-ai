"""Portfolio Analytics service with Redis caching."""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.redis_client import cache_get_or_set_singleflight
from app.models.billing import RentLedger
from app.models.complaint import Complaint
from app.models.property import Bed, Property, Room
from app.models.tenancy import Tenancy
from app.schemas.intelligence import (
    PortfolioAnalyticsResponse,
    PortfolioKPIs,
    PropertyAnalyticsDetailResponse,
    PropertyAnalyticsSummary,
    RevenueTrendPoint,
    RevenueTrendResponse,
)


def _add_months(dt: date, delta: int) -> date:
    month = dt.month - 1 + delta
    year = dt.year + month // 12
    month = month % 12 + 1
    return date(year, month, 1)


def _pct(part: float, whole: float) -> float:
    return round((part / whole) * 100.0, 2) if whole > 0 else 0.0


class AnalyticsService:
    """Computes cross-property occupancy, revenue, collection rate, and trends."""

    @staticmethod
    async def get_portfolio_analytics(
        db: AsyncSession, owner_id: UUID, billing_month: date | None = None
    ) -> PortfolioAnalyticsResponse:
        month_start = (billing_month or date.today()).replace(day=1)
        cache_key = f"analytics:{owner_id}:portfolio:{month_start.isoformat()}"

        async def _compute() -> dict[str, Any]:
            res = await AnalyticsService._compute_portfolio_analytics(db, owner_id, month_start)
            return res.model_dump(mode="json")

        payload = await cache_get_or_set_singleflight(cache_key, _compute)
        return PortfolioAnalyticsResponse.model_validate(payload)

    @staticmethod
    async def _compute_portfolio_analytics(
        db: AsyncSession, owner_id: UUID, month_start: date
    ) -> PortfolioAnalyticsResponse:

        props = list(
            (
                await db.execute(
                    select(Property)
                    .where(Property.owner_id == owner_id, Property.is_active.is_(True))
                    .order_by(Property.name.asc())
                )
            )
            .scalars()
            .all()
        )
        prop_ids = [p.id for p in props]

        bed_rows = (
            await db.execute(
                select(Room.property_id, Bed.status, func.count(Bed.id))
                .join(Room, Bed.room_id == Room.id)
                .where(Room.property_id.in_(prop_ids))
                .group_by(Room.property_id, Bed.status)
            )
            if prop_ids
            else []
        )
        notice_rows = (
            await db.execute(
                select(Tenancy.property_id, func.count(Tenancy.id))
                .where(Tenancy.property_id.in_(prop_ids), Tenancy.status == "notice_period")
                .group_by(Tenancy.property_id)
            )
            if prop_ids
            else []
        )
        ledger_rows = (
            await db.execute(
                select(
                    RentLedger.property_id,
                    func.coalesce(func.sum(RentLedger.amount_due), 0),
                    func.coalesce(func.sum(RentLedger.amount_paid), 0),
                )
                .where(
                    RentLedger.property_id.in_(prop_ids),
                    RentLedger.charge_type == "rent",
                    RentLedger.billing_month == month_start,
                    RentLedger.status != "waived",
                )
                .group_by(RentLedger.property_id)
            )
            if prop_ids
            else []
        )
        overdue_total = Decimal(
            (
                await db.execute(
                    select(func.coalesce(func.sum(RentLedger.amount_due - RentLedger.amount_paid), 0))
                    .where(
                        RentLedger.property_id.in_(prop_ids),
                        RentLedger.status == "overdue",
                    )
                )
            ).scalar_one()
            if prop_ids
            else 0
        )
        complaint_rows = (
            await db.execute(
                select(Complaint.property_id, func.count(Complaint.id))
                .where(Complaint.property_id.in_(prop_ids), Complaint.status != "resolved")
                .group_by(Complaint.property_id)
            )
            if prop_ids
            else []
        )

        bed_map: dict[UUID, dict[str, int]] = {
            pid: {"total": 0, "occupied": 0, "vacant": 0, "maintenance": 0} for pid in prop_ids
        }
        for pid, st, cnt in bed_rows:
            c = int(cnt)
            bed_map[pid]["total"] += c
            if st in bed_map[pid]:
                bed_map[pid][st] += c

        notice_map = {pid: int(cnt) for pid, cnt in notice_rows}
        ledger_map = {
            pid: (Decimal(due), Decimal(paid)) for pid, due, paid in ledger_rows
        }
        complaint_map = {pid: int(cnt) for pid, cnt in complaint_rows}

        prop_summaries: list[PropertyAnalyticsSummary] = []
        tot_beds = tot_occ = tot_vac = tot_maint = tot_notice = tot_cmp = 0
        tot_expected = Decimal("0.00")
        tot_collected = Decimal("0.00")

        for p in props:
            bm = bed_map[p.id]
            exp_rev, col_rev = ledger_map.get(p.id, (Decimal("0.00"), Decimal("0.00")))
            cmp_cnt = complaint_map.get(p.id, 0)
            tot_beds += bm["total"]
            tot_occ += bm["occupied"]
            tot_vac += bm["vacant"]
            tot_maint += bm["maintenance"]
            tot_notice += notice_map.get(p.id, 0)
            tot_cmp += cmp_cnt
            tot_expected += exp_rev
            tot_collected += col_rev

            prop_summaries.append(
                PropertyAnalyticsSummary(
                    property_id=p.id,
                    name=p.name,
                    area=p.area,
                    total_beds=bm["total"],
                    occupied_beds=bm["occupied"],
                    vacant_beds=bm["vacant"],
                    occupancy_rate=_pct(bm["occupied"], bm["total"]),
                    expected_revenue=exp_rev,
                    collected_revenue=col_rev,
                    collection_rate=_pct(float(col_rev), float(exp_rev)),
                    open_complaints=cmp_cnt,
                )
            )

        return PortfolioAnalyticsResponse(
            billing_month=month_start,
            kpis=PortfolioKPIs(
                total_properties=len(props),
                total_beds=tot_beds,
                occupied_beds=tot_occ,
                vacant_beds=tot_vac,
                maintenance_beds=tot_maint,
                notice_period_beds=tot_notice,
                occupancy_rate=_pct(tot_occ, tot_beds),
                expected_monthly_revenue=tot_expected,
                collected_revenue=tot_collected,
                overdue_amount=overdue_total,
                collection_rate=_pct(float(tot_collected), float(tot_expected)),
                open_complaints=tot_cmp,
            ),
            properties=prop_summaries,
        )

    @staticmethod
    async def get_property_analytics(
        db: AsyncSession, owner_id: UUID, property_id: UUID, billing_month: date | None = None
    ) -> PropertyAnalyticsDetailResponse:
        month_start = (billing_month or date.today()).replace(day=1)
        portfolio = await AnalyticsService.get_portfolio_analytics(db, owner_id, month_start)
        prop_summary = next(
            (p for p in portfolio.properties if p.property_id == property_id), None
        )
        if prop_summary is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Property not found")

        overdue_row = (
            await db.execute(
                select(
                    func.count(func.distinct(RentLedger.tenancy_id)),
                    func.coalesce(func.sum(RentLedger.amount_due - RentLedger.amount_paid), 0),
                ).where(
                    RentLedger.property_id == property_id,
                    RentLedger.status == "overdue",
                )
            )
        ).one()

        room_type_rows = (
            await db.execute(
                select(Room.room_type, Bed.status, func.count(Bed.id))
                .join(Bed, Bed.room_id == Room.id)
                .where(Room.property_id == property_id)
                .group_by(Room.room_type, Bed.status)
            )
        ).all()
        rt_map: dict[str, dict[str, Any]] = {}
        for rtype, bstatus, cnt in room_type_rows:
            bucket = rt_map.setdefault(
                rtype, {"room_type": rtype, "total_beds": 0, "occupied_beds": 0, "vacant_beds": 0}
            )
            bucket["total_beds"] += int(cnt)
            if bstatus == "occupied":
                bucket["occupied_beds"] += int(cnt)
            elif bstatus == "vacant":
                bucket["vacant_beds"] += int(cnt)

        cat_rows = (
            await db.execute(
                select(Complaint.category, func.count(Complaint.id))
                .where(Complaint.property_id == property_id)
                .group_by(Complaint.category)
                .order_by(func.count(Complaint.id).desc())
            )
        ).all()

        return PropertyAnalyticsDetailResponse(
            property=prop_summary,
            billing_month=month_start,
            overdue_tenancies_count=int(overdue_row[0]),
            overdue_amount=Decimal(overdue_row[1]),
            room_type_breakdown=list(rt_map.values()),
            complaint_category_breakdown=[
                {"category": cat, "count": int(cnt)} for cat, cnt in cat_rows
            ],
        )

    @staticmethod
    async def get_revenue_trend(
        db: AsyncSession, owner_id: UUID, months: int = 6
    ) -> RevenueTrendResponse:
        current_month = date.today().replace(day=1)
        start_month = _add_months(current_month, -(months - 1))

        rows = (
            await db.execute(
                select(
                    RentLedger.billing_month,
                    func.coalesce(func.sum(RentLedger.amount_due), 0),
                    func.coalesce(func.sum(RentLedger.amount_paid), 0),
                )
                .join(Property, RentLedger.property_id == Property.id)
                .where(
                    Property.owner_id == owner_id,
                    RentLedger.charge_type == "rent",
                    RentLedger.billing_month >= start_month,
                    RentLedger.billing_month <= current_month,
                    RentLedger.status != "waived",
                )
                .group_by(RentLedger.billing_month)
            )
        ).all()
        month_map = {m: (Decimal(due), Decimal(paid)) for m, due, paid in rows if m is not None}

        points: list[RevenueTrendPoint] = []
        for idx in range(months):
            m = _add_months(start_month, idx)
            exp, col = month_map.get(m, (Decimal("0.00"), Decimal("0.00")))
            points.append(
                RevenueTrendPoint(
                    billing_month=m,
                    expected_revenue=exp,
                    collected_revenue=col,
                    collection_rate=_pct(float(col), float(exp)),
                )
            )
        return RevenueTrendResponse(months=points)
