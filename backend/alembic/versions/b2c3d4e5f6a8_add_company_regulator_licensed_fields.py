"""add company regulator_licensed + regulator_country (Market Intel Layer C)

Revision ID: b2c3d4e5f6a8
Revises: a1b2c3d4e5f7
Create Date: 2026-08-22

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "b2c3d4e5f6a8"
down_revision: Union[str, None] = "a1b2c3d4e5f7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("companies", sa.Column("regulator_licensed", sa.Boolean(), server_default="false", nullable=True))
    op.add_column("companies", sa.Column("regulator_country", sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column("companies", "regulator_country")
    op.drop_column("companies", "regulator_licensed")
