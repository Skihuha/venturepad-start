import uuid
from sqlalchemy import Column, String, DateTime, text, Integer, Float, ForeignKey, Boolean
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from app.database import Base

class Prompt(Base):
    __tablename__ = "prompts"
    
    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    category_id = Column(UUID(as_uuid=True), ForeignKey("prompt_categories.id", ondelete="SET NULL"), nullable=True)
    title = Column(String, nullable=False)
    description = Column(String)
    prompt_text = Column(String, nullable=False)
    usage_count = Column(Integer, default=0)
    ai_score = Column(Float)
    source = Column(String)
    status = Column(String, default="active")
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))

class PromptSession(Base):
    __tablename__ = "prompt_sessions"
    
    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    founder_id = Column(UUID(as_uuid=True), ForeignKey("founder_profiles.id", ondelete="CASCADE"), index=True)
    prompt_id = Column(UUID(as_uuid=True), ForeignKey("prompts.id", ondelete="CASCADE"))
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    
class PromptQueue(Base):
    __tablename__ = "prompt_queue"
    
    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    raw_text = Column(String)
    source = Column(String)
    status = Column(String, default="pending")
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))

class PromptScrapeJob(Base):
    __tablename__ = "prompt_scrape_jobs"
    
    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    source = Column(String)
    items_found = Column(Integer, default=0)
    status = Column(String, default="completed")
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
