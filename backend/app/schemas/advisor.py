from pydantic import BaseModel, HttpUrl
from typing import List, Optional

class AdvisorProfileSchema(BaseModel):
    id: str
    user_id: str
    full_name: str
    bio: str
    expertise_areas: List[str]
    sector_focus: List[str]
    hourly_rate_usd: float
    review_price_usd: float
    avatar_url: Optional[str] = None
    rating: float
    jobs_completed: int

class AdvisorMessageSchema(BaseModel):
    id: str
    sender_id: str
    sender_role: str # founder, advisor
    content: str
    created_at: str

class AdvisorJobSchema(BaseModel):
    id: str
    founder_id: str
    founder_name: str
    advisor_id: str
    service_type: str
    description: str
    status: str # pending, accepted, in_progress, delivered, completed, disputed
    files: List[dict] # {name: str, url: str}
    price_usd: float
    created_at: str
    deadline: str
    messages: List[AdvisorMessageSchema]

class AdvisorApplicationSchema(BaseModel):
    id: str
    email: str
    full_name: str
    bio: str
    expertise_areas: List[str]
    sector_focus: List[str]
    linkedin_url: HttpUrl
    portfolio_url: Optional[HttpUrl] = None
    why_join: str
    status: str # pending, approved, rejected
    rejection_reason: Optional[str] = None
    created_at: str
