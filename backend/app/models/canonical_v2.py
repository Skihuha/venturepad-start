"""
VenturePrep Investor Intelligence Network - Canonical Data Models (v2.0)
Implements Sections 16, 17, and 18:
- Three-level architecture: Spine -> Instrument -> Terms
- Bitemporal tracking: event_date, published_at, captured_at, known_from, known_to, valid_from, valid_to
- Money group: amount_original, currency_original, amount_usd, fx_rate, fx_source, fx_rate_date, amount_type
- Five-state disclosure status: disclosed, undisclosed, estimated, derived, unknown
- Four-tier geography: hq_country, incorporation_jurisdiction, operating_markets, founder_origin
- Funds, Firms, and People: investor_org, fund, investor_person, person_affiliation
- Provenance & locks: field_provenance, field_disclosure, field_lock
- Coverage ledger: investor_coverage_ledger
"""

import uuid
from datetime import datetime, date
from typing import Optional, List
from sqlalchemy import (
    Column, String, Float, Integer, Boolean, Date, DateTime, Text,
    ForeignKey, UniqueConstraint, CheckConstraint, Index, text
)
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from app.database import Base


# ═════════════════════════════════════════════════════════════════════════════
# 1. ENTITIES: Firms, Funds, People, and Geography
# ═════════════════════════════════════════════════════════════════════════════

class InvestorOrg(Base):
    """Firm or management company (e.g. Novastar Ventures, Partech)."""
    __tablename__ = "investor_orgs"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    name = Column(String, nullable=False, index=True)
    legal_name = Column(String, nullable=True)
    org_type = Column(String, nullable=False)  # vc, angel_network, cve, accelerator, dfi, family_office, pe
    website = Column(String, nullable=True)
    hq_country = Column(String, nullable=True)
    description = Column(Text, nullable=True)

    # Optional tie to existing legacy listing if already present
    legacy_listing_id = Column(UUID(as_uuid=True), nullable=True, index=True)

    # Privacy placeholder per Section 22.1 (nullable visibility flag)
    visibility = Column(String, default="discoverable", nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=text("now()"), onupdate=datetime.utcnow)

    funds = relationship("Fund", back_populates="investor_org", cascade="all, delete-orphan")
    tickets = relationship("InvestmentTicket", back_populates="investor_org")
    affiliations = relationship("PersonAffiliation", back_populates="investor_org")


