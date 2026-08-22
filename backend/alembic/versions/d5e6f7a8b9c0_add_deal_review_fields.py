"""add deal reviewed_by/reviewed_at/rejection_reason + submission_status index (Market Intel V2 verification layer)

Revision ID: d5e6f7a8b9c0
Revises: b2c3d4e5f6a8
Create Date: 2026-08-22

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "d5e6f7a8b9c0"
down_revision: Union[str, None] = "b2c3d4e5f6a8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("deals", sa.Column("reviewed_by", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column("deals", sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("deals", sa.Column("rejection_reason", sa.Text(), nullable=True))
    op.create_index("ix_deals_submission_status", "deals", ["submission_status"])


def downgrade() -> None:
    op.drop_index("ix_deals_submission_status", table_name="deals")
    op.drop_column("deals", "rejection_reason")
    op.drop_column("deals", "reviewed_at")
    op.drop_column("deals", "reviewed_by")
