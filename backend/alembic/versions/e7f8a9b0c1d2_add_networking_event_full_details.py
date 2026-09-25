"""add networking_events full-detail columns (Firecrawl events overhaul)

Revision ID: e7f8a9b0c1d2
Revises: d6e7f8a9b0c1
Create Date: 2026-08-28

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "e7f8a9b0c1d2"
down_revision: Union[str, None] = "d6e7f8a9b0c1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("networking_events", sa.Column("event_date", sa.Date(), nullable=True))
    op.add_column("networking_events", sa.Column("event_end_date", sa.Date(), nullable=True))
    op.add_column("networking_events", sa.Column("registration_deadline", sa.Date(), nullable=True))
    op.add_column("networking_events", sa.Column("description", sa.Text(), nullable=True))
    op.add_column("networking_events", sa.Column("venue", sa.String(), nullable=True))
    op.add_column("networking_events", sa.Column("is_virtual", sa.Boolean(), nullable=True, server_default=sa.false()))
    op.add_column("networking_events", sa.Column("organizer", sa.String(), nullable=True))
    op.add_column("networking_events", sa.Column("speakers", postgresql.JSONB(astext_type=sa.Text()), nullable=True, server_default=sa.text("'[]'::jsonb")))
    op.add_column("networking_events", sa.Column("price_display", sa.String(), nullable=True))
    op.add_column("networking_events", sa.Column("source_platform", sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column("networking_events", "source_platform")
    op.drop_column("networking_events", "price_display")
    op.drop_column("networking_events", "speakers")
    op.drop_column("networking_events", "organizer")
    op.drop_column("networking_events", "is_virtual")
    op.drop_column("networking_events", "venue")
    op.drop_column("networking_events", "description")
    op.drop_column("networking_events", "registration_deadline")
    op.drop_column("networking_events", "event_end_date")
    op.drop_column("networking_events", "event_date")
