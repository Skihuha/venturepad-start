from pydantic import BaseModel
from typing import Optional

class NotificationSchema(BaseModel):
    id: str
    type: str
    title: str
    message: str
    read: bool
    created_at: str
    action_url: Optional[str] = None

class NotificationMarkRead(BaseModel):
    read: bool = True
