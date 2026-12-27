"""Add owner UPI ID / QR image fields on properties and upi_submissions table.

Revision ID: 0005_upi_qr_payments
Revises: 0004_pg_discovery_requests
Create Date: 2026-12-25
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0005_upi_qr_payments"
down_revision: str | None = "0004_pg_discovery_requests"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("properties", sa.Column("upi_id", sa.String(length=120), nullable=True))
    op.add_column("properties", sa.Column("upi_qr_image", sa.Text(), nullable=True))

    op.create_table(
        "upi_submissions",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("ledger_entry_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("student_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("property_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("owner_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("amount", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("utr_number", sa.String(length=64), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column(
            "status",
            sa.String(length=20),
            server_default=sa.text("'pending'"),
            nullable=False,
        ),
        sa.Column("review_notes", sa.Text(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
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
        sa.CheckConstraint("amount > 0", name="ck_upi_submissions_positive_amount"),
        sa.CheckConstraint(
            "status IN ('pending', 'approved', 'rejected')",
            name="ck_upi_submissions_status",
        ),
        sa.ForeignKeyConstraint(["ledger_entry_id"], ["rent_ledger.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["property_id"], ["properties.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["student_id"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "idx_upi_submissions_owner_status",
        "upi_submissions",
        ["owner_id", "status", "created_at"],
    )
    op.create_index(
        "idx_upi_submissions_student",
        "upi_submissions",
        ["student_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("idx_upi_submissions_student", table_name="upi_submissions")
    op.drop_index("idx_upi_submissions_owner_status", table_name="upi_submissions")
    op.drop_table("upi_submissions")
    op.drop_column("properties", "upi_qr_image")
    op.drop_column("properties", "upi_id")
