import uuid
from sqlalchemy import Column, String, DateTime, text, Integer, ForeignKey, Boolean
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from app.database import Base


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title = Column(String, nullable=False)
    message = Column(String, nullable=False)
    type = Column(String, default="info")   # info | success | warning | error
    read = Column(Boolean, default=False)
    link = Column(String, nullable=True)

    # Entity that triggered this notification (for deep-links and grouping)
    entity_type = Column(String, nullable=True)   # "advisor_request" | "message" | "deliverable" | "session" | "referral"
    entity_id = Column(String, nullable=True)     # UUID as string

    # Whether an email copy was sent
    email_sent = Column(Boolean, default=False)

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
