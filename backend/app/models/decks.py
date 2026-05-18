import uuid
from sqlalchemy import Column, String, DateTime, text, Float, ForeignKey, Boolean, Integer
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from app.database import Base

class DeckUpload(Base):
    __tablename__ = "deck_uploads"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    founder_id = Column(UUID(as_uuid=True), ForeignKey("founder_profiles.id", ondelete="CASCADE"), index=True)
    original_filename = Column(String)
    file_url = Column(String, nullable=False)
    slide_count = Column(Integer, default=0)
    status = Column(String, default="pending")  # pending, processing, completed, failed
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))

    analysis = relationship("DeckAnalysis", back_populates="deck", uselist=False, cascade="all, delete-orphan")

class DeckAnalysis(Base):
    __tablename__ = "deck_analyses"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    deck_id = Column(UUID(as_uuid=True), ForeignKey("deck_uploads.id", ondelete="CASCADE"), unique=True)
    founder_id = Column(UUID(as_uuid=True), ForeignKey("founder_profiles.id", ondelete="CASCADE"), index=True)
    overall_score = Column(Float)
    slides_data = Column(JSONB, server_default="[]")   # List of per-slide analysis objects
    analysis_data = Column(JSONB, server_default="{}")  # Full LLM response
    version = Column(Integer, default=1)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))

    deck = relationship("DeckUpload", back_populates="analysis")

class DeckBuildSession(Base):
    __tablename__ = "deck_build_sessions"
    
    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    founder_id = Column(UUID(as_uuid=True), ForeignKey("founder_profiles.id", ondelete="CASCADE"), index=True)
    business_type = Column(String)
    investor_type = Column(String)
    status = Column(String, default="generating")
    slides = Column(JSONB, server_default='[]')
    export_url = Column(String)
    # build_progress, generation_mode, export_theme, provider_warning, etc.
    meta = Column(JSONB, server_default=text("'{}'::jsonb"))
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
