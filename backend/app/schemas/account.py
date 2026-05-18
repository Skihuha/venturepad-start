from pydantic import BaseModel
from typing import Optional

class NotificationPreferences(BaseModel):
    email_deck_analysis: bool = True
    email_advisor_updates: bool = True
    email_score_changes: bool = True

class SubscriptionInfo(BaseModel):
    plan: str # free, pro, team
    status: str # active, canceled, past_due
    current_period_end: str

class AccountSettingsSchema(BaseModel):
    full_name: str
    email: str
    avatar_url: Optional[str] = None
    notification_preferences: NotificationPreferences
    subscription: Optional[SubscriptionInfo] = None

class UpdateAccountSettingsSchema(BaseModel):
    full_name: Optional[str] = None
    avatar_url: Optional[str] = None
    notification_preferences: Optional[NotificationPreferences] = None
