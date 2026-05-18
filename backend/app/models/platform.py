import uuid
from sqlalchemy import Column, String, DateTime, text, Integer, Float, ForeignKey
from sqlalchemy.dialects.postgresql import UUID, JSONB
from app.database import Base

class DashboardActivity(Base):
    __tablename__ = "dashboard_activity"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True)
    module = Column(String, nullable=False)
    action = Column(String, nullable=False, server_default="activity")
    description = Column(String, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    
class AdminAuditLog(Base):
    __tablename__ = "admin_audit_log"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    admin_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    action = Column(String, nullable=False)
    target = Column(String)
    details = Column(JSONB)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
