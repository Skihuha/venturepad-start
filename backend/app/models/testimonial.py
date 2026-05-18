"""
Testimonial Model — Client/Admin Testimonials
"""

import uuid
from datetime import datetime
from sqlalchemy import Column, String, Text, Boolean, DateTime, text as sql_text
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base


class Testimonial(Base):
    """Client/Founder Testimonials for the landing page."""
    __tablename__ = "testimonials"

    id         = Column(UUID(as_uuid=True), primary_key=True, server_default=sql_text("gen_random_uuid()"))
    text       = Column(Text, nullable=False)
    image      = Column(String, nullable=True)  # URL to profile picture
    name       = Column(String, nullable=False)
    role       = Column(String, nullable=False)
    is_active  = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=sql_text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=sql_text("now()"), onupdate=datetime.utcnow)
