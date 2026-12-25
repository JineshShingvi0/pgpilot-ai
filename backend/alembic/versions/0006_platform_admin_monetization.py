"""Add platform_config, platform_earnings, and admin role support.

Revision ID: 0006_platform_admin_monetization
Revises: 0005_upi_qr_payments
Create Date: 2026-12-25
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0006_platform_admin_monetization"
down_revision: str | None = "0005_upi_qr_payments"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint("ck_users_role", "users", type_="check")
    op.create_check_constraint(
        "ck_users_role",
        "users",
        "role IN ('owner', 'student', 'admin')",
    )

    op.create_table(
        "platform_config",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column(
            "rent_commission_percent",
            sa.Numeric(precision=5, scale=2),
            server_default=sa.text("2.50"),
            nullable=False,
        ),
        sa.Column(
            "move_in_booking_fee",
            sa.Numeric(precision=10, scale=2),
            server_default=sa.text("499.00"),
            nullable=False,
        ),
        sa.Column(
            "per_bed_saas_fee",
            sa.Numeric(precision=10, scale=2),
            server_default=sa.text("49.00"),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("id = 1", name="ck_platform_config_singleton"),
        sa.CheckConstraint(
            "rent_commission_percent >= 0 AND rent_commission_percent <= 30",
            name="ck_platform_config_commission_range",
        ),
        sa.CheckConstraint(
            "move_in_booking_fee >= 0", name="ck_platform_config_move_in_fee_nonneg"
        ),
        sa.CheckConstraint(
            "per_bed_saas_fee >= 0", name="ck_platform_config_saas_fee_nonneg"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.execute(
        """
        INSERT INTO platform_config (id, rent_commission_percent, move_in_booking_fee, per_bed_saas_fee)
        VALUES (1, 2.50, 499.00, 49.00)
        ON CONFLICT (id) DO NOTHING
        """
    )

    op.create_table(
        "platform_earnings",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("source_type", sa.String(length=32), nullable=False),
        sa.Column("owner_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("property_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("reference_id", sa.String(length=120), nullable=False),
        sa.Column("gross_amount", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column(
            "commission_rate",
            sa.Numeric(precision=5, scale=2),
            server_default=sa.text("0"),
            nullable=False,
        ),
        sa.Column("earned_amount", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("description", sa.String(length=255), nullable=False),
        sa.Column(
            "status",
            sa.String(length=20),
            server_default=sa.text("'accrued'"),
            nullable=False,
        ),
        sa.Column("settled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "source_type IN ('rent_commission', 'move_in_fee', 'saas_subscription')",
            name="ck_platform_earnings_source_type",
        ),
        sa.CheckConstraint("gross_amount >= 0", name="ck_platform_earnings_gross_nonneg"),
        sa.CheckConstraint("earned_amount >= 0", name="ck_platform_earnings_earned_nonneg"),
        sa.CheckConstraint("status IN ('accrued', 'settled')", name="ck_platform_earnings_status"),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["property_id"], ["properties.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "uq_platform_earnings_source_ref",
        "platform_earnings",
        ["source_type", "reference_id"],
        unique=True,
    )
    op.create_index(
        "idx_platform_earnings_owner_status",
        "platform_earnings",
        ["owner_id", "status", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("idx_platform_earnings_owner_status", table_name="platform_earnings")
    op.drop_index("uq_platform_earnings_source_ref", table_name="platform_earnings")
    op.drop_table("platform_earnings")
    op.drop_table("platform_config")
    op.drop_constraint("ck_users_role", "users", type_="check")
    op.create_check_constraint("ck_users_role", "users", "role IN ('owner', 'student')")
