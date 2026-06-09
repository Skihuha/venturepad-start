import uuid
from sqlalchemy import Column, String, DateTime, text, Float, Boolean, Date, Integer, Index
from sqlalchemy.dialects.postgresql import UUID, JSONB
from app.database import Base

class InvestorListing(Base):
    __tablename__ = "investor_listings"
    __table_args__ = (
        Index("ix_inv_listings_status_verified_created", "status", "ai_verified", "created_at"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    name = Column(String, nullable=False)
    organization = Column(String)
    description = Column(String)
    category = Column(String)                        # vcs, accelerators, angels, grants
    investor_type = Column(String)                   # legacy

    # Financial
    min_check_size = Column(Float)
    max_check_size = Column(Float)
    amount_display = Column(String)

    # Focus arrays (JSONB)
    stage_focus = Column(JSONB, default=list)
    sector_focus_json = Column(JSONB, default=list)
    geography_focus = Column(JSONB, default=list)
    founder_type_focus = Column(JSONB, default=list)

    # Contact
    website = Column(String)
    contact_name = Column(String)
    contact_email = Column(String)
    contact_title = Column(String)
    linkedin_url = Column(String)

    # Portfolio companies: [{"name": "Flutterwave", "sector": "Fintech", "exit": false}]
    portfolio_companies = Column(JSONB, default=list)

    # Flags
    hidden_gem = Column(Boolean, default=False)
    ai_verified = Column(Boolean, default=False)
    human_verified = Column(Boolean, default=False)

    # Dynamic persona attributes for simulation
    hot_button = Column(String)
    scar_tissue = Column(String)
    tell = Column(String)
    sig_phrases = Column(String)


    # Legacy
    deadline = Column(Date)
    application_url = Column(String)
    status = Column(String, default="open")

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=text("now()"))

class ListingSector(Base):
    __tablename__ = "listing_sectors"
    
    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    listing_id = Column(UUID(as_uuid=True), index=True)
    sector = Column(String)

class ListingGeography(Base):
    __tablename__ = "listing_geographies"
    
    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    listing_id = Column(UUID(as_uuid=True), index=True)
    geography = Column(String)

class ScrapeJob(Base):
    __tablename__ = "scrape_jobs"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    source = Column(String, nullable=False)
    status = Column(String, default="running")
    items_found = Column(Integer, default=0)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))

class ListingQueue(Base):
    __tablename__ = "listing_queue"
    
    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    raw_data = Column(JSONB)
    status = Column(String, default="pending") # pending, approved, rejected
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
