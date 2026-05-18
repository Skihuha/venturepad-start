"""
Referral Service
Generates referral codes, applies referrals, and awards credits.
Code format: FIRSTNAME-XXXX (e.g., CHIDI-A3F2)
"""

import random
import string
import logging
from typing import Optional
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.models.referral import ReferralCode, Referral
from app.models.credits import UserCredits, CreditTransaction
from app.models.users import User

logger = logging.getLogger(__name__)

CREDITS_PER_REFERRAL = 50      # Credits awarded to referrer
WELCOME_BONUS_CREDITS = 25     # Bonus credits for the new user who joined via referral


def _random_suffix(length: int = 4) -> str:
    """Generate a random alphanumeric suffix."""
    return "".join(random.choices(string.ascii_uppercase + string.digits, k=length))


def _build_code(full_name: str) -> str:
    """Build a code like CHIDI-A3F2 from a full name."""
    first = (full_name or "USER").split()[0].upper()[:8]
    # Strip non-alpha characters
    first = "".join(c for c in first if c.isalpha()) or "USER"
    return f"{first}-{_random_suffix()}"


async def get_or_create_code(db: AsyncSession, user_id: str | UUID, full_name: str) -> ReferralCode:
    """Return an existing referral code or create one for this user."""
    result = await db.execute(
        select(ReferralCode).where(ReferralCode.user_id == str(user_id))
    )
    existing = result.scalar_one_or_none()
    if existing:
        return existing

    # Generate a unique code — retry on collision (extremely rare)
    for _ in range(5):
        code_str = _build_code(full_name)
        clash = await db.execute(
            select(ReferralCode).where(ReferralCode.code == code_str)
        )
        if not clash.scalar_one_or_none():
            break

    rc = ReferralCode(
        user_id=str(user_id),
        code=code_str,
        credits_per_referral=CREDITS_PER_REFERRAL,
    )
    db.add(rc)
    await db.flush()
    return rc


async def apply_referral(
    db: AsyncSession,
    referred_user_id: str | UUID,
    referred_full_name: str,
    code: str,
) -> bool:
    """
    Apply a referral code when a new user signs up.
    - Validates code exists and hasn't been used by this user
    - Creates a Referral record
    - Awards credits to the referrer
    - Optionally awards a welcome bonus to the new user
    Returns True if credits were successfully awarded.
    """
    try:
        # 1. Find the referral code
        result = await db.execute(
            select(ReferralCode).where(ReferralCode.code == code.upper())
        )
        ref_code = result.scalar_one_or_none()
        if not ref_code:
            logger.info(f"[Referral] Unknown code: {code}")
            return False

        referrer_id = ref_code.user_id

        # 2. Prevent self-referral
        if str(referrer_id) == str(referred_user_id):
            logger.info("[Referral] Self-referral attempt blocked")
            return False

        # 3. Check if this user was already referred (unique constraint)
        existing = await db.execute(
            select(Referral).where(Referral.referred_id == str(referred_user_id))
        )
        if existing.scalar_one_or_none():
            logger.info(f"[Referral] User {referred_user_id} already has a referral record")
            return False

        # 4. Create referral record
        referral = Referral(
            referrer_id=str(referrer_id),
            referred_id=str(referred_user_id),
            code=code.upper(),
            status="credited",
            credits_awarded=True,
            credits_amount=ref_code.credits_per_referral,
        )
        db.add(referral)

        # 5. Award credits to referrer
        await _award_credits(
            db,
            user_id=str(referrer_id),
            amount=ref_code.credits_per_referral,
            description=f"Referral bonus — {referred_full_name} joined via your link",
            feature="referral",
        )

        # 6. Award welcome bonus to referee
        await _award_credits(
            db,
            user_id=str(referred_user_id),
            amount=WELCOME_BONUS_CREDITS,
            description="Welcome bonus for joining via referral",
            feature="referral_welcome",
        )

        await db.flush()
        return True

    except Exception as e:
        logger.error(f"[Referral] apply_referral failed: {e}")
        return False


async def _award_credits(
    db: AsyncSession,
    user_id: str,
    amount: int,
    description: str,
    feature: str,
) -> None:
    """Add credits to a user's balance and log the transaction."""
    # Update or create balance row
    result = await db.execute(
        select(UserCredits).where(UserCredits.user_id == user_id)
    )
    user_credits = result.scalar_one_or_none()
    if user_credits:
        user_credits.balance += amount
    else:
        user_credits = UserCredits(user_id=user_id, balance=amount)
        db.add(user_credits)

    # Log the transaction
    tx = CreditTransaction(
        user_id=user_id,
        amount=amount,
        description=description,
        feature=feature,
    )
    db.add(tx)
