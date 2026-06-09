import uuid
from sqlalchemy import Column, String, DateTime, text, Integer, Float, ForeignKey, Boolean, Text
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from app.database import Base

class Agent0Session(Base):
    __tablename__ = "agent0_sessions"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    email = Column(String, index=True)
    status = Column(String, default="in_progress")
    current_level = Column(Integer, default=1)
    score = Column(Float, default=0.0)
    founder_stage = Column(String, default="idea")
    founder_voice_capture = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))

    answers = relationship("Agent0Answer", back_populates="session", cascade="all, delete-orphan")
    report = relationship("Agent0Report", back_populates="session", uselist=False, cascade="all, delete-orphan")

class Agent0Answer(Base):
    __tablename__ = "agent0_answers"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    session_id = Column(UUID(as_uuid=True), ForeignKey("agent0_sessions.id", ondelete="CASCADE"), index=True)
    question_id = Column(Integer, nullable=False)
    choice_id = Column(String, nullable=True)
    text_answer = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    
    session = relationship("Agent0Session", back_populates="answers")

class Agent0Report(Base):
    __tablename__ = "agent0_reports"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    session_id = Column(UUID(as_uuid=True), ForeignKey("agent0_sessions.id", ondelete="CASCADE"), unique=True)
    archetype = Column(String, nullable=False)
    strengths = Column(JSONB)
    weaknesses = Column(JSONB)
    investor_match = Column(String)
    report_data = Column(JSONB)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))

    session = relationship("Agent0Session", back_populates="report")
