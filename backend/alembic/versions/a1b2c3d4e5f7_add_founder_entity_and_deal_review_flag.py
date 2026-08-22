"""add founder/company_founder entities + deal needs_review flag (Market Intel V1)

Revision ID: a1b2c3d4e5f7
Revises: c4d5e6f7a8b9
Create Date: 2026-08-22

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "a1b2c3d4e5f7"
down_revision: Union[str, None] = "c4d5e6f7a8b9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("deals", sa.Column("needs_review", sa.Boolean(), server_default="false", nullable=True))

    op.create_table(
        "founders",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("full_name", sa.String(), nullable=False),
        sa.Column("linkedin_url", sa.String(), nullable=True),
        sa.Column("current_role", sa.String(), nullable=True),
        sa.Column("source_url", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_founders_linkedin_url"), "founders", ["linkedin_url"], unique=False)

    op.create_table(
        "company_founders",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("founder_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("role", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_company_founders_company_id"), "company_founders", ["company_id"], unique=False)
    op.create_index(op.f("ix_company_founders_founder_id"), "company_founders", ["founder_id"], unique=False)
    op.create_index(
        "ix_company_founders_company_founder", "company_founders", ["company_id", "founder_id"], unique=True
    )


def downgrade() -> None:
    op.drop_index("ix_company_founders_company_founder", table_name="company_founders")
    op.drop_index(op.f("ix_company_founders_founder_id"), table_name="company_founders")
    op.drop_index(op.f("ix_company_founders_company_id"), table_name="company_founders")
    op.drop_table("company_founders")

    op.drop_index(op.f("ix_founders_linkedin_url"), table_name="founders")
    op.drop_table("founders")

    op.drop_column("deals", "needs_review")
