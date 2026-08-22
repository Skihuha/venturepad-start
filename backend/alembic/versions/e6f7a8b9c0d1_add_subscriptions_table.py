"""add subscriptions table (Market Intel V2 pricing)

Revision ID: e6f7a8b9c0d1
Revises: d5e6f7a8b9c0
Create Date: 2026-08-22

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "e6f7a8b9c0d1"
down_revision: Union[str, None] = "d5e6f7a8b9c0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "subscriptions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("product", sa.String(), nullable=False, server_default="market_intel_pro"),
        sa.Column("status", sa.String(), nullable=False, server_default="incomplete"),
        sa.Column("amount_usd", sa.Float(), nullable=False),
        sa.Column("interval", sa.String(), nullable=False, server_default="monthly"),
        sa.Column("paystack_authorization_code", sa.String(), nullable=True),
        sa.Column("paystack_customer_code", sa.String(), nullable=True),
        sa.Column("last_charge_reference", sa.String(), nullable=True),
        sa.Column("current_period_start", sa.DateTime(timezone=True), nullable=True),
        sa.Column("current_period_end", sa.DateTime(timezone=True), nullable=True),
        sa.Column("cancel_at_period_end", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
    )
    op.create_index("ix_subscriptions_user_product_status", "subscriptions", ["user_id", "product", "status"])


def downgrade() -> None:
    op.drop_index("ix_subscriptions_user_product_status", table_name="subscriptions")
    op.drop_table("subscriptions")
