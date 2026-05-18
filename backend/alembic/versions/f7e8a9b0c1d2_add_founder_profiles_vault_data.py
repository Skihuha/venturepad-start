"""add founder_profiles.vault_data

Revision ID: f7e8a9b0c1d2
Revises: bd38570bc7b2
Create Date: 2026-04-19

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "f7e8a9b0c1d2"
down_revision: Union[str, None] = "bd38570bc7b2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "founder_profiles",
        sa.Column(
            "vault_data",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=True,
        ),
    )


def downgrade() -> None:
    op.drop_column("founder_profiles", "vault_data")
