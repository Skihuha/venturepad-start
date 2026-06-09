from sqlalchemy import Column, String, Integer, Boolean
from sqlalchemy.dialects.postgresql import JSONB
from app.database import Base

class Skill(Base):
    __tablename__ = "skills"

    id = Column(String, primary_key=True)
    slug = Column(String, nullable=False, unique=True)
    title = Column(String, nullable=False)
    tagline = Column(String)
    category = Column(String)
    source = Column(String)
    source_skill = Column(String)
    stages = Column(JSONB, default=list)            # e.g., ["idea", "pre_seed"]
    startup_types = Column(JSONB, default=list)     # e.g., ["for_profit"]
    business_models = Column(JSONB, default=list)   # e.g., ["all"]
    industries = Column(JSONB, default=list)        # e.g., ["all"]
    gap_tags = Column(JSONB, default=list)          # e.g., ["fundraising_readiness"]
    difficulty = Column(String)
    time_min = Column(Integer)
    ai_tools = Column(JSONB, default=list)          # e.g., ["claude", "chatgpt"]
    outcome = Column(String)
    why_now = Column(String)
    steps = Column(JSONB, default=list)            # e.g., [{"step": 1, "label": "...", "instruction": "...", "prompt": "..."}]
    featured = Column(Boolean, default=False)
    tags = Column(JSONB, default=list)              # e.g., ["investors", "outreach"]
