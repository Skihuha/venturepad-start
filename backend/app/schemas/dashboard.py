from pydantic import BaseModel
from typing import List, Optional

class ReadinessScoreSchema(BaseModel):
    overall: float
    deck_score: float
    simulation_score: float
    voice_score: float
    video_score: float
    tier: str # low, mid, high, ready
    updated_at: str
    breakdown: Optional[List[str]] = None
    dimensions: Optional[dict] = None

class ScoreHistoryEntry(BaseModel):
    score: float
    date: str
    module: str

class ReadinessHistorySchema(BaseModel):
    scores: List[ScoreHistoryEntry]

class ModuleProgressSchema(BaseModel):
    module: str
    label: str
    icon: str
    progress: int
    status: str # not_started, in_progress, completed
    last_activity: Optional[str] = None
    cta_label: str
    cta_url: str

class ActivityItemSchema(BaseModel):
    id: str
    module: str
    action: str
    description: str
    timestamp: str
