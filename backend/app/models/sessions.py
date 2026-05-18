import uuid
from sqlalchemy import Column, String, DateTime, text, Integer, Float, ForeignKey, Boolean
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from app.database import Base

class SimulationSession(Base):
    __tablename__ = "simulation_sessions"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    founder_id = Column(UUID(as_uuid=True), ForeignKey("founder_profiles.id", ondelete="CASCADE"), index=True)
    persona_id = Column(String)
    difficulty = Column(String)
    geography = Column(String)
    status = Column(String, default="active")  # active, completed, abandoned
    overall_score = Column(Float)
    
    # ── ADVANCED REASONING MEMORY ──
    reasoning_state = Column(JSONB, default=dict)
    claims = Column(JSONB, default=list)
    assumptions = Column(JSONB, default=list)
    gaps = Column(JSONB, default=list)
    risk_flags = Column(JSONB, default=list)
    open_loops = Column(JSONB, default=list)
    
    # ── PROGRESSIVE INTELLIGENCE STATE ──
    current_phase = Column(Integer, default=1)           # 1: Grounding, 2: Structuring, 3: Pressure
    founder_segment = Column(String, default="unknown")  # vague, clear, overconfident, underdeveloped
    understanding_confidence = Column(Float, default=0.0) # 0.0 to 1.0
    
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))

    turns = relationship("SimulationTurn", backref="session", cascade="all, delete-orphan", order_by="SimulationTurn.created_at")

class SimulationTurn(Base):
    __tablename__ = "simulation_turns"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    session_id = Column(UUID(as_uuid=True), ForeignKey("simulation_sessions.id", ondelete="CASCADE"), index=True)
    speaker = Column(String, nullable=False)  # 'founder' or 'persona'
    content = Column(String, nullable=False)
    turn_score = Column(Float)
    logic_notes = Column(JSONB, default=dict) # NEW: store turn-specific reasoning/logic
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))

class VoiceSession(Base):
    __tablename__ = "voice_sessions"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    founder_id = Column(UUID(as_uuid=True), ForeignKey("founder_profiles.id", ondelete="CASCADE"), index=True)
    status = Column(String, default="active")
    overall_score = Column(Float)
    dimensions_score = Column(JSONB)
    pitch_context = Column(JSONB, nullable=True)   # pre-analysis context form data
    deep_analysis = Column(JSONB, nullable=True)   # full content analysis result
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))

class VideoSession(Base):
    __tablename__ = "video_sessions"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    founder_id = Column(UUID(as_uuid=True), ForeignKey("founder_profiles.id", ondelete="CASCADE"), index=True)
    status = Column(String, default="active")
    overall_score = Column(Float)
    dimensions_score = Column(JSONB)
    pitch_context = Column(JSONB, nullable=True)   # pre-analysis context form data
    deep_analysis = Column(JSONB, nullable=True)   # full content analysis result
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