class Fund(Base):
    """Specific investment vehicle managed by an InvestorOrg (e.g. Novastar Ventures Africa Fund II)."""
    __tablename__ = "funds"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    investor_org_id = Column(UUID(as_uuid=True), ForeignKey("investor_orgs.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String, nullable=False)
    vintage = Column(Integer, nullable=True)  # e.g. 2021
    
    # Fund size money group
    target_size_original = Column(Float, nullable=True)
    reported_size_usd = Column(Float, nullable=True)
    currency_original = Column(String, default="USD")

    first_close_date = Column(Date, nullable=True)
    final_close_date = Column(Date, nullable=True)
    investment_period_start = Column(Date, nullable=True)
    investment_period_end = Column(Date, nullable=True)
    domicile = Column(String, nullable=True)  # e.g. Mauritius, Delaware, Luxembourg
    strategy = Column(String, nullable=True)  # seed, early_stage, growth
    status = Column(String, default="active")  # announcing, fundraising, deploying, fully_invested, closed

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=text("now()"), onupdate=datetime.utcnow)

    investor_org = relationship("InvestorOrg", back_populates="funds")
    tickets = relationship("InvestmentTicket", back_populates="fund")


class InvestorPerson(Base):
    """Partners, principals, angel investors."""
    __tablename__ = "investor_people"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    full_name = Column(String, nullable=False, index=True)
    founder_origin = Column(String, nullable=True)  # nationality / country of origin
    linkedin_url = Column(String, nullable=True)
    email = Column(String, nullable=True)
    is_angel = Column(Boolean, default=False)
    bio = Column(Text, nullable=True)

    visibility = Column(String, default="discoverable", nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=text("now()"), onupdate=datetime.utcnow)

    affiliations = relationship("PersonAffiliation", back_populates="person")
    tickets = relationship("InvestmentTicket", back_populates="investor_person")


class PersonAffiliation(Base):
    """Time-bounded affiliation between a person and an investor organization."""
    __tablename__ = "person_affiliations"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    person_id = Column(UUID(as_uuid=True), ForeignKey("investor_people.id", ondelete="CASCADE"), nullable=False, index=True)
    investor_org_id = Column(UUID(as_uuid=True), ForeignKey("investor_orgs.id", ondelete="CASCADE"), nullable=False, index=True)
    role_title = Column(String, nullable=True)  # Partner, Principal, General Partner, Venture Partner

    valid_from = Column(Date, nullable=True)
    valid_to = Column(Date, nullable=True)
    is_current = Column(Boolean, default=True)

    person = relationship("InvestorPerson", back_populates="affiliations")
    investor_org = relationship("InvestorOrg", back_populates="affiliations")


class CompanyOperatingMarket(Base):
    """Child table for 4-tier geography: each country where a company operates."""
    __tablename__ = "company_operating_markets"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    company_id = Column(UUID(as_uuid=True), ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, index=True)
    country = Column(String, nullable=False)
    is_primary = Column(Boolean, default=False)

    __table_args__ = (
        UniqueConstraint("company_id", "country", name="uq_company_operating_country"),
    )


# ═════════════════════════════════════════════════════════════════════════════
# 2. SPINE TABLES: FundingRound, Instrument (Supertype), InvestmentTicket
# ═════════════════════════════════════════════════════════════════════════════

class FundingRound(Base):
    """Canonical Funding Round with bitemporal dates and money group."""
    __tablename__ = "funding_rounds"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    company_id = Column(UUID(as_uuid=True), ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, index=True)
    round_label = Column(String, nullable=False)  # Pre-Seed, Seed, Series A, Bridge, Grant Round
    stage = Column(String, nullable=False)        # pre_seed, seed, series_a, series_b, growth, grant
    
    # Bitemporal time tracking
    event_date = Column(Date, nullable=True)
    date_precision = Column(String, default="day")  # day, month, quarter, year, unknown
    published_at = Column(DateTime(timezone=True), nullable=True)
    captured_at = Column(DateTime(timezone=True), server_default=text("now()"))
    known_from = Column(DateTime(timezone=True), server_default=text("now()"))
    known_to = Column(DateTime(timezone=True), nullable=True)

    # Money Group
    amount_original = Column(Float, nullable=True)
    currency_original = Column(String, default="USD")
    amount_usd = Column(Float, nullable=True)
    amount_type = Column(String, default="announced")  # announced, committed, disbursed, up_to, target, estimated
    fx_rate = Column(Float, nullable=True)
    fx_source = Column(String, nullable=True)
    fx_rate_date = Column(Date, nullable=True)

    # Disclosure status (disclosed, undisclosed, estimated, derived, unknown)
    disclosure_status = Column(String, default="disclosed")
    
    # Deduplication key to prevent duplicate round creation from multi-coverage
    dedupe_key = Column(String, unique=True, nullable=True, index=True)
    status = Column(String, default="verified")  # unverified, human_reviewed, verified, disputed

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=text("now()"), onupdate=datetime.utcnow)

    # Relationships
    instruments = relationship("Instrument", back_populates="funding_round", cascade="all, delete-orphan")
    tickets = relationship("InvestmentTicket", back_populates="funding_round", cascade="all, delete-orphan")


