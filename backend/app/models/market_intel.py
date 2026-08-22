"""
Market Intelligence Models — Companies & Deals

Powers the Briter-style Market Intelligence suite: Similar Organisations,
Recent Investments feed, Company deep-dive profiles, and Market Signals.
"""

import uuid
from datetime import datetime
from sqlalchemy import Column, String, Float, Integer, Boolean, Date, DateTime, Index, Text, text
from sqlalchemy.dialects.postgresql import UUID, JSONB
from app.database import Base


class Company(Base):
    """A startup/company tracked for benchmarking and deal history."""
    __tablename__ = "companies"
    __table_args__ = (
        Index("ix_companies_name", "name"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    name = Column(String, nullable=False)
    description = Column(String)
    website = Column(String)
    logo_url = Column(String)

    sectors = Column(JSONB, default=list)               # ["Fintech", "On-Demand Services"]
    operating_countries = Column(JSONB, default=list)    # ["Kenya", "Nigeria"]
    business_model = Column(String)                      # "B2B" | "B2C" | "B2B2C"

    founded_year = Column(Integer)
    employee_range = Column(String)                      # "1-10", "11-50", ...
    latest_stage = Column(String)                         # "Seed", "Series A", ...
    total_funding_usd = Column(Float, default=0.0)
    status = Column(String, default="operating")          # operating | acquired | shutdown

    # Independent regulatory confirmation (PRD §06.1) — set when this company appears on
    # a central bank / regulator's own licensed-institutions directory, not dependent on
    # the company's own disclosure or news coverage. The strongest ground-truth signal
    # available; distinct from source_url, which just records where the row came from.
    regulator_licensed = Column(Boolean, default=False)
    regulator_country = Column(String, nullable=True)

    source_url = Column(String)

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=text("now()"), onupdate=datetime.utcnow)


class Deal(Base):
    """A single funding round for a Company."""
    __tablename__ = "deals"
    __table_args__ = (
        Index("ix_deals_company_date", "company_id", "date_announced"),
        Index("ix_deals_date_announced", "date_announced"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    company_id = Column(UUID(as_uuid=True), index=True, nullable=False)

    amount_usd = Column(Float, nullable=True)             # NULL for undisclosed
    amount_display = Column(String)                        # "Undisclosed", "$5.5M"
    currency = Column(String, default="USD")

    stage = Column(String)                                  # Pre-Seed, Seed, Series A, Grant, ...
    instrument = Column(String)                             # SAFE, Convertible Note, Priced Equity, Venture Debt, Grant, Undisclosed
    date_announced = Column(Date)

    investor_names = Column(JSONB, default=list)            # ["Accel", "Fireside Ventures"]
    matched_investor_listing_ids = Column(JSONB, default=list)  # best-effort links to investor_listings.id

    source_url = Column(String)
    source_name = Column(String)

    # Other outlets that independently covered this same raise, found via
    # cross-source reconciliation at ingestion time — each entry:
    # {"source_url", "source_name", "amount_usd", "found_at"}. Populated
    # whenever a second source matches an existing deal by company + date
    # window; the merge prefers whichever source discloses an amount.
    corroborating_sources = Column(JSONB, default=list)

    # Self-reporting (founders logging their own raise) — pending submissions
    # are excluded from public views/aggregates until an admin approves them.
    is_self_reported = Column(Boolean, default=False)
    submission_status = Column(String, default="scraped")  # scraped | pending_review | approved | rejected
    submitted_by_user_id = Column(UUID(as_uuid=True), nullable=True)

    # Cheap automated outlier flag (thin extraction, amount out of sane bounds,
    # future-dated) — set at insert time by cron_deals.py. V2: when True, the deal is
    # also routed into submission_status="pending_review" so it surfaces in the same
    # admin queue as founder self-reports, rather than being a second, separate flag.
    needs_review = Column(Boolean, default=False)

    # V2 verification layer — set by POST /admin/deals/{id}/review.
    reviewed_by = Column(UUID(as_uuid=True), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    rejection_reason = Column(Text, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))


class Founder(Base):
    """A person who founded/co-founded a tracked Company — distinct from VenturePrep's own
    registered users (most founders in this database are not VenturePrep accounts at all)."""
    __tablename__ = "founders"
    __table_args__ = (
        Index("ix_founders_linkedin_url", "linkedin_url"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    full_name = Column(String, nullable=False)
    linkedin_url = Column(String, nullable=True)   # primary dedup key when present
    current_role = Column(String, nullable=True)   # e.g. "CEO", "Co-Founder"
    source_url = Column(String, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))


class CompanyFounder(Base):
    """Many-to-many link: a founder can found more than one company, a company can have
    several founders. Deliberately minimal (PRD §07) — a name-and-link record, not a full
    profile, until there's a specific reason to enrich it further."""
    __tablename__ = "company_founders"
    __table_args__ = (
        Index("ix_company_founders_company_founder", "company_id", "founder_id", unique=True),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    company_id = Column(UUID(as_uuid=True), index=True, nullable=False)
    founder_id = Column(UUID(as_uuid=True), index=True, nullable=False)
    role = Column(String, nullable=True)  # e.g. "Co-Founder", "CEO" (at this specific company)

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
