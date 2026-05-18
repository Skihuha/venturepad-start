"""
Referral system router.
Founders get a unique referral link; when new users sign up via the link they earn credits.
"""

import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from pydantic import BaseModel

from app.database import get_db
from app.auth import get_current_user
from app.models.referral import ReferralCode, Referral
from app.models.users import User
from app.services import referral_service, notification_service

router = APIRouter()
logger = logging.getLogger(__name__)


class ApplyReferralBody(BaseModel):
    code: str


@router.get("/my-code")
async def get_my_referral_code(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get or generate the current user's referral code."""
    user_id = current_user["id"]

    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    ref_code = await referral_service.get_or_create_code(
        db, user_id, user.full_name or user.email or "User"
    )
    await db.commit()

    return {
        "code": ref_code.code,
        "credits_per_referral": ref_code.credits_per_referral,
        "created_at": str(ref_code.created_at),
    }


@router.post("/apply")
async def apply_referral_code(
    body: ApplyReferralBody,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Apply a referral code for the current user (called once after signup).
    Returns credits awarded or an error if the code is invalid/already used.
    """
    user_id = current_user["id"]

    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    # Check if already referred
    existing = await db.execute(
        select(Referral).where(Referral.referred_id == user_id)
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="You have already used a referral code")

    success = await referral_service.apply_referral(
        db,
        referred_user_id=user_id,
        referred_full_name=user.full_name or user.email or "A User",
        code=body.code,
    )

    if not success:
        raise HTTPException(status_code=400, detail="Invalid referral code or you cannot use your own code")

    # Notify the referrer
    try:
        ref_code_result = await db.execute(
            select(ReferralCode).where(ReferralCode.code == body.code.upper())
        )
        ref_code = ref_code_result.scalar_one_or_none()
        if ref_code:
            await notification_service.notify_referral_credited(
                db,
                referrer_id=str(ref_code.user_id),
                referred_name=user.full_name or user.email or "Someone",
                credits=ref_code.credits_per_referral,
            )
    except Exception as e:
        logger.warning(f"[Referrals] Notification failed: {e}")

    await db.commit()
    return {
        "success": True,
        "message": f"Referral applied! You earned {referral_service.WELCOME_BONUS_CREDITS} welcome credits.",
        "credits_awarded": referral_service.WELCOME_BONUS_CREDITS,
    }


@router.get("/stats")
async def get_referral_stats(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get referral stats for the current user: code, number of referrals, total credits earned."""
    user_id = current_user["id"]

    # Get the code if it exists
    code_result = await db.execute(
        select(ReferralCode).where(ReferralCode.user_id == user_id)
    )
    ref_code = code_result.scalar_one_or_none()

    if not ref_code:
        return {
            "code": None,
            "total_referrals": 0,
            "credited_referrals": 0,
            "total_credits_earned": 0,
            "referrals": [],
        }

    # Get all referrals made with this code
    refs_result = await db.execute(
        select(Referral).where(Referral.referrer_id == user_id)
    )
    referrals = refs_result.scalars().all()

    credited = [r for r in referrals if r.credits_awarded]
    total_credits = sum(r.credits_amount for r in credited)

    # Get names for display
    ref_list = []
    for r in referrals:
        user_res = await db.execute(select(User).where(User.id == r.referred_id))
        u = user_res.scalar_one_or_none()
        ref_list.append({
            "referred_name": (u.full_name or u.email) if u else "Unknown",
            "credits_awarded": r.credits_awarded,
            "credits_amount": r.credits_amount,
            "status": r.status,
            "joined_at": str(r.created_at),
        })

    return {
        "code": ref_code.code,
        "credits_per_referral": ref_code.credits_per_referral,
        "total_referrals": len(referrals),
        "credited_referrals": len(credited),
        "total_credits_earned": total_credits,
        "referrals": ref_list,
    }
