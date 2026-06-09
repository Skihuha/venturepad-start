from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from typing import Optional
from pydantic import BaseModel
import secrets
import uuid
from datetime import datetime, timedelta
import redis.asyncio as aioredis

from app.database import get_db
from app.auth import get_current_user
from app.config import settings
from app.models.users import User, FounderProfile, AuthToken
from app.schemas.users import UserBase, UserWithProfile

router = APIRouter()
redis_client = aioredis.from_url(settings.REDIS_URL, decode_responses=True)


class OTPSendRequest(BaseModel):
    email: str


class OTPVerifyRequest(BaseModel):
    email: str
    code: str


class VerifyEmailRequest(BaseModel):
    token: str


class WelcomeRequest(BaseModel):
    """Called by frontend after Supabase signup to trigger welcome + verify email."""
    email: str
    full_name: str
    role: str = "founder"


class OAuthRequest(BaseModel):
    access_token: str
    email: str
    full_name: str


# ── Helpers ───────────────────────────────────────────────────────────────────

async def _send_otp(email: str, code: str) -> bool:
    try:
        from app.services.resend_service import send_login_otp_email
        return await send_login_otp_email(email, code)
    except Exception as e:
        print(f"[OTP EMAIL FAIL] {e}")
        return False


# ── OTP: send ─────────────────────────────────────────────────────────────────

@router.post("/otp/send")
async def send_otp(body: OTPSendRequest):
    """
    Send a 6-digit OTP to the requested email.
    """
    if not settings.EMAIL_OTP_ENABLED:
        return {
            "sent": False,
            "disabled": True,
            "message": "Email OTP is off until the sending domain is configured.",
        }

    code = f"{secrets.randbelow(1_000_000):06d}"
    
    # Store OTP in Redis with a 10-minute expiry (600 seconds)
    redis_key = f"otp:{body.email}"
    await redis_client.setex(redis_key, 600, code)

    sent = await _send_otp(body.email, code)
    if not sent:
        print(f"[OTP FALLBACK] {body.email} → {code}")

    return {"sent": True, "message": "Verification code sent to your email"}


# ── OTP: verify ───────────────────────────────────────────────────────────────

@router.post("/otp/verify")
async def verify_otp(body: OTPVerifyRequest):
    """Verify OTP."""
    if not settings.EMAIL_OTP_ENABLED:
        return {"verified": True, "disabled": True}

    redis_key = f"otp:{body.email}"
    stored_code = await redis_client.get(redis_key)

    if not stored_code:
        raise HTTPException(status_code=400, detail="No code found or code has expired. Please request a new one.")
    
    if stored_code != body.code.strip():
        raise HTTPException(status_code=400, detail="Incorrect code. Please try again.")

    await redis_client.delete(redis_key)
    return {"verified": True}


# ── Google OAuth Endpoint ─────────────────────────────────────────────────────

@router.post("/oauth/google")
async def oauth_google(body: OAuthRequest, db: AsyncSession = Depends(get_db)):
    """
    Authenticate or register a user via Google OAuth (Supabase integration).
    """
    # Check if user already exists
    result = await db.execute(select(User).where(User.email == body.email))
    user = result.scalars().first()
    
    if not user:
        # Create a new user with Google Auth provider details
        user = User(
            id=uuid.uuid4(),
            email=body.email,
            role="founder"
        )
        db.add(user)
        await db.commit()
        
        # Create default profile
        profile = FounderProfile(
            user_id=user.id,
            full_name=body.full_name,
            startup_name=f"{body.full_name}'s Startup"
        )
        db.add(profile)
        await db.commit()
    
    return {
        "authenticated": True,
        "user": {
            "id": str(user.id),
            "email": user.email,
            "role": user.role,
            "full_name": body.full_name
        }
    }



# ── Email verification (post-signup) ─────────────────────────────────────────

@router.post("/send-verification")
async def send_verification(body: WelcomeRequest, db: AsyncSession = Depends(get_db)):
    """
    Called by frontend after Supabase signup.
    - Sends a welcome + email-verify link for founders/advisors.
    """
    try:
        from app.services.resend_service import send_verification_email, send_welcome_email
        from app.config import settings

        token = secrets.token_urlsafe(32)
        expires_at = datetime.utcnow() + timedelta(hours=24)
        
        new_token = AuthToken(email=body.email, token=token, token_type='verify', expires_at=expires_at)
        db.add(new_token)
        await db.commit()

        verify_url = f"{settings.FRONTEND_URL}/verify-email?token={token}"
        first_name = body.full_name.split()[0] if body.full_name else "there"

        await send_verification_email(body.email, first_name, verify_url)
        await send_welcome_email(body.email, first_name, body.role)

        return {"sent": True}
    except Exception as e:
        print(f"[VERIFY EMAIL FAIL] {e}")
        return {"sent": False, "error": str(e)}


@router.post("/verify-email")
async def verify_email_token(body: VerifyEmailRequest, db: AsyncSession = Depends(get_db)):
    """Consume a verification token and mark the user's email as verified."""
    result = await db.execute(
        select(AuthToken)
        .where(AuthToken.token == body.token)
        .where(AuthToken.token_type == 'verify')
    )
    record = result.scalars().first()

    if not record:
        raise HTTPException(status_code=400, detail="Invalid or expired verification link.")
    if datetime.utcnow() > record.expires_at:
        await db.delete(record)
        await db.commit()
        raise HTTPException(status_code=400, detail="This link has expired. Please request a new one.")

    email = record.email
    await db.delete(record)
    await db.commit()

    # Mark email_verified in our DB if we track it
    try:
        user_result = await db.execute(select(User).where(User.email == email))
        user = user_result.scalars().first()
        if user and hasattr(user, "email_verified"):
            user.email_verified = True
            await db.commit()
    except Exception:
        pass

    return {"verified": True, "email": email}


# ── Welcome trigger (called explicitly after profile setup) ──────────────────

@router.post("/welcome")
async def trigger_welcome(body: WelcomeRequest):
    """Send a welcome email."""
    try:
        from app.services.resend_service import send_welcome_email
        first_name = body.full_name.split()[0] if body.full_name else "there"
        await send_welcome_email(body.email, first_name, body.role)
        return {"sent": True}
    except Exception as e:
        return {"sent": False, "error": str(e)}


# ── /me ───────────────────────────────────────────────────────────────────────

@router.get("/me", response_model=UserWithProfile)
async def get_current_user_profile(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    user_id = current_user.get("id")
    u_uuid = uuid.UUID(user_id) if isinstance(user_id, str) else user_id

    query = select(User).options(selectinload(User.founder_profile)).where(User.id == u_uuid)
    result = await db.execute(query)
    user_record = result.scalars().first()

    if not user_record:
        raise HTTPException(status_code=404, detail="User not found")

    return {
        "id": str(user_record.id),
        "email": user_record.email,
        "full_name": user_record.founder_profile.full_name if user_record.founder_profile else "User",
        "role": user_record.role,
        "avatar_url": None,
        "created_at": str(user_record.created_at),
    }


@router.post("/logout")
async def logout(current_user: dict = Depends(get_current_user)):
    return {"message": "Logged out successfully"}
