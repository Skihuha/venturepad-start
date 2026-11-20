"""add canonical v2.0 intelligence network tables and events registry

Revision ID: a1b2c3d4e5f6
Revises: e7f8a9b0c1d2
Create Date: 2026-11-20

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "a1b2c3d4e5f6"
down_revision: Union[str, None] = "e7f8a9b0c1d2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Entities
    op.create_table(
        "investor_orgs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("legal_name", sa.String(), nullable=True),
        sa.Column("org_type", sa.String(), nullable=False),
        sa.Column("website", sa.String(), nullable=True),
        sa.Column("hq_country", sa.String(), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("legacy_listing_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("visibility", sa.String(), server_default="discoverable", nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
    )
    op.create_index("ix_investor_orgs_name", "investor_orgs", ["name"])

    op.create_table(
        "funds",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("investor_org_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("investor_orgs.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("vintage", sa.Integer(), nullable=True),
        sa.Column("target_size_original", sa.Float(), nullable=True),
        sa.Column("reported_size_usd", sa.Float(), nullable=True),
        sa.Column("currency_original", sa.String(), server_default="USD"),
        sa.Column("first_close_date", sa.Date(), nullable=True),
        sa.Column("final_close_date", sa.Date(), nullable=True),
        sa.Column("investment_period_start", sa.Date(), nullable=True),
        sa.Column("investment_period_end", sa.Date(), nullable=True),
        sa.Column("domicile", sa.String(), nullable=True),
        sa.Column("strategy", sa.String(), nullable=True),
        sa.Column("status", sa.String(), server_default="active"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
    )
    op.create_index("ix_funds_investor_org", "funds", ["investor_org_id"])

    op.create_table(
        "investor_people",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("full_name", sa.String(), nullable=False),
        sa.Column("founder_origin", sa.String(), nullable=True),
        sa.Column("linkedin_url", sa.String(), nullable=True),
        sa.Column("email", sa.String(), nullable=True),
        sa.Column("is_angel", sa.Boolean(), server_default=sa.false()),
        sa.Column("bio", sa.Text(), nullable=True),
        sa.Column("visibility", sa.String(), server_default="discoverable", nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
    )

    op.create_table(
        "person_affiliations",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("person_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("investor_people.id", ondelete="CASCADE"), nullable=False),
        sa.Column("investor_org_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("investor_orgs.id", ondelete="CASCADE"), nullable=False),
        sa.Column("role_title", sa.String(), nullable=True),
        sa.Column("valid_from", sa.Date(), nullable=True),
        sa.Column("valid_to", sa.Date(), nullable=True),
        sa.Column("is_current", sa.Boolean(), server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
    )

    op.create_table(
        "company_operating_markets",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("country", sa.String(), nullable=False),
        sa.Column("is_primary", sa.Boolean(), server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
        sa.UniqueConstraint("company_id", "country", name="uq_company_operating_country"),
    )

    # 2. Spine Tables
    op.create_table(
        "funding_rounds",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("company_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("round_label", sa.String(), nullable=False),
        sa.Column("stage", sa.String(), nullable=False),
        sa.Column("event_date", sa.Date(), nullable=True),
        sa.Column("date_precision", sa.String(), server_default="day"),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("captured_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
        sa.Column("known_from", sa.DateTime(timezone=True), server_default=sa.text("now()")),
        sa.Column("known_to", sa.DateTime(timezone=True), nullable=True),
        sa.Column("amount_original", sa.Float(), nullable=True),
        sa.Column("currency_original", sa.String(), server_default="USD"),
        sa.Column("amount_usd", sa.Float(), nullable=True),
        sa.Column("amount_type", sa.String(), server_default="announced"),
        sa.Column("fx_rate", sa.Float(), nullable=True),
        sa.Column("fx_source", sa.String(), nullable=True),
        sa.Column("fx_rate_date", sa.Date(), nullable=True),
        sa.Column("disclosure_status", sa.String(), server_default="disclosed"),
        sa.Column("dedupe_key", sa.String(), unique=True, nullable=True),
        sa.Column("status", sa.String(), server_default="verified"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
    )
    op.create_index("ix_funding_rounds_company", "funding_rounds", ["company_id"])
    op.create_index("ix_funding_rounds_event_date", "funding_rounds", ["event_date"])

    op.create_table(
        "instruments",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("round_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("funding_rounds.id", ondelete="CASCADE"), nullable=False),
        sa.Column("instrument_type", sa.String(), nullable=False),
        sa.Column("instrument_status", sa.String(), server_default="active"),
        sa.Column("instrument_sequence", sa.Integer(), server_default="1"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
        sa.UniqueConstraint("round_id", "instrument_sequence", name="uq_round_instrument_sequence"),
    )

    op.create_table(
        "investment_tickets",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("round_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("funding_rounds.id", ondelete="CASCADE"), nullable=False),
        sa.Column("instrument_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("instruments.id", ondelete="CASCADE"), nullable=False),
        sa.Column("investor_org_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("investor_orgs.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("fund_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("funds.id", ondelete="SET NULL"), nullable=True),
        sa.Column("investor_person_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("investor_people.id", ondelete="SET NULL"), nullable=True),
        sa.Column("role", sa.String(), server_default="unknown"),
        sa.Column("is_follow_on", sa.Boolean(), server_default=sa.false()),
        sa.Column("ticket_sequence", sa.Integer(), server_default="1"),
        sa.Column("amount_original", sa.Float(), nullable=True),
        sa.Column("currency_original", sa.String(), server_default="USD"),
        sa.Column("amount_usd", sa.Float(), nullable=True),
        sa.Column("amount_type", sa.String(), server_default="committed"),
        sa.Column("disclosure_status", sa.String(), server_default="disclosed"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
        sa.UniqueConstraint("round_id", "instrument_id", "investor_org_id", "ticket_sequence", name="uq_ticket_identity"),
    )

    # 3. Instrument Subtype Tables
    op.create_table(
        "instrument_safes",
        sa.Column("instrument_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("instruments.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("safe_form", sa.String(), server_default="post_money"),
        sa.Column("valuation_cap_original", sa.Float(), nullable=True),
        sa.Column("valuation_cap_usd", sa.Float(), nullable=True),
        sa.Column("cap_currency", sa.String(), server_default="USD"),
        sa.Column("cap_basis", sa.String(), server_default="post"),
        sa.Column("discount_pct", sa.Float(), nullable=True),
        sa.Column("mfn_flag", sa.Boolean(), server_default=sa.false()),
        sa.Column("pro_rata_right_flag", sa.Boolean(), server_default=sa.false()),
    )

    op.create_table(
        "instrument_convertible_notes",
        sa.Column("instrument_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("instruments.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("principal_original", sa.Float(), nullable=True),
        sa.Column("principal_usd", sa.Float(), nullable=True),
        sa.Column("interest_rate_pct", sa.Float(), nullable=True),
        sa.Column("interest_basis", sa.String(), server_default="simple"),
        sa.Column("maturity_date", sa.Date(), nullable=True),
        sa.Column("discount_pct", sa.Float(), nullable=True),
        sa.Column("valuation_cap_usd", sa.Float(), nullable=True),
        sa.Column("cap_basis", sa.String(), server_default="post"),
        sa.Column("qualified_financing_threshold_usd", sa.Float(), nullable=True),
        sa.Column("secured_flag", sa.Boolean(), server_default=sa.false()),
    )

    op.create_table(
        "instrument_priced_equities",
        sa.Column("instrument_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("instruments.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("security_class", sa.String(), nullable=True),
        sa.Column("series_label", sa.String(), nullable=True),
        sa.Column("pre_money_usd", sa.Float(), nullable=True),
        sa.Column("post_money_usd", sa.Float(), nullable=True),
        sa.Column("price_per_share", sa.Float(), nullable=True),
        sa.Column("shares_issued", sa.Float(), nullable=True),
        sa.Column("option_pool_increase_pct", sa.Float(), nullable=True),
        sa.Column("valuation_basis", sa.String(), server_default="fully_diluted"),
    )

    op.create_table(
        "instrument_grants",
        sa.Column("instrument_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("instruments.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("grant_programme_name", sa.String(), nullable=True),
        sa.Column("funder_org_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("investor_orgs.id", ondelete="SET NULL"), nullable=True),
        sa.Column("purpose", sa.Text(), nullable=True),
        sa.Column("duration_months", sa.Integer(), nullable=True),
        sa.Column("matching_funds_required", sa.Boolean(), server_default=sa.false()),
        sa.Column("match_amount_usd", sa.Float(), nullable=True),
        sa.Column("repayment_condition", sa.String(), server_default="none"),
        sa.Column("equity_claim", sa.String(), server_default="unknown"),
    )

    op.create_table(
        "instrument_venture_debts",
        sa.Column("instrument_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("instruments.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("principal_usd", sa.Float(), nullable=True),
        sa.Column("interest_rate_pct", sa.Float(), nullable=True),
        sa.Column("rate_type", sa.String(), server_default="fixed"),
        sa.Column("benchmark", sa.String(), nullable=True),
        sa.Column("upfront_fee_pct", sa.Float(), nullable=True),
        sa.Column("tenor_months", sa.Integer(), nullable=True),
        sa.Column("interest_only_months", sa.Integer(), nullable=True),
        sa.Column("collateral_summary", sa.Text(), nullable=True),
        sa.Column("warrant_attached_flag", sa.Boolean(), server_default=sa.false()),
    )

    # 4. Evidence & Provenance
    op.create_table(
        "source_captures",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("source_url", sa.String(), nullable=False),
        sa.Column("domain", sa.String(), nullable=False),
        sa.Column("content_hash", sa.String(), nullable=False),
        sa.Column("cluster_hash", sa.String(), nullable=True),
        sa.Column("extracted_text_snippet", sa.Text(), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("captured_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
        sa.Column("llm_provider", sa.String(), nullable=True),
        sa.Column("llm_model", sa.String(), nullable=True),
        sa.Column("prompt_version", sa.String(), nullable=True),
    )

    op.create_table(
        "field_provenance",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("entity_table", sa.String(), nullable=False),
        sa.Column("entity_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("field_name", sa.String(), nullable=False),
        sa.Column("source_capture_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("source_captures.id", ondelete="CASCADE"), nullable=False),
        sa.Column("evidence_span", sa.Text(), nullable=False),
        sa.Column("span_start", sa.Integer(), nullable=True),
        sa.Column("span_end", sa.Integer(), nullable=True),
        sa.Column("role", sa.String(), server_default="supports"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
    )

    op.create_table(
        "field_locks",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("entity_table", sa.String(), nullable=False),
        sa.Column("entity_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("field_name", sa.String(), nullable=False),
        sa.Column("locked_by", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("locked_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
        sa.Column("reason", sa.String(), nullable=False),
        sa.UniqueConstraint("entity_table", "entity_id", "field_name", name="uq_field_lock_target"),
    )

    op.create_table(
        "investor_coverage_ledgers",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("investor_org_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("investor_orgs.id", ondelete="CASCADE"), nullable=False),
        sa.Column("as_of_date", sa.Date(), nullable=False),
        sa.Column("observed_transactions_n", sa.Integer(), server_default="0"),
        sa.Column("with_amount_n", sa.Integer(), server_default="0"),
        sa.Column("with_instrument_n", sa.Integer(), server_default="0"),
        sa.Column("with_role_n", sa.Integer(), server_default="0"),
        sa.Column("first_observed_date", sa.Date(), nullable=True),
        sa.Column("last_observed_deployment_date", sa.Date(), nullable=True),
        sa.Column("completeness_assessment", sa.String(), server_default="unknown"),
        sa.Column("assessment_method", sa.String(), server_default="public_scraping_v1"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
    )

    # 5. Events Registry
    op.create_table(
        "event_organizers",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("slug", sa.String(), unique=True, nullable=False),
        sa.Column("website", sa.String(), nullable=True),
        sa.Column("hq_country", sa.String(), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("logo_url", sa.String(), nullable=True),
        sa.Column("investor_org_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
    )

    op.create_table(
        "event_series",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("organizer_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("event_organizers.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(), nullable=False),
        sa.Column("slug", sa.String(), unique=True, nullable=False),
        sa.Column("cadence", sa.String(), server_default="annual"),
        sa.Column("website", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
    )

    op.create_table(
        "canonical_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("organizer_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("event_organizers.id", ondelete="RESTRICT"), nullable=True),
        sa.Column("series_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("event_series.id", ondelete="SET NULL"), nullable=True),
        sa.Column("title", sa.String(), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("category", sa.String(), server_default="conference"),
        sa.Column("format", sa.String(), server_default="physical"),
        sa.Column("country", sa.String(), nullable=True),
        sa.Column("city", sa.String(), nullable=True),
        sa.Column("venue", sa.String(), nullable=True),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=True),
        sa.Column("timezone", sa.String(), server_default="UTC"),
        sa.Column("registration_deadline", sa.Date(), nullable=True),
        sa.Column("official_event_url", sa.String(), nullable=True),
        sa.Column("registration_endpoint_url", sa.String(), nullable=True),
        sa.Column("endpoint_status", sa.String(), server_default="verified"),
        sa.Column("cost_type", sa.String(), server_default="free"),
        sa.Column("price_display", sa.String(), nullable=True),
        sa.Column("status", sa.String(), server_default="registration_open"),
        sa.Column("target_audience", postgresql.JSONB(astext_type=sa.Text()), server_default=sa.text("'[]'::jsonb")),
        sa.Column("sector_focus", postgresql.JSONB(astext_type=sa.Text()), server_default=sa.text("'[]'::jsonb")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()")),
    )


def downgrade() -> None:
    op.drop_table("canonical_events")
    op.drop_table("event_series")
    op.drop_table("event_organizers")
    op.drop_table("investor_coverage_ledgers")
    op.drop_table("field_locks")
    op.drop_table("field_provenance")
    op.drop_table("source_captures")
    op.drop_table("instrument_venture_debts")
    op.drop_table("instrument_grants")
    op.drop_table("instrument_priced_equities")
    op.drop_table("instrument_convertible_notes")
    op.drop_table("instrument_safes")
    op.drop_table("investment_tickets")
    op.drop_table("instruments")
    op.drop_table("funding_rounds")
    op.drop_table("company_operating_markets")
    op.drop_table("person_affiliations")
    op.drop_table("investor_people")
    op.drop_table("funds")
    op.drop_table("investor_orgs")
