"""Guided Move-In / Move-Out service with row-level locking and atomic bed release."""

from __future__ import annotations

import calendar
from datetime import UTC, date, datetime
from decimal import ROUND_HALF_UP, Decimal
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.redis_client import cache_invalidate_prefix
from app.models.billing import RentLedger
from app.models.property import Bed, Property, Room
from app.models.tenancy import MoveOutSettlement, Tenancy
from app.models.user import User
from app.schemas.tenancy import (
    CreatedLedgerBrief,
    MoveInRequest,
    MoveInResponse,
    MoveOutConfirmRequest,
    MoveOutConfirmResponse,
    MoveOutPreviewResponse,
    MyTenanciesResponse,
    NoticeRequest,
    OpenLedgerBrief,
    SettlementOut,
    TenancyOut,
)
from app.services.admin_service import AdminService


def _prorate_first_month_rent(monthly_rent: Decimal, move_in_date: date) -> Decimal:
    """Calculate prorated rent from move_in_date through end of that month."""
    days_in_month = calendar.monthrange(move_in_date.year, move_in_date.month)[1]
    remaining_days = (days_in_month - move_in_date.day) + 1
    if remaining_days >= days_in_month:
        return monthly_rent
    prorated = (monthly_rent * Decimal(remaining_days)) / Decimal(days_in_month)
    return prorated.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


