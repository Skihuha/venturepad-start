from sqlalchemy import Column, String, DateTime, ForeignKey, JSON, func, Text
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base
import uuid

class SpecializedAgentSession(Base):
    __tablename__ = "specialized_agent_sessions"
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    agent_type = Column(String, nullable=False) # e.g. "gtm", "due_diligence", "grant_writer", "legal"
    title = Column(String, nullable=True)
    status = Column(String, default="active")
    final_report = Column(JSON, nullable=True) # Will hold the final output JSON
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

class SpecializedAgentTurn(Base):
    __tablename__ = "specialized_agent_turns"
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    session_id = Column(UUID(as_uuid=True), ForeignKey("specialized_agent_sessions.id"), nullable=False)
    speaker = Column(String, nullable=False) # "user" or "persona"
    content = Column(Text, nullable=False)
    logic_notes = Column(JSON, nullable=True) # store extracted JSON from LLM
    created_at = Column(DateTime(timezone=True), server_default=func.now())
