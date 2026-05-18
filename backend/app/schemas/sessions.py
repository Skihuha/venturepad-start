from pydantic import BaseModel
from typing import List, Optional, Dict

class SimPersonaSchema(BaseModel):
    id: str
    name: str
    type: str
    difficulty: str
    geography: str
    avatar_url: str
    description: str
    firm: Optional[str] = None
    last_investments: Optional[List[str]] = []

class SimMessageSchema(BaseModel):
    id: str
    role: str # founder, persona
    content: str
    timestamp: str

class SimSessionResponse(BaseModel):
    id: str
    persona: SimPersonaSchema
    messages: List[SimMessageSchema]
    status: str # active, ended
    started_at: str

class SimDimensionFeedback(BaseModel):
    name: str
    score: float
    feedback: str

class SimKeyMoment(BaseModel):
    moment: str
    what_worked: str = ""
    what_to_improve: str = ""

class TrustLossMoment(BaseModel):
    trigger: str    # exact quote or paraphrase from the founder that lost trust
    reason: str     # why this specific moment undermined credibility

class SimReportSchema(BaseModel):
    session_id: str
    overall_verdict: str
    score: float
    # ── 4-Step Brutal Critic Analysis ─────────────────────────────────────────
    step1_real_talk: str = ""               # What you were actually saying
    step2_broken_logic: List[str] = []      # Where reasoning breaks down
    step3_avoidance_cost: str = ""          # What you dodged & what it costs
    step4_expert_gap: List[str] = []        # What an expert would do differently
    next_session_focus: str = ""            # One specific thing to fix next
    trust_loss_moments: List[TrustLossMoment] = []   # Specific trust-breaking moments
    # ── Legacy / compatibility fields ─────────────────────────────────────────
    core_thesis: Optional[str] = ""
    critical_weak_points: Optional[List[str]] = []
    expert_founder_actions: Optional[List[str]] = []
    next_session_strategy: Optional[str] = ""

class VoiceHintSchema(BaseModel):
    id: str
    type: str # pace, filler, clarity, energy
    message: str
    timestamp: int

class VoiceSessionSchema(BaseModel):
    id: str
    status: str
    duration_seconds: float
    hints: List[VoiceHintSchema]
    report: Optional[Dict] = None # Simplified
    deep_analysis: Optional[Dict] = None
    transcript: Optional[str] = ""
    filler_instances: Optional[List[Dict]] = []

class VideoSessionSchema(BaseModel):
    id: str
    status: str
    duration_seconds: float
    report: Optional[Dict] = None
    deep_analysis: Optional[Dict] = None

