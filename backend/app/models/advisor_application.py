import uuid
from sqlalchemy import Column, String, DateTime, text, Boolean, Text
from sqlalchemy.dialects.postgresql import UUID, JSONB
from app.database import Base

class AdvisorApplication(Base):
    """
    Tracks advisor sign-up applications awaiting admin review.
    Status flow: pending -> approved | rejected
    On approval: the user's role is promoted to 'advisor' in the users table.
    """
    __tablename__ = "advisor_applications"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    # Supabase user ID — links applicant to their Supabase auth account
    user_id = Column(UUID(as_uuid=True), nullable=True, index=True)
    full_name = Column(String, nullable=False)
    bio = Column(Text, nullable=False)
    linkedin_url = Column(String, nullable=False)
    portfolio_url = Column(String, nullable=True)
    expertise_areas = Column(JSONB, default=list)
    sector_focus = Column(JSONB, default=list)
    years_experience = Column(String, nullable=True)
    geography = Column(String, nullable=True)
    why_join = Column(Text, nullable=True)
    status = Column(String, default="pending", nullable=False)  # pending | approved | rejected
    rejection_reason = Column(Text, nullable=True)
    reviewed_by = Column(UUID(as_uuid=True), nullable=True)     # admin user_id who actioned this
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
