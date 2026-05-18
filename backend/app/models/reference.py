import uuid
from sqlalchemy import Column, String, DateTime, text, Integer, Float, Boolean, ForeignKey
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from app.database import Base

class ReferenceTag(Base):
    __tablename__ = "reference_tags"
    
    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    category = Column(String, index=True, nullable=False) # e.g., 'sector', 'stage', 'investor_type'
    value = Column(String, nullable=False)
    label = Column(String, nullable=False)
    active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    
class PromptCategory(Base):
    __tablename__ = "prompt_categories"
    
    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    name = Column(String, unique=True, nullable=False)
    color_code = Column(String)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
