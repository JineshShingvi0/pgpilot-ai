"""Platform Admin analytics, user directory, and monetization/commission engine."""

from __future__ import annotations

from datetime import UTC, date, datetime
from decimal import ROUND_HALF_UP, Decimal
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.billing import Payment
from app.models.platform import PlatformConfig, PlatformEarning
from app.models.property import Bed, Property, Room
from app.models.tenancy import Tenancy
from app.models.user import User
from app.schemas.admin import (
    AdminActionResponse,
    AdminOverviewResponse,
    AdminOwnerRow,
    AdminPlatformKPIs,
    AdminStudentRow,
    PlatformEarningOut,
    PlatformMonetizationOut,
    PlatformMonetizationUpdate,
)


class AdminService:
    """Founder/Admin platform intelligence and monetization ledger service."""

    @staticmethod
    async def get_or_create_config(db: AsyncSession) -> PlatformConfig:
        cfg = (await db.execute(select(PlatformConfig).where(PlatformConfig.id == 1))).scalar_one_or_none()
        if cfg is None:
            cfg = PlatformConfig(
                id=1,
                rent_commission_percent=Decimal("2.50"),
                move_in_booking_fee=Decimal("499.00"),
                per_bed_saas_fee=Decimal("49.00"),
            )
            db.add(cfg)
            await db.commit()
            await db.refresh(cfg)
        return cfg

    @staticmethod
    async def accrue_payment_commission(
        db: AsyncSession,
        *,
        payment: Payment,
        property_id: UUID,
    ) -> PlatformEarning | None:
        """Idempotently record platform commission on a captured payment."""
        existing = (
            await db.execute(
                select(PlatformEarning).where(
                    PlatformEarning.source_type == "rent_commission",
                    PlatformEarning.reference_id == str(payment.id),
                )
            )
        ).scalar_one_or_none()
        if existing is not None:
            return existing

        prop = (await db.execute(select(Property).where(Property.id == property_id))).scalar_one_or_none()
        if prop is None:
            return None

        cfg = await AdminService.get_or_create_config(db)
        if cfg.rent_commission_percent <= 0:
            return None

        earned = (
            payment.amount * cfg.rent_commission_percent / Decimal("100")
        ).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if earned <= 0:
            return None

        row = PlatformEarning(
            source_type="rent_commission",
            owner_id=prop.owner_id,
            property_id=prop.id,
            reference_id=str(payment.id),
            gross_amount=payment.amount,
            commission_rate=cfg.rent_commission_percent,
            earned_amount=earned,
            description=f"{cfg.rent_commission_percent}% commission on {prop.name} payment",
            status="accrued",
        )
        db.add(row)
        return row

    @staticmethod
    async def accrue_move_in_fee(
        db: AsyncSession,
        *,
        tenancy_id: UUID,
        owner_id: UUID,
        property_id: UUID,
        property_name: str,
    ) -> PlatformEarning | None:
        """Idempotently record flat onboarding fee for a student move-in."""
        existing = (
            await db.execute(
                select(PlatformEarning).where(
                    PlatformEarning.source_type == "move_in_fee",
                    PlatformEarning.reference_id == str(tenancy_id),
                )
            )
        ).scalar_one_or_none()
        if existing is not None:
            return existing

        cfg = await AdminService.get_or_create_config(db)
        if cfg.move_in_booking_fee <= 0:
            return None

        row = PlatformEarning(
            source_type="move_in_fee",
            owner_id=owner_id,
            property_id=property_id,
            reference_id=str(tenancy_id),
            gross_amount=Decimal("1.00"),
            commission_rate=Decimal("0.00"),
            earned_amount=cfg.move_in_booking_fee,
            description=f"Student onboarding fee — {property_name}",
            status="accrued",
        )
        db.add(row)
        return row

    @staticmethod
    async def get_overview(db: AsyncSession) -> AdminOverviewResponse:
        cfg = await AdminService.get_or_create_config(db)

        owners = list(
            (
                await db.execute(
                    select(User).where(User.role == "owner").order_by(User.created_at.desc())
                )
            )
            .scalars()
            .all()
        )
        students = list(
            (
                await db.execute(
                    select(User).where(User.role == "student").order_by(User.created_at.desc())
                )
            )
            .scalars()
            .all()
        )

        # Property & bed counts per owner
        props = list((await db.execute(select(Property).where(Property.is_active.is_(True)))).scalars().all())
        prop_by_id = {p.id: p for p in props}
        props_per_owner: dict[UUID, int] = {}
        for p in props:
            props_per_owner[p.owner_id] = props_per_owner.get(p.owner_id, 0) + 1

        bed_rows = (
            await db.execute(
                select(Property.owner_id, Bed.status, func.count(Bed.id))
                .select_from(Bed)
                .join(Room, Bed.room_id == Room.id)
                .join(Property, Room.property_id == Property.id)
                .where(Property.is_active.is_(True))
                .group_by(Property.owner_id, Bed.status)
            )
        ).all()
        beds_by_owner: dict[UUID, tuple[int, int]] = {}
        total_beds = 0
        occupied_beds = 0
        for owner_id, bed_status, cnt in bed_rows:
            c = int(cnt)
            total_beds += c
            tot_o, occ_o = beds_by_owner.get(owner_id, (0, 0))
            tot_o += c
            if bed_status == "occupied":
                occ_o += c
                occupied_beds += c
            beds_by_owner[owner_id] = (tot_o, occ_o)

        # Active tenancies (onboarded residents)
        active_tenancy_rows = (
            await db.execute(
                select(Tenancy.student_id, Property.owner_id, Property.name, Room.room_number, Bed.bed_label)
                .select_from(Tenancy)
                .join(Property, Tenancy.property_id == Property.id)
                .join(Room, Tenancy.room_id == Room.id)
                .join(Bed, Tenancy.bed_id == Bed.id)
                .where(Tenancy.status.in_(("active", "notice_period")))
            )
        ).all()
        active_stay_by_student: dict[UUID, tuple[str, str]] = {}
        active_res_by_owner: dict[UUID, int] = {}
        for st_id, ow_id, prop_name, room_num, bed_lbl in active_tenancy_rows:
            active_stay_by_student[st_id] = (prop_name, f"R{room_num}/{bed_lbl}")
            active_res_by_owner[ow_id] = active_res_by_owner.get(ow_id, 0) + 1

        # GMV per owner
        gmv_rows = (
            await db.execute(
                select(Property.owner_id, func.coalesce(func.sum(Payment.amount), 0))
                .select_from(Payment)
                .join(Property, Payment.property_id == Property.id)
                .where(Payment.status == "captured")
                .group_by(Property.owner_id)
            )
        ).all()
        gmv_by_owner: dict[UUID, Decimal] = {}
        total_gmv = Decimal("0.00")
        for ow_id, amt in gmv_rows:
            d = Decimal(amt)
            gmv_by_owner[ow_id] = d
            total_gmv += d

        # Platform earnings
        earnings_list = list(
            (
                await db.execute(
                    select(PlatformEarning).order_by(PlatformEarning.created_at.desc()).limit(100)
                )
            )
            .scalars()
            .all()
        )
        all_earnings_agg = (
            await db.execute(
                select(
                    PlatformEarning.owner_id,
                    PlatformEarning.source_type,
                    PlatformEarning.status,
                    func.coalesce(func.sum(PlatformEarning.earned_amount), 0),
                ).group_by(
                    PlatformEarning.owner_id, PlatformEarning.source_type, PlatformEarning.status
                )
            )
        ).all()

        earned_by_owner: dict[UUID, Decimal] = {}
        accrued_by_owner: dict[UUID, Decimal] = {}
        total_earned = Decimal("0.00")
        accrued_unsettled = Decimal("0.00")
        settled_revenue = Decimal("0.00")
        rent_comm_total = Decimal("0.00")
        move_in_fee_total = Decimal("0.00")
        saas_fee_total = Decimal("0.00")

        for ow_id, src, st, amt in all_earnings_agg:
            val = Decimal(amt)
            total_earned += val
            earned_by_owner[ow_id] = earned_by_owner.get(ow_id, Decimal("0.00")) + val
            if st == "accrued":
                accrued_unsettled += val
                accrued_by_owner[ow_id] = accrued_by_owner.get(ow_id, Decimal("0.00")) + val
            else:
                settled_revenue += val
            if src == "rent_commission":
                rent_comm_total += val
            elif src == "move_in_fee":
                move_in_fee_total += val
            elif src == "saas_subscription":
                saas_fee_total += val

        user_map = {u.id: u for u in owners}
        owner_rows = [
            AdminOwnerRow(
                id=o.id,
                full_name=o.full_name,
                email=o.email,
                phone=o.phone,
                is_active=o.is_active,
                email_verified=o.email_verified,
                properties_count=props_per_owner.get(o.id, 0),
                total_beds=beds_by_owner.get(o.id, (0, 0))[0],
                occupied_beds=beds_by_owner.get(o.id, (0, 0))[1],
                active_residents=active_res_by_owner.get(o.id, 0),
                gmv_collected=gmv_by_owner.get(o.id, Decimal("0.00")),
                platform_earned=earned_by_owner.get(o.id, Decimal("0.00")),
                accrued_unsettled=accrued_by_owner.get(o.id, Decimal("0.00")),
                created_at=o.created_at,
            )
            for o in owners
        ]

        student_rows = [
            AdminStudentRow(
                id=s.id,
                full_name=s.full_name,
                email=s.email,
                phone=s.phone,
                auth_provider=s.auth_provider,
                email_verified=s.email_verified,
                consent_status=s.consent_status,
                is_active=s.is_active,
                active_pg_name=active_stay_by_student.get(s.id, (None, None))[0],
                active_unit=active_stay_by_student.get(s.id, (None, None))[1],
                created_at=s.created_at,
            )
            for s in students
        ]

        earning_outs = [
            PlatformEarningOut(
                id=e.id,
                source_type=e.source_type,  # type: ignore[arg-type]
                owner_id=e.owner_id,
                owner_name=user_map[e.owner_id].full_name if e.owner_id in user_map else "Owner",
                property_id=e.property_id,
                property_name=prop_by_id[e.property_id].name
                if e.property_id and e.property_id in prop_by_id
                else None,
                reference_id=e.reference_id,
                gross_amount=e.gross_amount,
                commission_rate=e.commission_rate,
                earned_amount=e.earned_amount,
                description=e.description,
                status=e.status,  # type: ignore[arg-type]
                settled_at=e.settled_at,
                created_at=e.created_at,
            )
            for e in earnings_list
        ]

        projected_saas = (Decimal(total_beds) * cfg.per_bed_saas_fee).quantize(Decimal("0.01"))
        occ_rate = round((occupied_beds / total_beds) * 100.0, 2) if total_beds > 0 else 0.0

        return AdminOverviewResponse(
            kpis=AdminPlatformKPIs(
                total_owners=len(owners),
                active_owners=sum(1 for o in owners if o.is_active),
                total_students=len(students),
                active_students=sum(1 for s in students if s.is_active),
                onboarded_residents=len(active_stay_by_student),
                pending_consent_students=sum(
                    1 for s in students if s.consent_status == "pending_parent_consent"
                ),
                total_properties=len(props),
                total_beds=total_beds,
                occupied_beds=occupied_beds,
                occupancy_rate=occ_rate,
                total_gmv_collected=total_gmv,
                total_platform_earned=total_earned,
                accrued_unsettled=accrued_unsettled,
                settled_revenue=settled_revenue,
                rent_commission_earned=rent_comm_total,
                move_in_fees_earned=move_in_fee_total,
                saas_fees_earned=saas_fee_total,
                projected_monthly_saas=projected_saas,
            ),
            monetization=PlatformMonetizationOut.model_validate(cfg),
            owners=owner_rows,
            students=student_rows,
            earnings=earning_outs,
        )

    @staticmethod
    async def update_monetization(
        db: AsyncSession, payload: PlatformMonetizationUpdate
    ) -> PlatformMonetizationOut:
        cfg = await AdminService.get_or_create_config(db)
        cfg.rent_commission_percent = payload.rent_commission_percent
        cfg.move_in_booking_fee = payload.move_in_booking_fee
        cfg.per_bed_saas_fee = payload.per_bed_saas_fee
        await db.commit()
        await db.refresh(cfg)
        return PlatformMonetizationOut.model_validate(cfg)

    @staticmethod
    async def backfill_earnings(db: AsyncSession) -> AdminActionResponse:
        """Calculate missing commission/move-in earnings for existing payments & tenancies."""
        payments = list(
            (await db.execute(select(Payment).where(Payment.status == "captured"))).scalars().all()
        )
        tenancies = (
            await db.execute(
                select(Tenancy.id, Property.owner_id, Property.id, Property.name).join(
                    Property, Tenancy.property_id == Property.id
                )
            )
        ).all()

        existing_keys = set(
            (
                await db.execute(
                    select(PlatformEarning.source_type, PlatformEarning.reference_id)
                )
            ).all()
        )

        created = 0
        total_amt = Decimal("0.00")
        for pay in payments:
            if ("rent_commission", str(pay.id)) in existing_keys:
                continue
            row = await AdminService.accrue_payment_commission(
                db, payment=pay, property_id=pay.property_id
            )
            if row is not None:
                created += 1
                total_amt += row.earned_amount

        for ten_id, owner_id, prop_id, prop_name in tenancies:
            if ("move_in_fee", str(ten_id)) in existing_keys:
                continue
            row = await AdminService.accrue_move_in_fee(
                db,
                tenancy_id=ten_id,
                owner_id=owner_id,
                property_id=prop_id,
                property_name=prop_name,
            )
            if row is not None:
                created += 1
                total_amt += row.earned_amount

        await db.commit()
        return AdminActionResponse(
            message=f"Synced {created} earning record(s) totaling ₹{total_amt}.",
            affected_count=created,
            amount_inr=total_amt,
        )

    @staticmethod
    async def generate_monthly_saas(
        db: AsyncSession, billing_month: date
    ) -> AdminActionResponse:
        """Bill per-bed monthly SaaS fee per owner idempotently for billing_month."""
        cfg = await AdminService.get_or_create_config(db)
        if cfg.per_bed_saas_fee <= 0:
            return AdminActionResponse(
                message="Per-bed SaaS fee is ₹0.00; no SaaS invoices generated.",
                affected_count=0,
                amount_inr=Decimal("0.00"),
            )

        month_start = billing_month.replace(day=1)
        bed_counts = (
            await db.execute(
                select(Property.owner_id, func.count(Bed.id))
                .select_from(Bed)
                .join(Room, Bed.room_id == Room.id)
                .join(Property, Room.property_id == Property.id)
                .where(Property.is_active.is_(True))
                .group_by(Property.owner_id)
            )
        ).all()

        created = 0
        total_amt = Decimal("0.00")
        for owner_id, bed_cnt in bed_counts:
            beds = int(bed_cnt)
            if beds <= 0:
                continue
            ref_id = f"saas:{owner_id}:{month_start.isoformat()}"
            exists = (
                await db.execute(
                    select(PlatformEarning.id).where(
                        PlatformEarning.source_type == "saas_subscription",
                        PlatformEarning.reference_id == ref_id,
                    )
                )
            ).scalar_one_or_none()
            if exists is not None:
                continue
            earned = (Decimal(beds) * cfg.per_bed_saas_fee).quantize(Decimal("0.01"))
            db.add(
                PlatformEarning(
                    source_type="saas_subscription",
                    owner_id=owner_id,
                    property_id=None,
                    reference_id=ref_id,
                    gross_amount=Decimal(beds),
                    commission_rate=cfg.per_bed_saas_fee,
                    earned_amount=earned,
                    description=f"Monthly SaaS plan ({beds} beds @ ₹{cfg.per_bed_saas_fee}/bed) for {month_start.strftime('%b %Y')}",
                    status="accrued",
                )
            )
            created += 1
            total_amt += earned

        await db.commit()
        return AdminActionResponse(
            message=f"Generated {created} owner SaaS invoice(s) for {month_start.strftime('%b %Y')}.",
            affected_count=created,
            amount_inr=total_amt,
        )

    @staticmethod
    async def settle_earning(db: AsyncSession, earning_id: UUID) -> AdminActionResponse:
        row = (
            await db.execute(select(PlatformEarning).where(PlatformEarning.id == earning_id))
        ).scalar_one_or_none()
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Earning record not found"
            )
        if row.status == "settled":
            return AdminActionResponse(
                message="Already settled.", affected_count=0, amount_inr=row.earned_amount
            )
        row.status = "settled"
        row.settled_at = datetime.now(UTC)
        await db.commit()
        return AdminActionResponse(
            message="Platform earning marked as settled.",
            affected_count=1,
            amount_inr=row.earned_amount,
        )

    @staticmethod
    async def settle_owner_earnings(db: AsyncSession, owner_id: UUID) -> AdminActionResponse:
        rows = list(
            (
                await db.execute(
                    select(PlatformEarning).where(
                        PlatformEarning.owner_id == owner_id,
                        PlatformEarning.status == "accrued",
                    )
                )
            )
            .scalars()
            .all()
        )
        now = datetime.now(UTC)
        total = Decimal("0.00")
        for r in rows:
            r.status = "settled"
            r.settled_at = now
            total += r.earned_amount
        await db.commit()
        return AdminActionResponse(
            message=f"Settled {len(rows)} accrued platform earning(s).",
            affected_count=len(rows),
            amount_inr=total,
        )