class Instrument(Base):
    """Supertype table for instruments attached to a funding round."""
    __tablename__ = "instruments"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    round_id = Column(UUID(as_uuid=True), ForeignKey("funding_rounds.id", ondelete="CASCADE"), nullable=False, index=True)
    instrument_type = Column(String, nullable=False)  # safe, convertible_note, priced_equity, grant, venture_debt, rbf, secondary, warrant, other
    instrument_status = Column(String, default="active")  # active, converted, repaid, defaulted, expired
    instrument_sequence = Column(Integer, default=1)

    __table_args__ = (
        UniqueConstraint("round_id", "instrument_sequence", name="uq_round_instrument_sequence"),
    )

    funding_round = relationship("FundingRound", back_populates="instruments")
    tickets = relationship("InvestmentTicket", back_populates="instrument")


class InvestmentTicket(Base):
    """Component investor tickets making up an investment in a round/instrument."""
    __tablename__ = "investment_tickets"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    round_id = Column(UUID(as_uuid=True), ForeignKey("funding_rounds.id", ondelete="CASCADE"), nullable=False, index=True)
    instrument_id = Column(UUID(as_uuid=True), ForeignKey("instruments.id", ondelete="CASCADE"), nullable=False, index=True)
    
    investor_org_id = Column(UUID(as_uuid=True), ForeignKey("investor_orgs.id", ondelete="RESTRICT"), nullable=False, index=True)
    fund_id = Column(UUID(as_uuid=True), ForeignKey("funds.id", ondelete="SET NULL"), nullable=True, index=True)
    investor_person_id = Column(UUID(as_uuid=True), ForeignKey("investor_people.id", ondelete="SET NULL"), nullable=True, index=True)

    role = Column(String, default="unknown")  # lead, co-lead, follow-on, participant, unknown
    is_follow_on = Column(Boolean, default=False)
    ticket_sequence = Column(Integer, default=1)

    # Ticket Money Group
    amount_original = Column(Float, nullable=True)
    currency_original = Column(String, default="USD")
    amount_usd = Column(Float, nullable=True)
    amount_type = Column(String, default="committed")
    disclosure_status = Column(String, default="disclosed")  # disclosed, undisclosed, estimated, derived, unknown

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))

    __table_args__ = (
        UniqueConstraint("round_id", "instrument_id", "investor_org_id", "ticket_sequence", name="uq_ticket_identity"),
    )

    funding_round = relationship("FundingRound", back_populates="tickets")
    instrument = relationship("Instrument", back_populates="tickets")
    investor_org = relationship("InvestorOrg", back_populates="tickets")
    fund = relationship("Fund", back_populates="tickets")
    investor_person = relationship("InvestorPerson", back_populates="tickets")


# ═════════════════════════════════════════════════════════════════════════════
# 3. INSTRUMENT SUBTYPE TABLES (1-to-1 with Instrument)
# ═════════════════════════════════════════════════════════════════════════════

class InstrumentSAFE(Base):
    __tablename__ = "instrument_safes"
    instrument_id = Column(UUID(as_uuid=True), ForeignKey("instruments.id", ondelete="CASCADE"), primary_key=True)
    safe_form = Column(String, default="post_money")  # post_money, pre_money, custom, unknown
    valuation_cap_original = Column(Float, nullable=True)
    valuation_cap_usd = Column(Float, nullable=True)
    cap_currency = Column(String, default="USD")
    cap_basis = Column(String, default="post")  # pre, post, unknown
    discount_pct = Column(Float, nullable=True)  # e.g. 20.0 for 20%
    mfn_flag = Column(Boolean, default=False)
    pro_rata_right_flag = Column(Boolean, default=False)


class InstrumentConvertibleNote(Base):
    __tablename__ = "instrument_convertible_notes"
    instrument_id = Column(UUID(as_uuid=True), ForeignKey("instruments.id", ondelete="CASCADE"), primary_key=True)
    principal_original = Column(Float, nullable=True)
    principal_usd = Column(Float, nullable=True)
    interest_rate_pct = Column(Float, nullable=True)
    interest_basis = Column(String, default="simple")  # simple, compound
    maturity_date = Column(Date, nullable=True)
    discount_pct = Column(Float, nullable=True)
    valuation_cap_usd = Column(Float, nullable=True)
    cap_basis = Column(String, default="post")
    qualified_financing_threshold_usd = Column(Float, nullable=True)
    secured_flag = Column(Boolean, default=False)


