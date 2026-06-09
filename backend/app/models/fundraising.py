"""
fundraising.py — Models for the fundraising-round–scoped features added in Section 5.

Tables:
  - fundraising_rounds      : A founder's current raise definition (target, structure, timeline)
  - playbook_progress       : Tracks 90-day autopilot playbook step completion per founder
  - outreach_performance    : Tracks send/open/reply metrics for outreach templates
"""

import uuid
from datetime import datetime
from sqlalchemy import Column, String, Float, Integer, Boolean, DateTime, Text, ForeignKey, text
from sqlalchemy.dialects.postgresql import UUID, JSONB
from app.database import Base


# ---------------------------------------------------------------------------
# FundraisingRound
# ---------------------------------------------------------------------------

class FundraisingRound(Base):
    """Defines the founder's current or most recent fundraising round.

    This record feeds:
    - Investor matching algorithm (stage + target check size filtering)
    - Cold outreach writer (references round details)
    - Deck reviewer stage-aware criteria
    - Vee context injection
    """
    __tablename__ = "fundraising_rounds"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    founder_id = Column(
        UUID(as_uuid=True),
        ForeignKey("founder_profiles.id", ondelete="CASCADE"),
        unique=True,   # one active round per founder
        index=True,
    )

    # Round fundamentals
    round_name = Column(String, nullable=False, default="Seed")         # Pre-seed, Seed, Series A, Series B, Bridge
    target_amount_usd = Column(Float, nullable=True)                    # e.g. 1_500_000
    min_check_size_usd = Column(Float, nullable=True)                   # e.g. 100_000
    max_check_size_usd = Column(Float, nullable=True)                   # e.g. 500_000
    pre_money_valuation_usd = Column(Float, nullable=True)
    instrument = Column(String, nullable=True)                          # SAFE, Priced Equity, Convertible Note
    discount_rate = Column(Float, nullable=True)                        # e.g. 0.20 for 20%
    valuation_cap_usd = Column(Float, nullable=True)

    # Timeline
    target_close_date = Column(String, nullable=True)                   # ISO date string "2025-09-01"
    round_status = Column(String, default="planning")                   # planning, active, closed, paused

    # Use of funds (JSONB list of allocation objects)
    # e.g. [{"category": "Engineering", "percent": 40}, {"category": "Marketing", "percent": 30}]
    use_of_funds = Column(JSONB, server_default="[]")

    # Current traction snapshot at round open (founder-supplied)
    arr_usd = Column(Float, nullable=True)
    mrr_usd = Column(Float, nullable=True)
    active_customers = Column(Integer, nullable=True)
    monthly_burn_usd = Column(Float, nullable=True)
    runway_months = Column(Integer, nullable=True)

    # Soft-circle tracking (how much has been verbally committed)
    soft_circled_usd = Column(Float, default=0.0)
    hard_committed_usd = Column(Float, default=0.0)

    # Notes
    notes = Column(Text, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=text("now()"), onupdate=datetime.utcnow)


# ---------------------------------------------------------------------------
# PlaybookProgress
# ---------------------------------------------------------------------------

class PlaybookProgress(Base):
    """Tracks a founder's progress through the 90-day Autopilot Investor Playbook.

    Each row represents one step in the playbook (e.g. 'complete_deck_review',
    'run_first_simulation', 'add_10_investors_to_crm').

    The playbook is defined in the frontend config; the backend stores completion state.
    """
    __tablename__ = "playbook_progress"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    founder_id = Column(
        UUID(as_uuid=True),
        ForeignKey("founder_profiles.id", ondelete="CASCADE"),
        index=True,
    )

    # Step identifier — matches the playbook config slug on the frontend
    # e.g. "nail_narrative_deck", "target_list_investors", "outreach_campaign_start"
    step_id = Column(String, nullable=False)
    phase = Column(Integer, nullable=False)    # 1: Narrative (wk 1-2), 2: Target (wk 3-4), 3: Outreach (wk 5-8), 4: Meetings (wk 9-12)
    completed = Column(Boolean, default=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)

    # Optional link to the resource that completed this step
    reference_type = Column(String, nullable=True)   # e.g. "deck_analysis", "simulation_session", "crm_entry"
    reference_id = Column(UUID(as_uuid=True), nullable=True)

    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))

    __table_args__ = (
        # Ensure a founder can't have duplicate step entries
        __import__("sqlalchemy").UniqueConstraint("founder_id", "step_id", name="uq_playbook_founder_step"),
    )


# ---------------------------------------------------------------------------
# OutreachPerformance
# ---------------------------------------------------------------------------

class OutreachPerformance(Base):
    """Tracks the send/open/reply performance of generated outreach messages.

    Linked to CRMOutreachTemplate or an ad-hoc outreach generation event.
    Used to identify which message framings get the best response rates.
    """
    __tablename__ = "outreach_performance"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    founder_id = Column(
        UUID(as_uuid=True),
        ForeignKey("founder_profiles.id", ondelete="CASCADE"),
        index=True,
    )
    investor_entry_id = Column(
        UUID(as_uuid=True),
        ForeignKey("crm_investor_entries.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    # Which template was used (if any)
    template_id = Column(
        UUID(as_uuid=True),
        ForeignKey("crm_outreach_templates.id", ondelete="SET NULL"),
        nullable=True,
    )

    channel = Column(String, nullable=False)             # email, linkedin, twitter
    subject_line = Column(String, nullable=True)
    body_preview = Column(Text, nullable=True)           # first 500 chars of the body

    # Outcome tracking (updated by founder manually or via webhook)
    sent_at = Column(DateTime(timezone=True), nullable=True)
    opened_at = Column(DateTime(timezone=True), nullable=True)
    replied_at = Column(DateTime(timezone=True), nullable=True)
    outcome = Column(String, nullable=True)              # meeting_booked, pass, no_response, follow_up

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
