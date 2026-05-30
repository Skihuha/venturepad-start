import uuid
from sqlalchemy import Column, String, DateTime, text, Integer, Float, ForeignKey, Boolean, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from app.database import Base


class GroupSession(Base):
    """
    A live group session or office-hours event run by an advisor.
    Founders can register and pay to attend.
    """
    __tablename__ = "group_sessions"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    advisor_id = Column(UUID(as_uuid=True), ForeignKey("advisor_profiles.id", ondelete="CASCADE"), nullable=True, index=True)
    cohort_id = Column(UUID(as_uuid=True), ForeignKey("cohorts.id", ondelete="CASCADE"), nullable=True, index=True)

    title = Column(String, nullable=False)
    description = Column(String, nullable=True)

    # session_type: office_hours | workshop | masterclass | ama
    session_type = Column(String, default="office_hours")

    max_attendees = Column(Integer, default=10)
    price_usd = Column(Float, default=0.0)      # 0 = free

    scheduled_at = Column(DateTime(timezone=True), nullable=False)
    duration_minutes = Column(Integer, default=60)

    meeting_link = Column(String, nullable=True)   # Zoom / Google Meet / etc.
    recording_url = Column(String, nullable=True)  # Post-session recording

    # status: scheduled | live | completed | cancelled
    status = Column(String, default="scheduled")

    tags = Column(JSONB, server_default="[]")   # e.g. ["fundraising","pitch"]

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=text("now()"))

    attendees = relationship("GroupSessionAttendee", backref="session", cascade="all, delete-orphan")


class GroupSessionAttendee(Base):
    """Registration record for a founder attending a group session."""
    __tablename__ = "group_session_attendees"

    __table_args__ = (
        UniqueConstraint("session_id", "founder_id", name="uq_group_session_attendee"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    session_id = Column(UUID(as_uuid=True), ForeignKey("group_sessions.id", ondelete="CASCADE"), index=True)
    founder_id = Column(UUID(as_uuid=True), ForeignKey("founder_profiles.id", ondelete="CASCADE"), index=True)

    # Paystack payment reference (NULL if session is free)
    payment_reference = Column(String, nullable=True)

    # Whether the founder actually showed up
    attended = Column(Boolean, default=False)

    joined_at = Column(DateTime(timezone=True), server_default=text("now()"))