class InstrumentPricedEquity(Base):
    __tablename__ = "instrument_priced_equities"
    instrument_id = Column(UUID(as_uuid=True), ForeignKey("instruments.id", ondelete="CASCADE"), primary_key=True)
    security_class = Column(String, nullable=True)  # Common, Series Seed Preferred, Series A Preferred
    series_label = Column(String, nullable=True)
    pre_money_usd = Column(Float, nullable=True)
    post_money_usd = Column(Float, nullable=True)
    price_per_share = Column(Float, nullable=True)
    shares_issued = Column(Float, nullable=True)
    option_pool_increase_pct = Column(Float, nullable=True)
    valuation_basis = Column(String, default="fully_diluted")


class InstrumentGrant(Base):
    __tablename__ = "instrument_grants"
    instrument_id = Column(UUID(as_uuid=True), ForeignKey("instruments.id", ondelete="CASCADE"), primary_key=True)
    grant_programme_name = Column(String, nullable=True)
    funder_org_id = Column(UUID(as_uuid=True), ForeignKey("investor_orgs.id", ondelete="SET NULL"), nullable=True)
    purpose = Column(Text, nullable=True)
    duration_months = Column(Integer, nullable=True)
    matching_funds_required = Column(Boolean, default=False)
    match_amount_usd = Column(Float, nullable=True)
    repayment_condition = Column(String, default="none")  # none, reimbursable, contingent, unknown
    equity_claim = Column(String, default="unknown")      # none, yes, unknown (honesty rule: never assume non-dilutive by name alone)


class InstrumentVentureDebt(Base):
    __tablename__ = "instrument_venture_debts"
    instrument_id = Column(UUID(as_uuid=True), ForeignKey("instruments.id", ondelete="CASCADE"), primary_key=True)
    principal_usd = Column(Float, nullable=True)
    interest_rate_pct = Column(Float, nullable=True)
    rate_type = Column(String, default="fixed")  # fixed, floating, unknown
    benchmark = Column(String, nullable=True)
    upfront_fee_pct = Column(Float, nullable=True)
    tenor_months = Column(Integer, nullable=True)
    interest_only_months = Column(Integer, nullable=True)
    collateral_summary = Column(Text, nullable=True)
    warrant_attached_flag = Column(Boolean, default=False)


# ═════════════════════════════════════════════════════════════════════════════
# 4. OUTCOME TABLES (Acquisitions, Mergers, IPOs, Closures)
# ═════════════════════════════════════════════════════════════════════════════

class OutcomeAcquisition(Base):
    __tablename__ = "outcome_acquisitions"
    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    company_id = Column(UUID(as_uuid=True), ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, index=True)
    acquirer_org_id = Column(UUID(as_uuid=True), ForeignKey("investor_orgs.id", ondelete="SET NULL"), nullable=True)
    acquirer_name = Column(String, nullable=True)
    price_usd = Column(Float, nullable=True)
    price_disclosed = Column(Boolean, default=False)
    consideration_type = Column(String, default="unknown")  # cash, stock, mixed, unknown
    announced_date = Column(Date, nullable=True)
    completed_date = Column(Date, nullable=True)


class OutcomeClosure(Base):
    __tablename__ = "outcome_closures"
    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    company_id = Column(UUID(as_uuid=True), ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, index=True)
    closure_date = Column(Date, nullable=True)
    basis = Column(String, nullable=False)  # announced, registry_record, liquidator_filing
    evidence_url = Column(String, nullable=False)


