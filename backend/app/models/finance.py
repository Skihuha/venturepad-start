from sqlalchemy import Column, String, DateTime, JSON, Float, ForeignKey, Integer
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.sql import text
import uuid
from datetime import datetime

from app.database import Base

class FinanceSession(Base):
    __tablename__ = "finance_sessions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    title = Column(String, default="New Financial Model")
    status = Column(String, default="active") # active | completed | archived
    
    # Store the input data (revenue, costs, etc.)
    input_data = Column(JSON, default=dict)
    
    # Store the calculated projections
    projection_data = Column(JSON, default=dict)
    
    # Audit notes from the AI
    audit_notes = Column(JSON, default=list)
    
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), onupdate=text("now()"))

class FinanceTurn(Base):
    __tablename__ = "finance_turns"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    session_id = Column(UUID(as_uuid=True), ForeignKey("finance_sessions.id"), nullable=False)
    speaker = Column(String) # user | persona
    content = Column(String)
    
    # Logic/Analysis notes
    logic_notes = Column(JSON, default=dict)
    
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
