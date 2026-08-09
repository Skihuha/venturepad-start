"""add investor_listings.is_ai_generated / eligibility_criteria

Revision ID: d4e5f6a7b8c9
Revises: c3a1f9b2e4d6
Create Date: 2026-08-03

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "d4e5f6a7b8c9"
down_revision: Union[str, None] = "c3a1f9b2e4d6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "investor_listings",
        sa.Column("is_ai_generated", sa.Boolean(), server_default=sa.text("false"), nullable=True),
    )
    op.add_column(
        "investor_listings",
        sa.Column("eligibility_criteria", sa.String(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("investor_listings", "eligibility_criteria")
    op.drop_column("investor_listings", "is_ai_generated")
