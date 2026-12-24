"""Strictly parameterized read-only SQL queries scoped by owner_id for AI Copilot."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.billing import RentLedger
from app.models.complaint import Complaint
from app.models.intelligence import RiskAlert
from app.models.property import Bed, Property, Room
from app.models.tenancy import Tenancy
from app.models.user import User


async def get_upcoming_vacancies_by_area(
    db: AsyncSession, owner_id: UUID, days_ahead: int = 30
) -> list[dict[str, Any]]:
    """Return currently vacant beds and notice-period beds vacating within days_ahead."""
    bounded_days = max(1, min(int(days_ahead), 180))
    today = date.today()
    cutoff = today + timedelta(days=bounded_days)

    notice_rows = (
        await db.execute(
            select(
                Property.area,
                Property.name,
                Room.room_number,
                Bed.bed_label,
                Tenancy.expected_move_out_date,
                Tenancy.monthly_rent,
            )
            .join(Property, Tenancy.property_id == Property.id)
            .join(Room, Tenancy.room_id == Room.id)
            .join(Bed, Tenancy.bed_id == Bed.id)
            .where(
                Property.owner_id == owner_id,
                Property.is_active.is_(True),
                Tenancy.status == "notice_period",
                Tenancy.expected_move_out_date.is_not(None),
                Tenancy.expected_move_out_date <= cutoff,
            )
            .order_by(Tenancy.expected_move_out_date.asc())
            .limit(50)
        )
    ).all()

    vacant_rows = (
        await db.execute(
            select(
                Property.area,
                Property.name,
                Room.room_number,
                Bed.bed_label,
                func.coalesce(Bed.monthly_rent_override, Room.base_monthly_rent),
            )
            .join(Room, Bed.room_id == Room.id)
            .join(Property, Room.property_id == Property.id)
            .where(
                Property.owner_id == owner_id,
                Property.is_active.is_(True),
                Bed.status == "vacant",
            )
            .order_by(Property.area.asc(), Property.name.asc(), Room.room_number.asc())
            .limit(50)
        )
    ).all()

    results: list[dict[str, Any]] = [
        {
            "vacancy_type": "upcoming_notice_exit",
            "area": area,
            "property_name": prop_name,
            "room_number": room_num,
            "bed_label": bed_lbl,
            "expected_move_out_date": move_out_dt.isoformat() if move_out_dt else None,
            "monthly_rent": float(rent),
        }
        for area, prop_name, room_num, bed_lbl, move_out_dt, rent in notice_rows
    ]
    results.extend(
        {
            "vacancy_type": "currently_vacant",
            "area": area,
            "property_name": prop_name,
            "room_number": room_num,
            "bed_label": bed_lbl,
            "expected_move_out_date": None,
            "monthly_rent": float(rent),
        }
        for area, prop_name, room_num, bed_lbl, rent in vacant_rows
    )
    return results


async def get_top_complaint_rooms(
    db: AsyncSession, owner_id: UUID, days: int = 30, limit: int = 10
) -> list[dict[str, Any]]:
    """Return rooms with the highest complaint volume over the last N days."""
    bounded_days = max(1, min(int(days), 365))
    bounded_limit = max(1, min(int(limit), 25))
    since_dt = datetime.now(UTC) - timedelta(days=bounded_days)

    rows = (
        await db.execute(
            select(
                Property.name,
                Property.area,
                Room.room_number,
                func.count(Complaint.id).label("complaint_count"),
                func.count(Complaint.id)
                .filter(Complaint.status != "resolved")
                .label("open_count"),
            )
            .join(Room, Complaint.room_id == Room.id)
            .join(Property, Complaint.property_id == Property.id)
            .where(
                Property.owner_id == owner_id,
                Complaint.created_at >= since_dt,
            )
            .group_by(Property.name, Property.area, Room.room_number)
            .order_by(func.count(Complaint.id).desc())
            .limit(bounded_limit)
        )
    ).all()

    return [
        {
            "property_name": prop_name,
            "area": area,
            "room_number": room_num,
            "complaint_count": int(total_cnt),
            "open_complaints": int(open_cnt),
        }
        for prop_name, area, room_num, total_cnt, open_cnt in rows
    ]


async def get_overdue_rent_summary(
    db: AsyncSession, owner_id: UUID, limit: int = 25
) -> list[dict[str, Any]]:
    """Return overdue rent/deposit ledger entries scoped to owner_id."""
    bounded_limit = max(1, min(int(limit), 50))
    today = date.today()
    rows = (
        await db.execute(
            select(
                User.full_name,
                Property.name,
                Property.area,
                Room.room_number,
                Bed.bed_label,
                RentLedger.charge_type,
                RentLedger.billing_month,
                RentLedger.amount_due,
                RentLedger.amount_paid,
                RentLedger.due_date,
                RentLedger.status,
            )
            .join(Property, RentLedger.property_id == Property.id)
            .join(User, RentLedger.student_id == User.id)
            .join(Tenancy, RentLedger.tenancy_id == Tenancy.id)
            .join(Room, Tenancy.room_id == Room.id)
            .join(Bed, Tenancy.bed_id == Bed.id)
            .where(
                Property.owner_id == owner_id,
                RentLedger.due_date < today,
                RentLedger.status.in_(("pending", "partial", "overdue")),
            )
            .order_by(RentLedger.due_date.asc())
            .limit(bounded_limit)
        )
    ).all()

    return [
        {
            "student_name": student_name,
            "property_name": prop_name,
            "area": area,
            "room_number": room_num,
            "bed_label": bed_lbl,
            "charge_type": charge_type,
            "billing_month": b_month.isoformat() if b_month else None,
            "balance_due": float(amt_due - amt_paid),
            "due_date": due_dt.isoformat(),
            "days_overdue": (today - due_dt).days,
            "status": st,
        }
        for (
            student_name,
            prop_name,
            area,
            room_num,
            bed_lbl,
            charge_type,
            b_month,
            amt_due,
            amt_paid,
            due_dt,
            st,
        ) in rows
    ]


async def get_portfolio_occupancy_by_property(
    db: AsyncSession, owner_id: UUID
) -> list[dict[str, Any]]:
    """Return occupancy and current-month collection stats per owned property."""
    month_start = date.today().replace(day=1)
    rows = (
        await db.execute(
            select(
                Property.name,
                Property.area,
                func.count(Bed.id).label("total_beds"),
                func.count(Bed.id).filter(Bed.status == "occupied").label("occupied_beds"),
                func.count(Bed.id).filter(Bed.status == "vacant").label("vacant_beds"),
            )
            .outerjoin(Room, Room.property_id == Property.id)
            .outerjoin(Bed, Bed.room_id == Room.id)
            .where(Property.owner_id == owner_id, Property.is_active.is_(True))
            .group_by(Property.id, Property.name, Property.area)
            .order_by(Property.name.asc())
        )
    ).all()

    rev_rows = (
        await db.execute(
            select(
                Property.name,
                func.coalesce(func.sum(RentLedger.amount_due), 0),
                func.coalesce(func.sum(RentLedger.amount_paid), 0),
            )
            .join(Property, RentLedger.property_id == Property.id)
            .where(
                Property.owner_id == owner_id,
                RentLedger.charge_type == "rent",
                RentLedger.billing_month == month_start,
                RentLedger.status != "waived",
            )
            .group_by(Property.name)
        )
    ).all()
    rev_map = {name: (float(due), float(paid)) for name, due, paid in rev_rows}

    result: list[dict[str, Any]] = []
    for prop_name, area, total_b, occ_b, vac_b in rows:
        t_int = int(total_b)
        o_int = int(occ_b)
        exp_rev, col_rev = rev_map.get(prop_name, (0.0, 0.0))
        result.append(
            {
                "property_name": prop_name,
                "area": area,
                "total_beds": t_int,
                "occupied_beds": o_int,
                "vacant_beds": int(vac_b),
                "occupancy_rate_pct": round((o_int / t_int) * 100.0, 2) if t_int > 0 else 0.0,
                "expected_monthly_rent": exp_rev,
                "collected_monthly_rent": col_rev,
                "collection_rate_pct": (
                    round((col_rev / exp_rev) * 100.0, 2) if exp_rev > 0 else 0.0
                ),
            }
        )
    return result


async def get_active_risk_alerts(
    db: AsyncSession, owner_id: UUID, limit: int = 15
) -> list[dict[str, Any]]:
    """Return active/acknowledged early-warning risks scoped to owner_id."""
    bounded_limit = max(1, min(int(limit), 30))
    rows = (
        await db.execute(
            select(
                Property.name,
                RiskAlert.risk_type,
                RiskAlert.score,
                RiskAlert.urgency,
                RiskAlert.reason,
                RiskAlert.recommended_action,
            )
            .join(Property, RiskAlert.property_id == Property.id)
            .where(
                RiskAlert.owner_id == owner_id,
                RiskAlert.status.in_(("active", "acknowledged")),
            )
            .order_by(RiskAlert.score.desc())
            .limit(bounded_limit)
        )
    ).all()

    return [
        {
            "property_name": prop_name,
            "risk_type": rtype,
            "score": int(score),
            "urgency": urgency,
            "reason": reason,
            "recommended_action": action,
        }
        for prop_name, rtype, score, urgency, reason, action in rows
    ]
