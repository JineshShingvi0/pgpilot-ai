"""Add property deposit/rent-due metadata, room occupancy, pg_requests, and sandbox payment method.

Revision ID: 0004_pg_discovery_requests
Revises: 0003_age_parent_consent
Create Date: 2026-12-25
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0004_pg_discovery_requests"
down_revision: str | None = "0003_age_parent_consent"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "properties",
        sa.Column(
            "default_security_deposit",
            sa.Numeric(precision=12, scale=2),
            server_default=sa.text("0"),
            nullable=False,
        ),
    )
    op.add_column(
        "properties",
        sa.Column(
            "rent_due_day",
            sa.SmallInteger(),
            server_default=sa.text("5"),
            nullable=False,
        ),
    )
    op.create_check_constraint(
        "ck_properties_nonneg_deposit",
        "properties",
        "default_security_deposit >= 0",
    )
    op.create_check_constraint(
        "ck_properties_rent_due_day",
        "properties",
        "rent_due_day BETWEEN 1 AND 28",
    )

    op.add_column(
        "rooms",
        sa.Column(
            "max_occupancy",
            sa.SmallInteger(),
            server_default=sa.text("1"),
            nullable=False,
        ),
    )
    op.execute(
        """
        UPDATE rooms SET max_occupancy = CASE
            WHEN room_type = 'single' THEN 1
            WHEN room_type = 'double' THEN 2
            WHEN room_type = 'triple' THEN 3
            ELSE 4
        END
        """
    )
    op.create_check_constraint(
        "ck_rooms_max_occupancy",
        "rooms",
        "max_occupancy BETWEEN 1 AND 12",
    )

    op.drop_constraint("ck_payments_method", "payments", type_="check")
    op.create_check_constraint(
        "ck_payments_method",
        "payments",
        "payment_method IN ('razorpay', 'sandbox', 'stripe', 'upi_manual', 'cash', 'bank_transfer')",
    )

    op.create_table(
        "pg_requests",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("student_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("property_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("owner_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("preferred_room_type", sa.String(length=20), nullable=False),
        sa.Column("preferred_move_in_date", sa.Date(), nullable=False),
        sa.Column(
            "occupants_count",
            sa.SmallInteger(),
            server_default=sa.text("1"),
            nullable=False,
        ),
        sa.Column("student_notes", sa.Text(), nullable=True),
        sa.Column(
            "status",
            sa.String(length=20),
            server_default=sa.text("'pending'"),
            nullable=False,
        ),
        sa.Column("owner_response_note", sa.Text(), nullable=True),
        sa.Column("responded_at", sa.DateTime(timezone=True), nullable=True),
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
        sa.CheckConstraint(
            "preferred_room_type IN ('single', 'double', 'triple', 'dorm')",
            name="ck_pg_requests_room_type",
        ),
        sa.CheckConstraint("occupants_count BETWEEN 1 AND 6", name="ck_pg_requests_occupants"),
        sa.CheckConstraint(
            "status IN ('pending', 'approved', 'rejected', 'cancelled')",
            name="ck_pg_requests_status",
        ),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["property_id"], ["properties.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["student_id"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "uq_pg_requests_student_property_pending",
        "pg_requests",
        ["student_id", "property_id"],
        unique=True,
        postgresql_where=sa.text("status = 'pending'"),
    )
    op.create_index(
        "idx_pg_requests_owner_status",
        "pg_requests",
        ["owner_id", "status", "created_at"],
    )
    op.create_index(
        "idx_pg_requests_student_status",
        "pg_requests",
        ["student_id", "status", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("idx_pg_requests_student_status", table_name="pg_requests")
    op.drop_index("idx_pg_requests_owner_status", table_name="pg_requests")
    op.drop_index("uq_pg_requests_student_property_pending", table_name="pg_requests")
    op.drop_table("pg_requests")

    op.drop_constraint("ck_payments_method", "payments", type_="check")
    op.create_check_constraint(
        "ck_payments_method",
        "payments",
        "payment_method IN ('razorpay', 'stripe', 'upi_manual', 'cash', 'bank_transfer')",
    )

    op.drop_constraint("ck_rooms_max_occupancy", "rooms", type_="check")
    op.drop_column("rooms", "max_occupancy")

    op.drop_constraint("ck_properties_rent_due_day", "properties", type_="check")
    op.drop_constraint("ck_properties_nonneg_deposit", "properties", type_="check")
    op.drop_column("properties", "rent_due_day")
    op.drop_column("properties", "default_security_deposit")
