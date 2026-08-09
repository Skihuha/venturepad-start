"""add deals.corroborating_sources / self-reporting fields

Revision ID: e5f6a7b8c9d0
Revises: d4e5f6a7b8c9
Create Date: 2026-08-03

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "e5f6a7b8c9d0"
down_revision: Union[str, None] = "d4e5f6a7b8c9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "deals",
        sa.Column("corroborating_sources", postgresql.JSONB(astext_type=sa.Text()), server_default=sa.text("'[]'::jsonb"), nullable=True),
    )
    op.add_column("deals", sa.Column("is_self_reported", sa.Boolean(), server_default=sa.text("false"), nullable=True))
    op.add_column("deals", sa.Column("submission_status", sa.String(), server_default="scraped", nullable=True))
    op.add_column("deals", sa.Column("submitted_by_user_id", postgresql.UUID(as_uuid=True), nullable=True))


def downgrade() -> None:
    op.drop_column("deals", "submitted_by_user_id")
    op.drop_column("deals", "submission_status")
    op.drop_column("deals", "is_self_reported")
    op.drop_column("deals", "corroborating_sources")