class TenancyService:
    """Handles move-in, notice, settlement preview, and atomic move-out."""

    @staticmethod
    async def _build_tenancy_out(db: AsyncSession, tenancy: Tenancy) -> TenancyOut:
        row = (
            await db.execute(
                select(User.full_name, Property.name, Property.area, Room.room_number, Bed.bed_label)
                .select_from(Tenancy)
                .join(User, Tenancy.student_id == User.id)
                .join(Property, Tenancy.property_id == Property.id)
                .join(Room, Tenancy.room_id == Room.id)
                .join(Bed, Tenancy.bed_id == Bed.id)
                .where(Tenancy.id == tenancy.id)
            )
        ).one()
        unpaid = (
            await db.execute(
                select(func.coalesce(func.sum(RentLedger.amount_due - RentLedger.amount_paid), 0))
                .where(
                    RentLedger.tenancy_id == tenancy.id,
                    RentLedger.status.in_(("pending", "partial", "overdue")),
                )
            )
        ).scalar_one()

        return TenancyOut(
            id=tenancy.id,
            student_id=tenancy.student_id,
            student_name=row[0],
            property_id=tenancy.property_id,
            property_name=row[1],
            property_area=row[2],
            room_id=tenancy.room_id,
            room_number=row[3],
            bed_id=tenancy.bed_id,
            bed_label=row[4],
            status=tenancy.status,  # type: ignore[arg-type]
            move_in_date=tenancy.move_in_date,
            expected_move_out_date=tenancy.expected_move_out_date,
            actual_move_out_date=tenancy.actual_move_out_date,
            monthly_rent=tenancy.monthly_rent,
            security_deposit_amount=tenancy.security_deposit_amount,
            deposit_status=tenancy.deposit_status,  # type: ignore[arg-type]
            billing_cycle_day=tenancy.billing_cycle_day,
            unpaid_dues_total=Decimal(unpaid),
            created_at=tenancy.created_at,
        )

    @staticmethod
    async def move_in(
        db: AsyncSession, owner_id: UUID, payload: MoveInRequest
    ) -> MoveInResponse:
        # Lock target bed first to prevent concurrent double-allocation
        bed_row = (
            await db.execute(
                select(Bed, Room, Property)
                .join(Room, Bed.room_id == Room.id)
                .join(Property, Room.property_id == Property.id)
                .where(Bed.id == payload.bed_id, Property.owner_id == owner_id)
                .with_for_update(of=Bed)
            )
        ).first()
        if bed_row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bed not found")
        bed, room, prop = bed_row

        if not prop.is_active:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot move in to an inactive property",
            )
        if bed.status != "vacant":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Bed is not available for move-in",
            )

        student = (
            await db.execute(
                select(User).where(
                    User.id == payload.student_id,
                    User.role == "student",
                    User.is_active.is_(True),
                )
            )
        ).scalar_one_or_none()
        if student is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Active student account not found",
            )

        existing_active = (
            await db.execute(
                select(Tenancy.id).where(
                    Tenancy.student_id == student.id,
                    Tenancy.status.in_(("active", "notice_period")),
                )
            )
        ).scalar_one_or_none()
        if existing_active is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Student already has an active tenancy",
            )

        deposit_status = (
            "paid"
            if (payload.deposit_already_collected or payload.security_deposit_amount == 0)
            else "pending"
        )
        tenancy = Tenancy(
            student_id=student.id,
            property_id=prop.id,
            room_id=room.id,
            bed_id=bed.id,
            status="active",
            move_in_date=payload.move_in_date,
            monthly_rent=payload.monthly_rent,
            security_deposit_amount=payload.security_deposit_amount,
            deposit_status=deposit_status,
            billing_cycle_day=payload.billing_cycle_day,
            notes=payload.notes,
        )
        db.add(tenancy)
        await db.flush()

        bed.status = "occupied"
        bed.status_changed_at = datetime.now(UTC)

        created_ledgers: list[RentLedger] = []
        if payload.security_deposit_amount > 0:
            dep_ledger = RentLedger(
                tenancy_id=tenancy.id,
                student_id=student.id,
                property_id=prop.id,
                charge_type="security_deposit",
                billing_month=None,
                amount_due=payload.security_deposit_amount,
                amount_paid=(
                    payload.security_deposit_amount
                    if payload.deposit_already_collected
                    else Decimal("0.00")
                ),
                due_date=payload.move_in_date,
                status="paid" if payload.deposit_already_collected else "pending",
            )
            db.add(dep_ledger)
            created_ledgers.append(dep_ledger)

        if payload.generate_first_month_rent:
            billing_month = payload.move_in_date.replace(day=1)
            prorated_rent = _prorate_first_month_rent(payload.monthly_rent, payload.move_in_date)
            rent_ledger = RentLedger(
                tenancy_id=tenancy.id,
                student_id=student.id,
                property_id=prop.id,
                charge_type="rent",
                billing_month=billing_month,
                amount_due=prorated_rent,
                amount_paid=Decimal("0.00"),
                due_date=payload.move_in_date,
                status="pending",
            )
            db.add(rent_ledger)
            created_ledgers.append(rent_ledger)

        await AdminService.accrue_move_in_fee(
            db,
            tenancy_id=tenancy.id,
            owner_id=owner_id,
            property_id=prop.id,
            property_name=prop.name,
        )
        await db.commit()
        await db.refresh(tenancy)
        for ledger in created_ledgers:
            await db.refresh(ledger)

        await cache_invalidate_prefix(f"analytics:{owner_id}:")

        tenancy_out = await TenancyService._build_tenancy_out(db, tenancy)
        return MoveInResponse(
            tenancy=tenancy_out,
            created_ledger_entries=[
                CreatedLedgerBrief(
                    id=led.id,
                    charge_type=led.charge_type,  # type: ignore[arg-type]
                    billing_month=led.billing_month,
                    amount_due=led.amount_due,
                    due_date=led.due_date,
                    status=led.status,
                )
                for led in created_ledgers
            ],
        )

    @staticmethod
    async def list_owner_tenancies(
        db: AsyncSession,
        owner_id: UUID,
        *,
        property_id: UUID | None = None,
        status_filter: str | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[TenancyOut], int]:
        filters = [Property.owner_id == owner_id]
        if property_id:
            filters.append(Tenancy.property_id == property_id)
        if status_filter:
            filters.append(Tenancy.status == status_filter)

        total = int(
            (
                await db.execute(
                    select(func.count(Tenancy.id))
                    .join(Property, Tenancy.property_id == Property.id)
                    .where(*filters)
                )
            ).scalar_one()
        )
        tenancies = list(
            (
                await db.execute(
                    select(Tenancy)
                    .join(Property, Tenancy.property_id == Property.id)
                    .where(*filters)
                    .order_by(Tenancy.created_at.desc())
                    .limit(limit)
                    .offset(offset)
                )
            )
            .scalars()
            .all()
        )
        items = [await TenancyService._build_tenancy_out(db, t) for t in tenancies]
        return items, total

    @staticmethod
    async def get_student_tenancies(db: AsyncSession, student_id: UUID) -> MyTenanciesResponse:
        tenancies = list(
            (
                await db.execute(
                    select(Tenancy)
                    .where(Tenancy.student_id == student_id)
                    .order_by(Tenancy.move_in_date.desc())
                )
            )
            .scalars()
            .all()
        )
        active_out: TenancyOut | None = None
        past_out: list[TenancyOut] = []
        for t in tenancies:
            out = await TenancyService._build_tenancy_out(db, t)
            if t.status in ("active", "notice_period") and active_out is None:
                active_out = out
            else:
                past_out.append(out)
        return MyTenanciesResponse(active_tenancy=active_out, past_tenancies=past_out)

    @staticmethod
    async def get_tenancy_for_actor(
        db: AsyncSession, tenancy_id: UUID, actor: User
    ) -> TenancyOut:
        row = (
            await db.execute(
                select(Tenancy, Property.owner_id)
                .join(Property, Tenancy.property_id == Property.id)
                .where(Tenancy.id == tenancy_id)
            )
        ).first()
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenancy not found")
        tenancy, owner_id = row
        if actor.role == "owner" and owner_id != actor.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        if actor.role == "student" and tenancy.student_id != actor.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        return await TenancyService._build_tenancy_out(db, tenancy)

    @staticmethod
    async def submit_notice(
        db: AsyncSession, tenancy_id: UUID, actor: User, payload: NoticeRequest
    ) -> TenancyOut:
        row = (
            await db.execute(
                select(Tenancy, Property.owner_id)
                .join(Property, Tenancy.property_id == Property.id)
                .where(Tenancy.id == tenancy_id)
            )
        ).first()
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenancy not found")
        tenancy, owner_id = row
        if actor.role == "owner" and owner_id != actor.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
        if actor.role == "student" and tenancy.student_id != actor.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")

        if tenancy.status not in ("active", "notice_period"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Notice can only be submitted for active tenancies",
            )
        if payload.expected_move_out_date < tenancy.move_in_date:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="expected_move_out_date cannot be before move_in_date",
            )

        tenancy.status = "notice_period"
        tenancy.expected_move_out_date = payload.expected_move_out_date
        if payload.reason:
            tenancy.notes = (
                f"{tenancy.notes}\nNotice: {payload.reason}".strip()
                if tenancy.notes
                else f"Notice: {payload.reason}"
            )
        await db.commit()
        await db.refresh(tenancy)
        await cache_invalidate_prefix(f"analytics:{owner_id}:")
        return await TenancyService._build_tenancy_out(db, tenancy)

    @staticmethod
    async def preview_move_out(
        db: AsyncSession, owner_id: UUID, tenancy_id: UUID, move_out_date: date | None = None
    ) -> MoveOutPreviewResponse:
        row = (
            await db.execute(
                select(Tenancy, User.full_name)
                .join(Property, Tenancy.property_id == Property.id)
                .join(User, Tenancy.student_id == User.id)
                .where(Tenancy.id == tenancy_id, Property.owner_id == owner_id)
            )
        ).first()
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenancy not found")
        tenancy, student_name = row

        open_items = list(
            (
                await db.execute(
                    select(RentLedger).where(
                        RentLedger.tenancy_id == tenancy.id,
                        RentLedger.charge_type != "security_deposit",
                        RentLedger.status.in_(("pending", "partial", "overdue")),
                    )
                )
            )
            .scalars()
            .all()
        )
        unpaid_total = sum(
            (item.amount_due - item.amount_paid for item in open_items), Decimal("0.00")
        )
        deposit_held = (
            tenancy.security_deposit_amount
            if tenancy.deposit_status == "paid"
            else Decimal("0.00")
        )
        estimated_refund = deposit_held - unpaid_total

        return MoveOutPreviewResponse(
            tenancy_id=tenancy.id,
            student_name=student_name,
            move_out_date=move_out_date or date.today(),
            security_deposit_held=deposit_held,
            unpaid_rent_total=unpaid_total,
            open_ledger_items=[
                OpenLedgerBrief(
                    id=item.id,
                    charge_type=item.charge_type,
                    billing_month=item.billing_month,
                    balance_due=item.amount_due - item.amount_paid,
                    due_date=item.due_date,
                    status=item.status,
                )
                for item in open_items
            ],
            suggested_damage_deduction=Decimal("0.00"),
            estimated_net_refundable=estimated_refund,
        )

    @staticmethod
    async def confirm_move_out(
        db: AsyncSession,
        owner_id: UUID,
        tenancy_id: UUID,
        payload: MoveOutConfirmRequest,
    ) -> MoveOutConfirmResponse:
        # Lock tenancy and bed rows together atomically
        row = (
            await db.execute(
                select(Tenancy, Bed)
                .join(Property, Tenancy.property_id == Property.id)
                .join(Bed, Tenancy.bed_id == Bed.id)
                .where(Tenancy.id == tenancy_id, Property.owner_id == owner_id)
                .with_for_update(of=(Tenancy, Bed))
            )
        ).first()
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenancy not found")
        tenancy, bed = row

        if tenancy.status not in ("active", "notice_period"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Tenancy is already closed",
            )
        if payload.actual_move_out_date < tenancy.move_in_date:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="actual_move_out_date cannot be before move_in_date",
            )

        open_rent_items = list(
            (
                await db.execute(
                    select(RentLedger).where(
                        RentLedger.tenancy_id == tenancy.id,
                        RentLedger.charge_type != "security_deposit",
                        RentLedger.status.in_(("pending", "partial", "overdue")),
                    )
                )
            )
            .scalars()
            .all()
        )
        unpaid_rent = sum(
            (item.amount_due - item.amount_paid for item in open_rent_items), Decimal("0.00")
        )
        deposit_held = (
            tenancy.security_deposit_amount
            if tenancy.deposit_status == "paid"
            else Decimal("0.00")
        )
        net_refundable = (
            deposit_held - unpaid_rent - payload.damage_deduction - payload.other_deductions
        )
        settlement_status = "refunded" if payload.mark_deposit_refunded else "finalized"

        settlement = MoveOutSettlement(
            tenancy_id=tenancy.id,
            settled_by_owner_id=owner_id,
            security_deposit_held=deposit_held,
            unpaid_rent_deduction=unpaid_rent,
            damage_deduction=payload.damage_deduction,
            other_deductions=payload.other_deductions,
            net_refundable_amount=net_refundable,
            deduction_notes=payload.deduction_notes,
            settlement_status=settlement_status,
        )
        db.add(settlement)

        tenancy.status = "moved_out"
        tenancy.actual_move_out_date = payload.actual_move_out_date
        if deposit_held == 0:
            tenancy.deposit_status = "forfeited"
        elif net_refundable <= 0:
            tenancy.deposit_status = "forfeited"
        elif net_refundable < deposit_held:
            tenancy.deposit_status = "partially_refunded"
        else:
            tenancy.deposit_status = "refunded"

        # Release bed atomically
        bed.status = "vacant"
        bed.status_changed_at = datetime.now(UTC)

        await db.commit()
        await db.refresh(settlement)
        await cache_invalidate_prefix(f"analytics:{owner_id}:")

        return MoveOutConfirmResponse(
            tenancy_id=tenancy.id,
            tenancy_status="moved_out",
            bed_id=bed.id,
            bed_status="vacant",
            settlement=SettlementOut(
                id=settlement.id,
                security_deposit_held=settlement.security_deposit_held,
                unpaid_rent_deduction=settlement.unpaid_rent_deduction,
                damage_deduction=settlement.damage_deduction,
                other_deductions=settlement.other_deductions,
                net_refundable_amount=settlement.net_refundable_amount,
                deduction_notes=settlement.deduction_notes,
                settlement_status=settlement.settlement_status,  # type: ignore[arg-type]
                settled_at=settlement.settled_at,
            ),
        )
