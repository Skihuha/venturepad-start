from pydantic import BaseModel
from typing import List, Optional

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
    enabled_features: Optional[List[str]] = None  # None = feature picker never completed

class UpdateAccountSettingsSchema(BaseModel):
    full_name: Optional[str] = None
    avatar_url: Optional[str] = None
    notification_preferences: Optional[NotificationPreferences] = None
    enabled_features: Optional[List[str]] = None
