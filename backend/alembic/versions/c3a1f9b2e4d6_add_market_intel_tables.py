"""add market intelligence tables (companies, deals) + related columns

Revision ID: c3a1f9b2e4d6
Revises: 0d7f5d74719b
Create Date: 2026-08-02

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "c3a1f9b2e4d6"
down_revision: Union[str, None] = "0d7f5d74719b"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "companies",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("description", sa.String(), nullable=True),
        sa.Column("website", sa.String(), nullable=True),
        sa.Column("logo_url", sa.String(), nullable=True),
        sa.Column("sectors", postgresql.JSONB(astext_type=sa.Text()), server_default=sa.text("'[]'::jsonb"), nullable=True),
        sa.Column("operating_countries", postgresql.JSONB(astext_type=sa.Text()), server_default=sa.text("'[]'::jsonb"), nullable=True),
        sa.Column("business_model", sa.String(), nullable=True),
        sa.Column("founded_year", sa.Integer(), nullable=True),
        sa.Column("employee_range", sa.String(), nullable=True),
        sa.Column("latest_stage", sa.String(), nullable=True),
        sa.Column("total_funding_usd", sa.Float(), server_default="0", nullable=True),
        sa.Column("status", sa.String(), server_default="operating", nullable=True),
        sa.Column("source_url", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_companies_name"), "companies", ["name"], unique=False)

    op.create_table(
        "deals",
        sa.Column("id", postgresql.UUID(as_uuid=True), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("amount_usd", sa.Float(), nullable=True),
        sa.Column("amount_display", sa.String(), nullable=True),
        sa.Column("currency", sa.String(), server_default="USD", nullable=True),
        sa.Column("stage", sa.String(), nullable=True),
        sa.Column("instrument", sa.String(), nullable=True),
        sa.Column("date_announced", sa.Date(), nullable=True),
        sa.Column("investor_names", postgresql.JSONB(astext_type=sa.Text()), server_default=sa.text("'[]'::jsonb"), nullable=True),
        sa.Column("matched_investor_listing_ids", postgresql.JSONB(astext_type=sa.Text()), server_default=sa.text("'[]'::jsonb"), nullable=True),
        sa.Column("source_url", sa.String(), nullable=True),
        sa.Column("source_name", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_deals_company_id"), "deals", ["company_id"], unique=False)
    op.create_index("ix_deals_company_date", "deals", ["company_id", "date_announced"], unique=False)
    op.create_index(op.f("ix_deals_date_announced"), "deals", ["date_announced"], unique=False)

    op.add_column("articles", sa.Column("deal_id", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column("articles", sa.Column("amount_usd", sa.Float(), nullable=True))
    op.create_foreign_key(
        "fk_articles_deal_id", "articles", "deals", ["deal_id"], ["id"], ondelete="SET NULL"
    )

    op.add_column("founder_icp_profiles", sa.Column("business_model", sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column("founder_icp_profiles", "business_model")

    op.drop_constraint("fk_articles_deal_id", "articles", type_="foreignkey")
    op.drop_column("articles", "amount_usd")
    op.drop_column("articles", "deal_id")

    op.drop_index(op.f("ix_deals_date_announced"), table_name="deals")
    op.drop_index("ix_deals_company_date", table_name="deals")
    op.drop_index(op.f("ix_deals_company_id"), table_name="deals")
    op.drop_table("deals")

    op.drop_index(op.f("ix_companies_name"), table_name="companies")
    op.drop_table("companies")
