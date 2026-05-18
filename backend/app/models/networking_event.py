"""
NetworkingEvent Model — Curated Events & Networking Opportunities
"""

import uuid
from datetime import datetime
from sqlalchemy import Column, String, Text, Boolean, DateTime, text as sql_text
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base


class NetworkingEvent(Base):
    """Curated networking events scraped from Luma and similar pages for founders to meet VCs."""
    __tablename__ = "networking_events"

    id            = Column(UUID(as_uuid=True), primary_key=True, server_default=sql_text("gen_random_uuid()"))
    title         = Column(String, nullable=False)
    date_time     = Column(String, nullable=False)
    location      = Column(String, nullable=False)
    key_investors = Column(String, nullable=True)  # List or comma-separated investors attending
    link          = Column(String, nullable=False)  # Lu.ma or registration page URL
    tips          = Column(Text, nullable=True)     # Strategic networking tips for founders
    category      = Column(String, default="mixer", nullable=False)  # mixer, pitch, panel, demo-day
    confirmed_attendees = Column(String, nullable=True)  # List or comma-separated prominent attendees
    is_active     = Column(Boolean, default=True, nullable=False)
    created_at    = Column(DateTime(timezone=True), server_default=sql_text("now()"))
    updated_at    = Column(DateTime(timezone=True), server_default=sql_text("now()"), onupdate=datetime.utcnow)
