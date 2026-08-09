import uuid
from sqlalchemy import Column, String, DateTime, text, Boolean, Text
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base


class InvestorApplication(Base):
    """
    Tracks investor sign-up applications. Two paths to "approved":
      1. Auto-verified instantly if the signup work-email domain matches an
         existing InvestorListing's website domain (see market_intel_matching
         / the /investor/apply handler for the matching logic).
      2. Falls into this queue for manual admin review when no domain match
         is found — mirrors the AdvisorApplication review flow exactly.
    """
    __tablename__ = "investor_applications"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    user_id = Column(UUID(as_uuid=True), nullable=True, index=True)
    full_name = Column(String, nullable=False)
    firm_name = Column(String, nullable=True)
    title = Column(String, nullable=True)
    work_email = Column(String, nullable=False)
    linkedin_url = Column(String, nullable=True)

    auto_verified = Column(Boolean, default=False)  # true if matched a listing domain instantly
    matched_listing_id = Column(UUID(as_uuid=True), nullable=True)

    status = Column(String, default="pending", nullable=False)  # pending | approved | rejected
    rejection_reason = Column(Text, nullable=True)
    reviewed_by = Column(UUID(as_uuid=True), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
