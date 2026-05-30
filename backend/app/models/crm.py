import uuid
from datetime import datetime
from sqlalchemy import Column, String, Text, Integer, DateTime, ForeignKey, text, Float
from sqlalchemy.dialects.postgresql import UUID, JSONB
from app.database import Base


class CRMInvestorEntry(Base):
    __tablename__ = "crm_investor_entries"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    founder_id = Column(UUID(as_uuid=True), ForeignKey("founder_profiles.id", ondelete="CASCADE"), index=True)
    # Optional link back to the investor discovery database
    investor_listing_id = Column(UUID(as_uuid=True), nullable=True)

    name = Column(String, nullable=False)
    organization = Column(String, nullable=False, default="")
    stage_id = Column(String, nullable=False, default="lead")
    last_contact = Column(String, nullable=True)   # ISO date string e.g. "2025-04-01"
    notes = Column(Text, nullable=True)
    amount = Column(String, nullable=True)          # e.g. "$500K–$2M"
    email = Column(String, nullable=True)
    website = Column(String, nullable=True)

    # Matching & Verification cached fields
    relevance_score = Column(Integer, nullable=True)
    match_rationale = Column(Text, nullable=True)
    verification_status = Column(String, default="unverified")  # unverified | verified | risky | bounced

    # Rich contact data
    primary_contact = Column(JSONB, nullable=True)         # {name, email, linkedin, role}
    scouts = Column(JSONB, server_default="[]")            # [{name, linkedin, email}]
    portfolio_benchmarks = Column(JSONB, server_default="[]")  # [{company, contact, ...}]

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=text("now()"), onupdate=datetime.utcnow)


class CRMCustomStage(Base):
    __tablename__ = "crm_custom_stages"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    founder_id = Column(UUID(as_uuid=True), ForeignKey("founder_profiles.id", ondelete="CASCADE"), index=True)
    stage_id = Column(String, nullable=False)   # slug e.g. "warm-intro"
    name = Column(String, nullable=False)
    color = Column(String, default="#94a3b8")
    order_index = Column(Integer, default=99)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))


class FounderICP(Base):
    __tablename__ = "founder_icp_profiles"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    founder_id = Column(UUID(as_uuid=True), ForeignKey("founder_profiles.id", ondelete="CASCADE"), unique=True, index=True)
    
    target_stages = Column(JSONB, server_default="[]")        # ["Seed", "Series A"]
    target_sectors = Column(JSONB, server_default="[]")       # ["Fintech", "Healthtech"]
    target_geographies = Column(JSONB, server_default="[]")   # ["Africa", "Global"]
    min_check_size = Column(Float, nullable=True)
    max_check_size = Column(Float, nullable=True)
    
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
