"""add founder_profiles classification fields for investor matching

Revision ID: f1a2b3c4d5e6
Revises: e5f6a7b8c9d0
Create Date: 2026-08-08

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "f1a2b3c4d5e6"
down_revision: Union[str, None] = "e5f6a7b8c9d0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("founder_profiles", sa.Column("sub_vertical", sa.String(), nullable=True))
    op.add_column("founder_profiles", sa.Column("business_model", sa.String(), nullable=True))
    op.add_column("founder_profiles", sa.Column("target_customer_segment", sa.String(), nullable=True))
    op.add_column("founder_profiles", sa.Column("monthly_revenue_range", sa.String(), nullable=True))
    op.add_column("founder_profiles", sa.Column("funding_raised_range", sa.String(), nullable=True))
    op.add_column(
        "founder_profiles",
        sa.Column("operating_countries", postgresql.JSONB(astext_type=sa.Text()), server_default=sa.text("'[]'::jsonb"), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("founder_profiles", "operating_countries")
    op.drop_column("founder_profiles", "funding_raised_range")
    op.drop_column("founder_profiles", "monthly_revenue_range")
    op.drop_column("founder_profiles", "target_customer_segment")
    op.drop_column("founder_profiles", "business_model")
    op.drop_column("founder_profiles", "sub_vertical")