# ═════════════════════════════════════════════════════════════════════════════
# 5. EVIDENCE, FIELD PROVENANCE, DISCLOSURE & LOCKS
# ═════════════════════════════════════════════════════════════════════════════

class SourceCapture(Base):
    """Raw evidence captured from a public URL or document."""
    __tablename__ = "source_captures"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    source_url = Column(String, nullable=False, index=True)
    domain = Column(String, nullable=False, index=True)
    content_hash = Column(String, nullable=False, index=True)
    cluster_hash = Column(String, nullable=True, index=True)  # Section 18.2: independent source clustering
    
    extracted_text_snippet = Column(Text, nullable=True)
    published_at = Column(DateTime(timezone=True), nullable=True)
    captured_at = Column(DateTime(timezone=True), server_default=text("now()"))

    # Extraction provenance
    llm_provider = Column(String, nullable=True)
    llm_model = Column(String, nullable=True)
    prompt_version = Column(String, nullable=True)


class FieldProvenance(Base):
    """Section 16.5 & 18.1: Grounded evidence span linking every canonical value to source claims."""
    __tablename__ = "field_provenance"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    entity_table = Column(String, nullable=False, index=True)  # funding_rounds, investment_tickets, etc.
    entity_id = Column(UUID(as_uuid=True), nullable=False, index=True)
    field_name = Column(String, nullable=False)

    source_capture_id = Column(UUID(as_uuid=True), ForeignKey("source_captures.id", ondelete="CASCADE"), nullable=False)
    evidence_span = Column(Text, nullable=False)  # exact quote supporting the field
    span_start = Column(Integer, nullable=True)
    span_end = Column(Integer, nullable=True)
    role = Column(String, default="supports")     # supports or contradicts
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))


class FieldLock(Base):
    """Section 18.3: Reviewer locks preventing automated overwrite of human-verified fields."""
    __tablename__ = "field_locks"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    entity_table = Column(String, nullable=False, index=True)
    entity_id = Column(UUID(as_uuid=True), nullable=False, index=True)
    field_name = Column(String, nullable=False)
    
    locked_by = Column(UUID(as_uuid=True), nullable=False)  # user id of the reviewer
    locked_at = Column(DateTime(timezone=True), server_default=text("now()"))
    reason = Column(String, nullable=False)

    __table_args__ = (
        UniqueConstraint("entity_table", "entity_id", "field_name", name="uq_field_lock_target"),
    )


class InvestorCoverageLedger(Base):
    """Section 17.6: Materialized or scheduled coverage ledger per investor organization."""
    __tablename__ = "investor_coverage_ledgers"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    investor_org_id = Column(UUID(as_uuid=True), ForeignKey("investor_orgs.id", ondelete="CASCADE"), nullable=False, index=True)
    as_of_date = Column(Date, nullable=False)

    observed_transactions_n = Column(Integer, default=0)
    with_amount_n = Column(Integer, default=0)
    with_instrument_n = Column(Integer, default=0)
    with_role_n = Column(Integer, default=0)

    first_observed_date = Column(Date, nullable=True)
    last_observed_deployment_date = Column(Date, nullable=True)

    completeness_assessment = Column(String, default="unknown")  # unknown, low, medium, high
    assessment_method = Column(String, default="public_scraping_v1")

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))


# ═════════════════════════════════════════════════════════════════════════════
# 6. INVESTOR PROFILES AND PORTFOLIO TREE EXTENSION (Spec v1.0)
# ═════════════════════════════════════════════════════════════════════════════

