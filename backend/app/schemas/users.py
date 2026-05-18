from pydantic import BaseModel, EmailStr
from typing import Optional
from datetime import datetime
from uuid import UUID

class UserBase(BaseModel):
    id: str
    email: EmailStr
    role: str
    created_at: datetime
    
    class Config:
        from_attributes = True

class FounderProfileBase(BaseModel):
    id: str
    full_name: Optional[str] = None
    startup_name: Optional[str] = None
    readiness_score: float

    class Config:
        from_attributes = True

class UserWithProfile(BaseModel):
    id: str
    email: str
    full_name: str
    role: str
    avatar_url: Optional[str] = None
    created_at: str
