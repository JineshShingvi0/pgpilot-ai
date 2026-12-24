"""Initial PGPilot AI PostgreSQL schema.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-24
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0001_initial_schema"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS pgcrypto;")
    op.execute("CREATE SEQUENCE IF NOT EXISTS payment_receipt_seq START 1;")

    op.create_table(
        "users",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("full_name", sa.String(length=120), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("phone", sa.String(length=20), nullable=False),
        sa.Column("password_hash", sa.Text(), nullable=False),
        sa.Column("role", sa.String(length=20), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("role IN ('owner', 'student')", name="ck_users_role"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("email"),
        sa.UniqueConstraint("phone"),
    )
    op.create_index("idx_users_role_active", "users", ["role", "is_active"], unique=False)
    op.create_index(op.f("ix_users_email"), "users", ["email"], unique=True)
    op.create_index(op.f("ix_users_phone"), "users", ["phone"], unique=True)

    op.create_table(
        "properties",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("owner_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("address_line", sa.Text(), nullable=False),
        sa.Column("area", sa.String(length=100), nullable=False),
        sa.Column("city", sa.String(length=100), nullable=False),
        sa.Column("state", sa.String(length=100), nullable=False),
        sa.Column("pincode", sa.String(length=12), nullable=False),
        sa.Column("gender_type", sa.String(length=16), nullable=False),
        sa.Column("amenities", postgresql.JSONB(astext_type=sa.Text()), server_default=sa.text("'[]'::jsonb"), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("gender_type IN ('male', 'female', 'coed')", name="ck_properties_gender"),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("idx_properties_owner_area", "properties", ["owner_id", "area", "is_active"], unique=False)

    op.create_table(
        "rooms",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("property_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("room_number", sa.String(length=30), nullable=False),
        sa.Column("floor", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("room_type", sa.String(length=20), nullable=False),
        sa.Column("base_monthly_rent", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("room_type IN ('single', 'double', 'triple', 'dorm')", name="ck_rooms_type"),
        sa.CheckConstraint("base_monthly_rent > 0", name="ck_rooms_positive_rent"),
        sa.ForeignKeyConstraint(["property_id"], ["properties.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("property_id", "room_number", name="uq_rooms_property_number"),
    )
    op.create_index("idx_rooms_property", "rooms", ["property_id"], unique=False)

    op.create_table(
        "beds",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("room_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("bed_label", sa.String(length=20), nullable=False),
        sa.Column("status", sa.String(length=20), server_default=sa.text("'vacant'"), nullable=False),
        sa.Column("monthly_rent_override", sa.Numeric(precision=12, scale=2), nullable=True),
        sa.Column("status_changed_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("status IN ('vacant', 'occupied', 'reserved', 'maintenance')", name="ck_beds_status"),
        sa.CheckConstraint("monthly_rent_override IS NULL OR monthly_rent_override > 0", name="ck_beds_positive_override_rent"),
        sa.ForeignKeyConstraint(["room_id"], ["rooms.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("room_id", "bed_label", name="uq_beds_room_label"),
    )
    op.create_index("idx_beds_room_status", "beds", ["room_id", "status"], unique=False)

    op.create_table(
        "tenancies",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("student_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("property_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("room_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("bed_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("status", sa.String(length=20), server_default=sa.text("'active'"), nullable=False),
        sa.Column("move_in_date", sa.Date(), nullable=False),
        sa.Column("expected_move_out_date", sa.Date(), nullable=True),
        sa.Column("actual_move_out_date", sa.Date(), nullable=True),
        sa.Column("monthly_rent", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("security_deposit_amount", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("deposit_status", sa.String(length=24), server_default=sa.text("'pending'"), nullable=False),
        sa.Column("billing_cycle_day", sa.SmallInteger(), server_default=sa.text("5"), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("status IN ('active', 'notice_period', 'moved_out', 'cancelled')", name="ck_tenancies_status"),
        sa.CheckConstraint("monthly_rent > 0", name="ck_tenancies_positive_rent"),
        sa.CheckConstraint("security_deposit_amount >= 0", name="ck_tenancies_nonneg_deposit"),
        sa.CheckConstraint("deposit_status IN ('pending', 'paid', 'partially_refunded', 'refunded', 'forfeited')", name="ck_tenancies_deposit_status"),
        sa.CheckConstraint("billing_cycle_day BETWEEN 1 AND 28", name="ck_tenancies_billing_day"),
        sa.ForeignKeyConstraint(["bed_id"], ["beds.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["property_id"], ["properties.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["room_id"], ["rooms.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["student_id"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("uq_tenancies_active_bed", "tenancies", ["bed_id"], unique=True, postgresql_where=sa.text("status IN ('active', 'notice_period')"))
    op.create_index("uq_tenancies_active_student", "tenancies", ["student_id"], unique=True, postgresql_where=sa.text("status IN ('active', 'notice_period')"))
    op.create_index("idx_tenancies_property_status", "tenancies", ["property_id", "status", "expected_move_out_date"], unique=False)
    op.create_index("idx_tenancies_student_status", "tenancies", ["student_id", "status"], unique=False)

    op.create_table(
        "move_out_settlements",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("tenancy_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("settled_by_owner_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("security_deposit_held", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("unpaid_rent_deduction", sa.Numeric(precision=12, scale=2), server_default=sa.text("0"), nullable=False),
        sa.Column("damage_deduction", sa.Numeric(precision=12, scale=2), server_default=sa.text("0"), nullable=False),
        sa.Column("other_deductions", sa.Numeric(precision=12, scale=2), server_default=sa.text("0"), nullable=False),
        sa.Column("net_refundable_amount", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("deduction_notes", sa.Text(), nullable=True),
        sa.Column("settlement_status", sa.String(length=20), nullable=False),
        sa.Column("settled_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("damage_deduction >= 0", name="ck_settlement_nonneg_damage"),
        sa.CheckConstraint("other_deductions >= 0", name="ck_settlement_nonneg_other"),
        sa.CheckConstraint("settlement_status IN ('finalized', 'refunded')", name="ck_settlement_status"),
        sa.ForeignKeyConstraint(["settled_by_owner_id"], ["users.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["tenancy_id"], ["tenancies.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("tenancy_id"),
    )

    op.create_table(
        "rent_ledger",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("tenancy_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("student_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("property_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("charge_type", sa.String(length=24), nullable=False),
        sa.Column("billing_month", sa.Date(), nullable=True),
        sa.Column("amount_due", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("amount_paid", sa.Numeric(precision=12, scale=2), server_default=sa.text("0"), nullable=False),
        sa.Column("due_date", sa.Date(), nullable=False),
        sa.Column("status", sa.String(length=20), server_default=sa.text("'pending'"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("charge_type IN ('rent', 'security_deposit', 'other')", name="ck_rent_ledger_charge_type"),
        sa.CheckConstraint("amount_due > 0", name="ck_rent_ledger_positive_due"),
        sa.CheckConstraint("amount_paid >= 0 AND amount_paid <= amount_due", name="ck_rent_ledger_valid_paid"),
        sa.CheckConstraint("status IN ('pending', 'partial', 'paid', 'overdue', 'waived')", name="ck_rent_ledger_status"),
        sa.ForeignKeyConstraint(["property_id"], ["properties.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["student_id"], ["users.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["tenancy_id"], ["tenancies.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("uq_rent_ledger_monthly_rent", "rent_ledger", ["tenancy_id", "billing_month", "charge_type"], unique=True, postgresql_where=sa.text("charge_type = 'rent'"))
    op.create_index("idx_rent_ledger_property_month_status", "rent_ledger", ["property_id", "billing_month", "status"], unique=False)
    op.create_index("idx_rent_ledger_student_status", "rent_ledger", ["student_id", "status", "due_date"], unique=False)

    op.create_table(
        "payment_orders",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("ledger_entry_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("student_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("gateway", sa.String(length=24), server_default=sa.text("'razorpay'"), nullable=False),
        sa.Column("gateway_order_id", sa.String(length=128), nullable=False),
        sa.Column("idempotency_key", sa.String(length=128), nullable=False),
        sa.Column("amount", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("amount_paise", sa.BigInteger(), nullable=False),
        sa.Column("currency", sa.String(length=8), server_default=sa.text("'INR'"), nullable=False),
        sa.Column("status", sa.String(length=24), server_default=sa.text("'created'"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("amount > 0", name="ck_payment_orders_positive_amount"),
        sa.CheckConstraint("amount_paise > 0", name="ck_payment_orders_positive_paise"),
        sa.CheckConstraint("status IN ('created', 'attempted', 'paid', 'failed', 'expired')", name="ck_payment_orders_status"),
        sa.ForeignKeyConstraint(["ledger_entry_id"], ["rent_ledger.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["student_id"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("gateway_order_id"),
        sa.UniqueConstraint("idempotency_key"),
    )
    op.create_index("idx_payment_orders_ledger", "payment_orders", ["ledger_entry_id"], unique=False)

    op.create_table(
        "payments",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("ledger_entry_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("payment_order_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("student_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("property_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("amount", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("payment_method", sa.String(length=24), nullable=False),
        sa.Column("gateway_payment_id", sa.String(length=128), nullable=True),
        sa.Column("reference_number", sa.String(length=128), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("paid_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("amount > 0", name="ck_payments_positive_amount"),
        sa.CheckConstraint("payment_method IN ('razorpay', 'stripe', 'upi_manual', 'cash', 'bank_transfer')", name="ck_payments_method"),
        sa.CheckConstraint("status IN ('captured', 'failed', 'refunded')", name="ck_payments_status"),
        sa.ForeignKeyConstraint(["ledger_entry_id"], ["rent_ledger.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["payment_order_id"], ["payment_orders.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["property_id"], ["properties.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["student_id"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("gateway_payment_id"),
    )
    op.create_index("idx_payments_property_paid_at", "payments", ["property_id", "paid_at"], unique=False)
    op.create_index("idx_payments_student", "payments", ["student_id"], unique=False)

    op.create_table(
        "payment_receipts",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("payment_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("receipt_number", sa.String(length=40), nullable=False),
        sa.Column("receipt_snapshot", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("issued_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["payment_id"], ["payments.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("payment_id"),
        sa.UniqueConstraint("receipt_number"),
    )

    op.create_table(
        "webhook_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("provider", sa.String(length=24), nullable=False),
        sa.Column("gateway_event_id", sa.String(length=128), nullable=False),
        sa.Column("event_type", sa.String(length=64), nullable=False),
        sa.Column("payload", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("processed_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("provider", "gateway_event_id", name="uq_webhook_provider_event"),
    )

    op.create_table(
        "complaints",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("property_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("room_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("bed_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("student_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("tenancy_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("category", sa.String(length=24), nullable=False),
        sa.Column("priority", sa.String(length=16), server_default=sa.text("'medium'"), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=20), server_default=sa.text("'open'"), nullable=False),
        sa.Column("assigned_to_name", sa.String(length=120), nullable=True),
        sa.Column("assigned_to_phone", sa.String(length=20), nullable=True),
        sa.Column("resolution_notes", sa.Text(), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("category IN ('plumbing','electrical','wifi','cleaning','furniture','appliance','security','other')", name="ck_complaints_category"),
        sa.CheckConstraint("priority IN ('low', 'medium', 'high', 'urgent')", name="ck_complaints_priority"),
        sa.CheckConstraint("status IN ('open', 'in_progress', 'resolved')", name="ck_complaints_status"),
        sa.ForeignKeyConstraint(["bed_id"], ["beds.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["property_id"], ["properties.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["room_id"], ["rooms.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["student_id"], ["users.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["tenancy_id"], ["tenancies.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("idx_complaints_property_status", "complaints", ["property_id", "status", "created_at"], unique=False)
    op.create_index("idx_complaints_room_created", "complaints", ["room_id", "created_at"], unique=False)
    op.create_index("idx_complaints_student", "complaints", ["student_id", "created_at"], unique=False)

    op.create_table(
        "risk_alerts",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("owner_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("property_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("risk_type", sa.String(length=20), nullable=False),
        sa.Column("score", sa.SmallInteger(), nullable=False),
        sa.Column("urgency", sa.String(length=16), nullable=False),
        sa.Column("entity_type", sa.String(length=24), nullable=False),
        sa.Column("entity_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("fingerprint", sa.String(length=128), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("recommended_action", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=20), server_default=sa.text("'active'"), nullable=False),
        sa.Column("detected_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("risk_type IN ('vacancy', 'payment', 'maintenance')", name="ck_risk_alerts_type"),
        sa.CheckConstraint("score BETWEEN 0 AND 100", name="ck_risk_alerts_score"),
        sa.CheckConstraint("urgency IN ('low', 'medium', 'high', 'critical')", name="ck_risk_alerts_urgency"),
        sa.CheckConstraint("status IN ('active', 'acknowledged', 'resolved')", name="ck_risk_alerts_status"),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["property_id"], ["properties.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("uq_risk_alerts_open_fingerprint", "risk_alerts", ["owner_id", "fingerprint"], unique=True, postgresql_where=sa.text("status IN ('active', 'acknowledged')"))
    op.create_index("idx_risk_alerts_owner_status_urgency", "risk_alerts", ["owner_id", "status", "urgency", "score"], unique=False)

    op.create_table(
        "weekly_reports",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("owner_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("week_start", sa.Date(), nullable=False),
        sa.Column("week_end", sa.Date(), nullable=False),
        sa.Column("summary_json", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("executive_summary", sa.Text(), nullable=False),
        sa.Column("generated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("owner_id", "week_start", name="uq_weekly_reports_owner_week"),
    )

    op.create_table(
        "ai_query_logs",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("owner_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("question", sa.Text(), nullable=False),
        sa.Column("queries_executed", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("answer", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("idx_ai_query_logs_owner_created", "ai_query_logs", ["owner_id", "created_at"], unique=False)


def downgrade() -> None:
    op.drop_table("ai_query_logs")
    op.drop_table("weekly_reports")
    op.drop_table("risk_alerts")
    op.drop_table("complaints")
    op.drop_table("webhook_events")
    op.drop_table("payment_receipts")
    op.drop_table("payments")
    op.drop_table("payment_orders")
    op.drop_table("rent_ledger")
    op.drop_table("move_out_settlements")
    op.drop_table("tenancies")
    op.drop_table("beds")
    op.drop_table("rooms")
    op.drop_table("properties")
    op.drop_table("users")
    op.execute("DROP SEQUENCE IF EXISTS payment_receipt_seq;")
