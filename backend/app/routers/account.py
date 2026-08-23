from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import update
from sqlalchemy.orm import selectinload

from app.database import get_db
from app.auth import get_current_user
from app.models.users import User, FounderProfile
from app.models.subscriptions import Subscription
from app.schemas.account import AccountSettingsSchema, UpdateAccountSettingsSchema, NotificationPreferences

router = APIRouter()

@router.get("/settings", response_model=AccountSettingsSchema)
async def get_account_settings(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Get user account settings and subscription info.
    """
    user_id = current_user.get("id")
    
    query = select(User).options(selectinload(User.founder_profile)).where(User.id == user_id)
    result = await db.execute(query)
    user_record = result.scalars().first()
    
    if not user_record:
        raise HTTPException(status_code=404, detail="User not found")
        
    founder = user_record.founder_profile
    full_name = founder.full_name if founder else "User"
    saved_prefs = ((founder.vault_data or {}).get("notification_preferences") if founder else None) or {}

    sub_result = await db.execute(
        select(Subscription).where(
            Subscription.user_id == user_id,
            Subscription.product == "market_intel_pro",
        ).order_by(Subscription.created_at.desc())
    )
    sub = sub_result.scalars().first()
    if sub and sub.status == "active":
        subscription = {
            "plan": "pro",
            "status": sub.status,
            "current_period_end": sub.current_period_end.isoformat() if sub.current_period_end else "",
        }
    else:
        subscription = {
            "plan": "free",
            "status": sub.status if sub else "active",
            "current_period_end": sub.current_period_end.isoformat() if sub and sub.current_period_end else "",
        }

    return {
        "full_name": full_name,
        "email": user_record.email,
        "avatar_url": None,
        "notification_preferences": {
            "email_deck_analysis": saved_prefs.get("email_deck_analysis", True),
            "email_advisor_updates": saved_prefs.get("email_advisor_updates", True),
            "email_score_changes": saved_prefs.get("email_score_changes", True),
        },
        "subscription": subscription,
        "enabled_features": founder.enabled_features if founder else None,
    }

@router.put("/settings", response_model=AccountSettingsSchema)
async def update_account_settings(
    settings_data: UpdateAccountSettingsSchema,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Update user account settings.
    """
    user_id = current_user.get("id")
    
    query = select(FounderProfile).where(FounderProfile.user_id == user_id)
    result = await db.execute(query)
    founder = result.scalars().first()
    
    if not founder:
        raise HTTPException(status_code=404, detail="Profile not found")
        
    if settings_data.full_name is not None:
        founder.full_name = settings_data.full_name

    if settings_data.notification_preferences is not None:
        vault_data = dict(founder.vault_data or {})
        vault_data["notification_preferences"] = settings_data.notification_preferences.model_dump()
        founder.vault_data = vault_data
        from sqlalchemy.orm.attributes import flag_modified
        flag_modified(founder, "vault_data")

    if settings_data.enabled_features is not None:
        founder.enabled_features = settings_data.enabled_features
        from sqlalchemy.orm.attributes import flag_modified
        flag_modified(founder, "enabled_features")

    await db.commit()
    
    # Return updated settings
    return await get_account_settings(current_user, db)

@router.delete("/delete")
async def delete_account(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Delete the user's account and all associated data.
    """
    user_id = current_user.get("id")
    
    query = select(User).where(User.id == user_id)
    result = await db.execute(query)
    user_record = result.scalars().first()
    
    if not user_record:
        raise HTTPException(status_code=404, detail="User not found")
        
    await db.delete(user_record)
    await db.commit()
    
    # Needs a call to Supabase Admin API to delete auth user as well
    # Needs a call to Stripe to cancel subscription
    
    return {"message": "Account successfully deleted"}
