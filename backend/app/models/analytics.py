from sqlalchemy import Column, String, DateTime, text, ForeignKey, Float, Boolean
from sqlalchemy.dialects.postgresql import UUID, JSONB
from app.database import Base

class UserSession(Base):
    __tablename__ = "user_sessions"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    session_token = Column(String, unique=True, index=True)
    ip_address = Column(String)
    user_agent = Column(String)
    referrer = Column(String)
    entry_page = Column(String)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    last_activity = Column(DateTime(timezone=True), server_default=text("now()"))
    duration_seconds = Column(Float, default=0.0)
    is_bounce = Column(Boolean, server_default=text("TRUE")) # TRUE until 2nd page visited

class PageVisit(Base):
    __tablename__ = "page_visits"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    session_id = Column(UUID(as_uuid=True), ForeignKey("user_sessions.id", ondelete="CASCADE"), index=True)
    path = Column(String, nullable=False)
    title = Column(String)
    time_spent_seconds = Column(Float, default=0.0)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
