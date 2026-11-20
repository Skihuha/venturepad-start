"""
VenturePrep Events & Organizer Canonical Registry (v2.0)
Implements Section 14:
- Canonical Event Organizers (distinct from event listing sources)
- Recurring Event Series (e.g. Africa Tech Summit, Demo Days)
- Direct Registration / RSVP / Ticket endpoint resolution (distinct from organizer homepage)
- Event lifecycle tracking: upcoming, registration_open, registration_closed, cancelled, postponed
- Source claims & provenance
"""

import uuid
from datetime import datetime, date
from sqlalchemy import Column, String, Text, Boolean, DateTime, Date, ForeignKey, UniqueConstraint, text as sql_text
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from app.database import Base


class EventOrganizer(Base):
    """Section 14.3: Canonical event organizer registry."""
    __tablename__ = "event_organizers"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=sql_text("gen_random_uuid()"))
    name = Column(String, nullable=False, index=True)
    slug = Column(String, unique=True, nullable=False, index=True)
    website = Column(String, nullable=True)
    hq_country = Column(String, nullable=True)
    description = Column(Text, nullable=True)
    logo_url = Column(String, nullable=True)

    # Link to related organization if applicable (e.g., accelerator, VC, foundation)
    investor_org_id = Column(UUID(as_uuid=True), nullable=True, index=True)

    created_at = Column(DateTime(timezone=True), server_default=sql_text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=sql_text("now()"), onupdate=datetime.utcnow)

    series = relationship("EventSeries", back_populates="organizer", cascade="all, delete-orphan")
    events = relationship("CanonicalEvent", back_populates="organizer")


class EventSeries(Base):
    """Section 14.3: Recurring series (e.g. Africa Tech Summit, Demo Day 2024/2025/2026)."""
    __tablename__ = "event_series"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=sql_text("gen_random_uuid()"))
    organizer_id = Column(UUID(as_uuid=True), ForeignKey("event_organizers.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String, nullable=False)
    slug = Column(String, unique=True, nullable=False, index=True)
    cadence = Column(String, default="annual")  # annual, biannual, monthly, quarterly
    website = Column(String, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=sql_text("now()"))

    organizer = relationship("EventOrganizer", back_populates="series")
    events = relationship("CanonicalEvent", back_populates="series")


class CanonicalEvent(Base):
    """Section 14.3 & 14.4: Canonical normalized event record."""
    __tablename__ = "canonical_events"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=sql_text("gen_random_uuid()"))
    organizer_id = Column(UUID(as_uuid=True), ForeignKey("event_organizers.id", ondelete="RESTRICT"), nullable=True, index=True)
    series_id = Column(UUID(as_uuid=True), ForeignKey("event_series.id", ondelete="SET NULL"), nullable=True, index=True)

    title = Column(String, nullable=False, index=True)
    description = Column(Text, nullable=True)
    category = Column(String, default="conference")  # demo_day, pitch_competition, conference, mixer, info_session

    # Format & Geography
    format = Column(String, default="physical")  # physical, virtual, hybrid
    country = Column(String, nullable=True)
    city = Column(String, nullable=True)
    venue = Column(String, nullable=True)

    # Dates & Times
    start_date = Column(Date, nullable=False, index=True)
    end_date = Column(Date, nullable=True)
    timezone = Column(String, default="UTC")
    registration_deadline = Column(Date, nullable=True)

    # Links (Section 14.3: Direct Registration endpoint vs. official event page)
    official_event_url = Column(String, nullable=True)
    registration_endpoint_url = Column(String, nullable=True)  # luma, eventbrite, mookh, typeform direct link
    endpoint_status = Column(String, default="verified")       # verified, unconfirmed, broken, expired

    # Financial / Cost
    cost_type = Column(String, default="free")  # free, paid, partial
    price_display = Column(String, nullable=True)

    # Lifecycle Status (Section 14.3)
    status = Column(String, default="registration_open")  # discovered, upcoming, registration_open, registration_closed, postponed, cancelled, completed

    # Relevance & Targeting
    target_audience = Column(JSONB, default=list)  # ["founders", "investors", "accelerators"]
    sector_focus = Column(JSONB, default=list)

    created_at = Column(DateTime(timezone=True), server_default=sql_text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=sql_text("now()"), onupdate=datetime.utcnow)

    organizer = relationship("EventOrganizer", back_populates="events")
    series = relationship("EventSeries", back_populates="events")
