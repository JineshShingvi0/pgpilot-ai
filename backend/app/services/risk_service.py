"""Early-Warning System & Action Centre scoring engine (Vacancy, Payment, Maintenance)."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.billing import RentLedger
from app.models.complaint import Complaint
from app.models.intelligence import RiskAlert
from app.models.property import Bed, Property, Room
from app.models.tenancy import Tenancy
from app.models.user import User
from app.schemas.intelligence import RiskAlertOut, RiskEvaluateResponse


def _score_to_urgency(score: int) -> str:
    if score >= 90:
        return "critical"
    if score >= 75:
        return "high"
    if score >= 50:
        return "medium"
    return "low"


class RiskService:
    """Computes rule + statistical risk alerts with reason, urgency, and recommended_action."""

    @staticmethod
    async def evaluate_owner_risks(db: AsyncSession, owner_id: UUID) -> RiskEvaluateResponse:
        now = datetime.now(UTC)
        today = now.date()
        candidates: dict[str, dict[str, Any]] = {}

        # 1. VACANCY RISK: Prolonged vacant beds (>= 14 days)
        vacant_rows = (
            await db.execute(
                select(Bed, Room.room_number, Property.id, Property.name, Property.area)
                .join(Room, Bed.room_id == Room.id)
                .join(Property, Room.property_id == Property.id)
                .where(
                    Property.owner_id == owner_id,
                    Property.is_active.is_(True),
                    Bed.status == "vacant",
                )
            )
        ).all()
        for bed, room_num, prop_id, prop_name, area in vacant_rows:
            days_vacant = max(0, (now - bed.status_changed_at).days)
            if days_vacant >= 14:
                score = min(95, 55 + days_vacant)
                fp = f"vacancy:bed_idle:{bed.id}"
                candidates[fp] = {
                    "property_id": prop_id,
                    "risk_type": "vacancy",
                    "score": score,
                    "urgency": _score_to_urgency(score),
                    "entity_type": "bed",
                    "entity_id": bed.id,
                    "reason": (
                        f"Bed {bed.bed_label} in Room {room_num} ({prop_name}, {area}) "
                        f"has remained vacant for {days_vacant} days."
                    ),
                    "recommended_action": (
                        f"Promote Bed {bed.bed_label} in {area} listings or offer a first-month "
                        "move-in discount to fill occupancy."
                    ),
                }

        # 1b. VACANCY RISK: Notice-period exits within next 30 days
        cutoff_30d = today + timedelta(days=30)
        notice_rows = (
            await db.execute(
                select(Tenancy, Room.room_number, Bed.bed_label, Property.name)
                .join(Property, Tenancy.property_id == Property.id)
                .join(Room, Tenancy.room_id == Room.id)
                .join(Bed, Tenancy.bed_id == Bed.id)
                .where(
                    Property.owner_id == owner_id,
                    Tenancy.status == "notice_period",
                    Tenancy.expected_move_out_date.is_not(None),
                    Tenancy.expected_move_out_date <= cutoff_30d,
                )
            )
        ).all()
        for tenancy, room_num, bed_lbl, prop_name in notice_rows:
            days_left = max(0, (tenancy.expected_move_out_date - today).days)  # type: ignore[operator]
            score = min(92, 62 + max(0, 30 - days_left))
            fp = f"vacancy:notice:{tenancy.id}"
            candidates[fp] = {
                "property_id": tenancy.property_id,
                "risk_type": "vacancy",
                "score": score,
                "urgency": _score_to_urgency(score),
                "entity_type": "tenancy",
                "entity_id": tenancy.id,
                "reason": (
                    f"Room {room_num} Bed {bed_lbl} ({prop_name}) is on notice period "
                    f"and scheduled to vacate in {days_left} days ({tenancy.expected_move_out_date})."
                ),
                "recommended_action": (
                    "Pre-market this bed now and schedule move-out inspection before exit date."
                ),
            }

        # 1c. VACANCY RISK: Low property occupancy (< 70%)
        prop_occ_rows = (
            await db.execute(
                select(
                    Property.id,
                    Property.name,
                    func.count(Bed.id),
                    func.count(Bed.id).filter(Bed.status == "occupied"),
                )
                .join(Room, Room.property_id == Property.id)
                .join(Bed, Bed.room_id == Room.id)
                .where(Property.owner_id == owner_id, Property.is_active.is_(True))
                .group_by(Property.id, Property.name)
            )
        ).all()
        for prop_id, prop_name, total_b, occ_b in prop_occ_rows:
            if total_b >= 2:
                occ_pct = (occ_b / total_b) * 100.0
                if occ_pct < 70.0:
                    score = min(94, int(100 - occ_pct) + 25)
                    fp = f"vacancy:property_low_occ:{prop_id}"
                    candidates[fp] = {
                        "property_id": prop_id,
                        "risk_type": "vacancy",
                        "score": score,
                        "urgency": _score_to_urgency(score),
                        "entity_type": "property",
                        "entity_id": prop_id,
                        "reason": (
                            f"{prop_name} occupancy dropped to {occ_pct:.1f}% "
                            f"({occ_b}/{total_b} beds occupied)."
                        ),
                        "recommended_action": (
                            "Review room pricing against nearby PGs and launch referral incentives "
                            "for existing residents."
                        ),
                    }

        # 2. PAYMENT RISK: Overdue rent + historical late/partial frequency (90d)
        ninety_days_ago = today - timedelta(days=90)
        late_history_rows = (
            await db.execute(
                select(RentLedger.tenancy_id, func.count(RentLedger.id))
                .join(Property, RentLedger.property_id == Property.id)
                .where(
                    Property.owner_id == owner_id,
                    RentLedger.due_date >= ninety_days_ago,
                    RentLedger.status.in_(("partial", "overdue")),
                )
                .group_by(RentLedger.tenancy_id)
            )
        ).all()
        late_count_map = {tid: int(cnt) for tid, cnt in late_history_rows}

        overdue_rows = (
            await db.execute(
                select(RentLedger, User.full_name, Property.name)
                .join(Property, RentLedger.property_id == Property.id)
                .join(User, RentLedger.student_id == User.id)
                .where(
                    Property.owner_id == owner_id,
                    RentLedger.due_date < today,
                    RentLedger.status.in_(("pending", "partial", "overdue")),
                )
            )
        ).all()
        for ledger, student_name, prop_name in overdue_rows:
            overdue_days = (today - ledger.due_date).days
            balance = ledger.amount_due - ledger.amount_paid
            history_hits = late_count_map.get(ledger.tenancy_id, 1)
            score = min(98, 45 + min(overdue_days * 2, 35) + min(history_hits * 8, 18))
            fp = f"payment:overdue:{ledger.id}"
            candidates[fp] = {
                "property_id": ledger.property_id,
                "risk_type": "payment",
                "score": score,
                "urgency": _score_to_urgency(score),
                "entity_type": "tenancy",
                "entity_id": ledger.tenancy_id,
                "reason": (
                    f"{student_name} ({prop_name}) owes ₹{balance:.2f} overdue by "
                    f"{overdue_days} days ({history_hits} late/partial cycles in last 90d)."
                ),
                "recommended_action": (
                    "Send immediate Razorpay payment link reminder and schedule a follow-up call."
                ),
            }

        # 3. MAINTENANCE RISK: Recurring room complaints (30d) or stale high/urgent tickets (> 48h)
        thirty_days_ago = now - timedelta(days=30)
        stale_cutoff = now - timedelta(hours=48)
        room_cmp_rows = (
            await db.execute(
                select(
                    Room.id,
                    Room.room_number,
                    Property.id,
                    Property.name,
                    func.count(Complaint.id),
                    func.count(Complaint.id).filter(
                        Complaint.status != "resolved",
                        Complaint.priority.in_(("high", "urgent")),
                        Complaint.created_at <= stale_cutoff,
                    ),
                )
                .join(Complaint, Complaint.room_id == Room.id)
                .join(Property, Room.property_id == Property.id)
                .where(
                    Property.owner_id == owner_id,
                    Complaint.created_at >= thirty_days_ago,
                )
                .group_by(Room.id, Room.room_number, Property.id, Property.name)
            )
        ).all()
        for room_id, room_num, prop_id, prop_name, total_30d, stale_urgent in room_cmp_rows:
            if total_30d >= 3 or stale_urgent >= 1:
                score = min(98, 52 + int(total_30d) * 9 + int(stale_urgent) * 16)
                fp = f"maintenance:room:{room_id}"
                candidates[fp] = {
                    "property_id": prop_id,
                    "risk_type": "maintenance",
                    "score": score,
                    "urgency": _score_to_urgency(score),
                    "entity_type": "room",
                    "entity_id": room_id,
                    "reason": (
                        f"Room {room_num} ({prop_name}) logged {total_30d} complaints in 30 days "
                        f"({stale_urgent} high/urgent unresolved > 48h)."
                    ),
                    "recommended_action": (
                        f"Assign senior technician for root-cause inspection in Room {room_num} "
                        "and update resident on ETA."
                    ),
                }

        # Reconcile open alerts in DB
        open_alerts = list(
            (
                await db.execute(
                    select(RiskAlert).where(
                        RiskAlert.owner_id == owner_id,
                        RiskAlert.status.in_(("active", "acknowledged")),
                    )
                )
            )
            .scalars()
            .all()
        )
        open_by_fp = {a.fingerprint: a for a in open_alerts}

        created = 0
        updated = 0
        for fp, data in candidates.items():
            existing = open_by_fp.get(fp)
            if existing is not None:
                existing.score = data["score"]
                existing.urgency = data["urgency"]
                existing.reason = data["reason"]
                existing.recommended_action = data["recommended_action"]
                existing.detected_at = now
                updated += 1
            else:
                db.add(
                    RiskAlert(
                        owner_id=owner_id,
                        property_id=data["property_id"],
                        risk_type=data["risk_type"],
                        score=data["score"],
                        urgency=data["urgency"],
                        entity_type=data["entity_type"],
                        entity_id=data["entity_id"],
                        fingerprint=fp,
                        reason=data["reason"],
                        recommended_action=data["recommended_action"],
                        status="active",
                        detected_at=now,
                    )
                )
                created += 1

        # Auto-resolve alerts whose risk condition cleared
        for fp, alert in open_by_fp.items():
            if fp not in candidates:
                alert.status = "resolved"
                alert.resolved_at = now

        await db.commit()
        active_total = int(
            (
                await db.execute(
                    select(func.count(RiskAlert.id)).where(
                        RiskAlert.owner_id == owner_id,
                        RiskAlert.status.in_(("active", "acknowledged")),
                    )
                )
            ).scalar_one()
        )
        return RiskEvaluateResponse(
            evaluated_at=now,
            alerts_created=created,
            alerts_updated=updated,
            active_alerts_total=active_total,
        )

    @staticmethod
    async def list_alerts(
        db: AsyncSession,
        owner_id: UUID,
        *,
        risk_type: str | None = None,
        urgency: str | None = None,
        status_filter: str | None = None,
        property_id: UUID | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[RiskAlertOut], int]:
        filters: list[Any] = [RiskAlert.owner_id == owner_id]
        if risk_type:
            filters.append(RiskAlert.risk_type == risk_type)
        if urgency:
            filters.append(RiskAlert.urgency == urgency)
        if status_filter:
            filters.append(RiskAlert.status == status_filter)
        if property_id:
            filters.append(RiskAlert.property_id == property_id)

        total = int(
            (await db.execute(select(func.count(RiskAlert.id)).where(*filters))).scalar_one()
        )
        rows = (
            await db.execute(
                select(RiskAlert, Property.name)
                .join(Property, RiskAlert.property_id == Property.id)
                .where(*filters)
                .order_by(RiskAlert.score.desc(), RiskAlert.detected_at.desc())
                .limit(limit)
                .offset(offset)
            )
        ).all()
        items = [
            RiskAlertOut(
                id=a.id,
                property_id=a.property_id,
                property_name=pname,
                risk_type=a.risk_type,  # type: ignore[arg-type]
                score=a.score,
                urgency=a.urgency,  # type: ignore[arg-type]
                entity_type=a.entity_type,
                entity_id=a.entity_id,
                reason=a.reason,
                recommended_action=a.recommended_action,
                status=a.status,  # type: ignore[arg-type]
                detected_at=a.detected_at,
                resolved_at=a.resolved_at,
            )
            for a, pname in rows
        ]
        return items, total

    @staticmethod
    async def update_alert_status(
        db: AsyncSession, owner_id: UUID, alert_id: UUID, new_status: str
    ) -> RiskAlertOut:
        row = (
            await db.execute(
                select(RiskAlert, Property.name)
                .join(Property, RiskAlert.property_id == Property.id)
                .where(RiskAlert.id == alert_id, RiskAlert.owner_id == owner_id)
            )
        ).first()
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found")
        alert, prop_name = row

        alert.status = new_status
        if new_status == "resolved":
            alert.resolved_at = datetime.now(UTC)
        await db.commit()
        await db.refresh(alert)

        return RiskAlertOut(
            id=alert.id,
            property_id=alert.property_id,
            property_name=prop_name,
            risk_type=alert.risk_type,  # type: ignore[arg-type]
            score=alert.score,
            urgency=alert.urgency,  # type: ignore[arg-type]
            entity_type=alert.entity_type,
            entity_id=alert.entity_id,
            reason=alert.reason,
            recommended_action=alert.recommended_action,
            status=alert.status,  # type: ignore[arg-type]
            detected_at=alert.detected_at,
            resolved_at=alert.resolved_at,
        )
