from pydantic import BaseModel
from typing import List, Optional

class InvestorListingSchema(BaseModel):
    id: str
    title: str
    organization: str
    category: str # grants, accelerators, vcs, angels, competitions
    sector_focus: List[str]
    geography: List[str]
    stage: List[str]
    deadline: Optional[str] = None
    amount_range: str
    url: str
    verification: str # ai_verified, human_verified, unverified
    description: str

class InvestorSearchParams(BaseModel):
    category: Optional[str] = None
    sector: Optional[str] = None
    geography: Optional[str] = None
    stage: Optional[str] = None
    query: Optional[str] = None
    page: int = 1
