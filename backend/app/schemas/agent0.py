from pydantic import BaseModel
from typing import List, Optional, Any


class Agent0ChoiceSchema(BaseModel):
    id: str
    label: str
    weight: int


class Agent0QuestionSchema(BaseModel):
    id: int
    level: int
    level_label: str
    text: str
    humor_note: Optional[str] = None
    is_open_ended: Optional[bool] = False
    choices: List[Agent0ChoiceSchema]


class Agent0LevelSchema(BaseModel):
    level: int
    label: str
    emoji: Optional[str] = None
    tagline: Optional[str] = None
    description: Optional[str] = None
    questions: List[Agent0QuestionSchema]


class Agent0AnswerSubmit(BaseModel):
    question_id: int
    choice_id: Optional[str] = None
    text_answer: Optional[str] = None


class Agent0AnswerSchema(BaseModel):
    question_id: int
    choice_id: Optional[str] = None
    text_answer: Optional[str] = None


class Agent0SessionSchema(BaseModel):
    session_id: str
    current_question: int
    score_progress: float
    answers: List[Agent0AnswerSchema]
    archetype_preview: Optional[str] = None
    status: Optional[str] = None
    created_at: Optional[str] = None


class Agent0ReportRequest(BaseModel):
    email: Optional[str] = None


class FamousMirrorSchema(BaseModel):
    person: str
    role: Optional[str] = None
    connection: Optional[str] = None
    note: Optional[str] = None


class LevelInsightsSchema(BaseModel):
    ignition: Optional[str] = None
    build: Optional[str] = None
    raise_insight: Optional[str] = None
    legacy: Optional[str] = None


class Agent0ReportSchema(BaseModel):
    session_id: str
    archetype: str
    archetype_tag: Optional[str] = None
    archetype_description: Optional[str] = None
    # DNA Character fields (new format)
    dna_portrait: Optional[str] = None
    core_drive: Optional[str] = None
    decision_engine: Optional[str] = None
    relationship_with_failure: Optional[str] = None
    what_they_optimize_for: Optional[str] = None
    the_thing_they_wont_say: Optional[str] = None
    primary_fracture: Optional[str] = None
    avoidance_pattern: Optional[str] = None
    immediate_move: Optional[str] = None
    six_month_test: Optional[str] = None
    the_question_to_sit_with: Optional[str] = None
    investor_lens: Optional[str] = None
    # Legacy fields (backwards compat)
    headline: Optional[str] = None
    opening_hook: Optional[str] = None
    superpower: Optional[str] = None
    shadow: Optional[str] = None
    unspoken_reality: Optional[str] = None
    logic_fracture: Optional[str] = None
    avoidance_tax: Optional[str] = None
    expert_contrast: Optional[str] = None
    unlock: Optional[str] = None
    level_insights: Optional[Any] = None
    famous_mirror: Optional[Any] = None
    anti_mirror: Optional[Any] = None
    strengths: List[str]
    blind_spots: List[str]
    next_steps: List[str]
    share_url: str
    card_image_url: str
    status: Optional[str] = None
    investor_match: Optional[str] = None
    readiness_score: Optional[float] = None
    dimension_scores: Optional[Any] = None
    brutal_check: Optional[Any] = None
    investor_fit: Optional[Any] = None
    delta_progress: Optional[Any] = None


class Agent0EmailReportRequest(BaseModel):
    email: str


class Agent0CompleteRequest(BaseModel):
    """Single atomic request: all answers + email. Replaces the multi-step flow."""
    email: Optional[str] = None
    answers: List[Agent0AnswerSubmit]
    founder_stage: Optional[str] = "idea"
    founder_voice_capture: Optional[str] = None


class Agent0CompleteResponse(BaseModel):
    session_id: str
    status: str
