from sqlalchemy import Column, String, DateTime, text, Boolean, ForeignKey, Text, Index
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base


class ErrorLog(Base):
    """
    Captured failures from founder-facing features, surfaced to admins.

    Deliberately denormalized (user_email alongside user_id) so an entry stays
    readable in the admin UI even if the user is later deleted.
    """
    __tablename__ = "error_logs"
    __table_args__ = (
        Index("ix_error_logs_created_resolved", "created_at", "resolved"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    feature = Column(String, nullable=False, index=True)   # "deck_analysis" | "simulation" | "voice" | "video" | "agent0" | "vault" | "credits"
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    user_email = Column(String, nullable=True)
    message = Column(Text, nullable=False)
    detail = Column(Text, nullable=True)   # truncated traceback / extra context
    resolved = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