class InvestorIntelProfile(Base):
    """Section 4.1: Extended investor intelligence profile per investor organization.

    NOTE: class name is InvestorIntelProfile (not InvestorProfile) to avoid a
    mapper conflict with app.models.users.InvestorProfile which maps to the
    separate 'investor_profiles' table (user sign-up profiles).
    """
    __tablename__ = "investor_profile"

    investor_org_id = Column(UUID(as_uuid=True), ForeignKey("investor_orgs.id", ondelete="CASCADE"), primary_key=True)
    display_name = Column(String, nullable=False)
    investor_type = Column(String, nullable=False)  # angel, vc, accelerator, studio, cvc, dfi, impact, pe, grantmaker, venture_debt, other
    short_description = Column(Text, nullable=True)
    website = Column(String, nullable=True)
    hq_country = Column(String, nullable=True)
    hq_city = Column(String, nullable=True)
    founded_year = Column(Integer, nullable=True)
    kenya_active_basis = Column(String, nullable=True)  # K1_OBSERVED_DEAL, K2_STATED_MANDATE, K3_OFFICE_OR_TEAM, K4_PROGRAMME
    kenya_active_rule_version = Column(String, nullable=True)
    coverage_tier = Column(Integer, default=0, nullable=False)
    profile_status = Column(String, default="discovered", nullable=False)
    last_checked_at = Column(DateTime(timezone=True), nullable=True)
    visibility = Column(String, default="discoverable", nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=text("now()"), onupdate=datetime.utcnow)


class InvestorStatedFact(Base):
    """Section 4.2: Stated facts directly reported by the investor organization."""
    __tablename__ = "investor_stated_fact"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    investor_org_id = Column(UUID(as_uuid=True), ForeignKey("investor_orgs.id", ondelete="CASCADE"), nullable=False, index=True)
    fund_id = Column(UUID(as_uuid=True), ForeignKey("funds.id", ondelete="SET NULL"), nullable=True)
    fact_key = Column(String, nullable=False, index=True)
    value_text = Column(Text, nullable=True)
    value_json = Column(JSONB, nullable=True)
    amount_original = Column(Float, nullable=True)
    currency_original = Column(String, nullable=True)
    claim_id = Column(UUID(as_uuid=True), ForeignKey("source_captures.id", ondelete="CASCADE"), nullable=False)
    valid_from = Column(Date, nullable=True)
    valid_to = Column(Date, nullable=True)
    known_from = Column(DateTime(timezone=True), server_default=text("now()"))
    known_to = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))


class InvestorOrgRelationship(Base):
    """Section 4.3: Groups, regional arms, brands, and parent-child org hierarchies."""
    __tablename__ = "investor_org_relationship"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    parent_org_id = Column(UUID(as_uuid=True), ForeignKey("investor_orgs.id", ondelete="CASCADE"), nullable=False, index=True)
    child_org_id = Column(UUID(as_uuid=True), ForeignKey("investor_orgs.id", ondelete="CASCADE"), nullable=False, index=True)
    relationship_type = Column(String, nullable=False)  # regional_arm, management_company, brand, network_member, other
    claim_id = Column(UUID(as_uuid=True), ForeignKey("source_captures.id", ondelete="CASCADE"), nullable=False)
    valid_from = Column(Date, nullable=True)
    valid_to = Column(Date, nullable=True)
    known_from = Column(DateTime(timezone=True), server_default=text("now()"))
    known_to = Column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        CheckConstraint("parent_org_id != child_org_id", name="check_parent_ne_child"),
    )


class InvestorPortfolioListing(Base):
    """Section 4.4: Companies listed on investor's own channels (claims, not yet confirmed deals)."""
    __tablename__ = "investor_portfolio_listing"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    investor_org_id = Column(UUID(as_uuid=True), ForeignKey("investor_orgs.id", ondelete="CASCADE"), nullable=False, index=True)
    fund_id = Column(UUID(as_uuid=True), ForeignKey("funds.id", ondelete="SET NULL"), nullable=True)
    listed_company_name = Column(String, nullable=False)
    company_id = Column(UUID(as_uuid=True), ForeignKey("companies.id", ondelete="SET NULL"), nullable=True, index=True)
    capture_id = Column(UUID(as_uuid=True), ForeignKey("source_captures.id", ondelete="CASCADE"), nullable=False)
    claim_id = Column(UUID(as_uuid=True), ForeignKey("source_captures.id", ondelete="CASCADE"), nullable=False)
    evidence_span_text = Column(Text, nullable=False)
    listed_year_text = Column(String, nullable=True)
    listed_label_text = Column(String, nullable=True)
    resolution_status = Column(String, default="unresolved", nullable=False)  # unresolved, resolved, needs_review, rejected
    first_listed_at = Column(DateTime(timezone=True), server_default=text("now()"))
    last_listed_at = Column(DateTime(timezone=True), server_default=text("now()"))

    __table_args__ = (
        UniqueConstraint("investor_org_id", "listed_company_name", "capture_id", name="uq_investor_portfolio_listing"),
    )


