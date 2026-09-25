"""add investor_listings.is_rolling / is_impact (Opportunities overhaul)

Revision ID: d6e7f8a9b0c1
Revises: f7a8b9c0d1e2
Create Date: 2026-08-28

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "d6e7f8a9b0c1"
down_revision: Union[str, None] = "f7a8b9c0d1e2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "investor_listings",
        sa.Column("is_rolling", sa.Boolean(), nullable=True, server_default=sa.false()),
    )
    op.add_column(
        "investor_listings",
        sa.Column("is_impact", sa.Boolean(), nullable=True, server_default=sa.false()),
    )


def downgrade() -> None:
    op.drop_column("investor_listings", "is_impact")
    op.drop_column("investor_listings", "is_rolling")
