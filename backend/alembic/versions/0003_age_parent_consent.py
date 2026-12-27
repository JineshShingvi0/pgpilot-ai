"""Add age verification and parental Gmail consent tracking.

Revision ID: 0003_age_parent_consent
Revises: 0002_google_auth
Create Date: 2026-12-25
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0003_age_parent_consent"
down_revision: str | None = "0002_google_auth"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("date_of_birth", sa.Date(), nullable=True))
    op.add_column(
        "users",
        sa.Column("is_minor", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column(
        "users",
        sa.Column("age_verified", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column(
        "users",
        sa.Column(
            "consent_status",
            sa.String(length=32),
            server_default=sa.text("'not_required'"),
            nullable=False,
        ),
    )
    op.create_check_constraint(
        "ck_users_consent_status",
        "users",
        "consent_status IN ('not_required', 'pending_parent_consent', 'approved', 'rejected')",
    )

    op.create_table(
        "parental_consents",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("minor_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("parent_email", sa.String(length=255), nullable=False),
        sa.Column("parent_full_name", sa.String(length=120), nullable=True),
        sa.Column("parent_google_sub", sa.String(length=255), nullable=True),
        sa.Column("consent_token_hash", sa.String(length=64), nullable=False),
        sa.Column(
            "status",
            sa.String(length=20),
            server_default=sa.text("'pending'"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("responded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'approved', 'rejected', 'expired')",
            name="ck_parental_consents_status",
        ),
        sa.ForeignKeyConstraint(["minor_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("consent_token_hash"),
    )
    op.create_index(
        "idx_parental_consents_minor",
        "parental_consents",
        ["minor_user_id", "status"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("idx_parental_consents_minor", table_name="parental_consents")
    op.drop_table("parental_consents")
    op.drop_constraint("ck_users_consent_status", "users", type_="check")
    op.drop_column("users", "consent_status")
    op.drop_column("users", "age_verified")
    op.drop_column("users", "is_minor")
    op.drop_column("users", "date_of_birth")