class InvestorCompanyLink(Base):
    """Section 4.5: Explicit investor-to-company connection maintained from tickets & listings."""
    __tablename__ = "investor_company_link"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    investor_org_id = Column(UUID(as_uuid=True), ForeignKey("investor_orgs.id", ondelete="CASCADE"), nullable=False, index=True)
    company_id = Column(UUID(as_uuid=True), ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, index=True)
    link_basis = Column(String, nullable=False)  # observed_ticket, programme_participation, listed_on_investor_page, unknown
    observed_rounds_n = Column(Integer, default=0, nullable=False)
    first_observed_event_date = Column(Date, nullable=True)
    first_date_precision = Column(String, nullable=True)
    last_observed_event_date = Column(Date, nullable=True)
    last_date_precision = Column(String, nullable=True)
    portfolio_status = Column(String, default="unknown", nullable=False)  # unknown, active_stated, exited_reported, closed_reported
    portfolio_status_claim_id = Column(UUID(as_uuid=True), ForeignKey("source_captures.id", ondelete="SET NULL"), nullable=True)
    listed_only = Column(Boolean, default=False, nullable=False)
    first_known_from = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=text("now()"), onupdate=datetime.utcnow)

    __table_args__ = (
        UniqueConstraint("investor_org_id", "company_id", name="uq_investor_company_link"),
    )


class TicketAmountEstimate(Base):
    """Section 4.6: Labelled reasoned estimates for undisclosed tickets."""
    __tablename__ = "ticket_amount_estimate"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    ticket_id = Column(UUID(as_uuid=True), ForeignKey("investment_tickets.id", ondelete="CASCADE"), nullable=False, index=True)
    estimate_low = Column(Float, nullable=True)
    estimate_high = Column(Float, nullable=True)
    currency_original = Column(String, nullable=False)
    method = Column(String, nullable=False)  # investor_stated_typical_ticket, round_total_bound, manual_estimate
    basis_claim_id = Column(UUID(as_uuid=True), ForeignKey("source_captures.id", ondelete="CASCADE"), nullable=False)
    reasoning = Column(Text, nullable=True)
    set_by = Column(String, nullable=False)
    set_at = Column(DateTime(timezone=True), server_default=text("now()"))
    usd_low = Column(Float, nullable=True)
    usd_high = Column(Float, nullable=True)
    fx_rate = Column(Float, nullable=True)
    fx_source = Column(String, nullable=True)
    fx_rate_date = Column(Date, nullable=True)


class InvestorBuildQueue(Base):
    """Section 7.1: Investor-first staged build queue."""
    __tablename__ = "investor_build_queue"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    investor_org_id = Column(UUID(as_uuid=True), ForeignKey("investor_orgs.id", ondelete="CASCADE"), nullable=False, unique=True)
    build_stage = Column(String, default="queued", nullable=False)
    priority = Column(Integer, default=100, nullable=False)
    attempts = Column(Integer, default=0, nullable=False)
    last_error = Column(Text, nullable=True)
    budget_cap_usd = Column(Float, default=5.0, nullable=False)
    spent_usd = Column(Float, default=0.0, nullable=False)
    lease_until = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=text("now()"), onupdate=datetime.utcnow)

