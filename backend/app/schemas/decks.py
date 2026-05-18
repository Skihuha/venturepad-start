from pydantic import BaseModel
from typing import List, Optional, Any


class SlideFixSchema(BaseModel):
    id: str
    description: str
    resolved: bool


class SlideAnalysisSchema(BaseModel):
    slide_number: int
    slide_title: str
    verdict: str  # pass, concern, fail, pending
    reaction: str
    fixes: List[SlideFixSchema]
    thumbnail_url: str


class DeckAnalysisSchema(BaseModel):
    deck_id: str
    overall_score: float
    slides: List[SlideAnalysisSchema]
    version: int
    analyzed_at: str


class DeckUploadResponse(BaseModel):
    id: str
    filename: str
    status: str
    uploaded_at: str
    slide_count: int


class DeckPollResponse(BaseModel):
    deck_id: str
    status: str  # processing, completed, failed
    analysis: Optional[DeckAnalysisSchema] = None


class DeckBuildSlideSchema(BaseModel):
    slide_number: int
    title: str
    content_draft: str
    headline: Optional[str] = None
    bullets: Optional[List[str]] = None
    visual_direction: Optional[str] = None
    slide_job: Optional[str] = None
    quality_check: Optional[str] = None
    slide_type: Optional[str] = None
    status: str  # draft, accepted, rejected


class DeckBuildSessionSchema(BaseModel):
    id: str
    deck_mode: Optional[str] = None
    business_type: str
    investor_type: str
    slides: List[DeckBuildSlideSchema]
    created_at: str
    status: Optional[str] = None
    export_url: Optional[str] = None
    meta: Optional[dict] = None


class DeckBuildStartRequest(BaseModel):
    deck_mode: str = "light"          # light | intense
    template: str = "classic_vc"     # classic_vc | story_first | traction_led | impact_first | product_demo
    business_type: str
    investor_type: str
    funding_stage: str = "Seed"
    geography: str = "Sub-Saharan Africa"
    one_liner: str = ""
    traction_reality: str = "None yet"
    biggest_risk: str = ""
    # Intense-mode extras
    market_size: str = ""
    revenue_model: str = ""
    team_background: str = ""
    ask_amount: str = ""
    model: str = "claude"


class SlideActionRequest(BaseModel):
    action: str  # accept | reject | rewrite
    instructions: Optional[str] = None


class SlideRewriteRequest(BaseModel):
    instructions: str
