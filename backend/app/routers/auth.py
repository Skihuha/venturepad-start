from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload
from typing import Optional
from pydantic import BaseModel
import secrets
import uuid
from datetime import datetime, timedelta

from app.database import get_db
from app.auth import get_current_user, AUTO_ADMIN_EMAILS
from app.config import settings
from app.models.users import User, FounderProfile
from app.schemas.users import UserBase, UserWithProfile

router = APIRouter()

# ── In-memory OTP store (replace with Redis for production) ──────────────────
# { email: { code, expires, type } }
_otp_store: dict = {}

# ── In-memory email-verify token store ───────────────────────────────────────
# { token: { user_id, email, expires } }
_verify_store: dict = {}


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


# ── Helpers ───────────────────────────────────────────────────────────────────

def _is_admin(email: str) -> bool:
    return email.lower() in [e.lower() for e in AUTO_ADMIN_EMAILS]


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
    Send a 6-digit OTP to any non-admin email.
    Admin emails are bypassed — they never need OTP verification.
    """
    if _is_admin(body.email):
        # Admins skip OTP entirely
        return {"sent": False, "message": "Admin accounts do not require email verification", "admin": True}

    if not settings.EMAIL_OTP_ENABLED:
        return {
            "sent": False,
            "disabled": True,
            "message": "Email OTP is off until the sending domain is configured.",
        }

    code = f"{secrets.randbelow(1_000_000):06d}"
    _otp_store[body.email] = {
        "code": code,
        "expires": datetime.utcnow() + timedelta(minutes=10),
    }

    sent = await _send_otp(body.email, code)
    if not sent:
        print(f"[OTP FALLBACK] {body.email} → {code}")

    return {"sent": True, "message": "Verification code sent to your email"}


# ── OTP: verify ───────────────────────────────────────────────────────────────

@router.post("/otp/verify")
async def verify_otp(body: OTPVerifyRequest):
    """Verify OTP. Admins are always considered verified."""
    if _is_admin(body.email):
        return {"verified": True, "admin": True}

    if not settings.EMAIL_OTP_ENABLED:
        return {"verified": True, "disabled": True}

    stored = _otp_store.get(body.email)
    if not stored:
        raise HTTPException(status_code=400, detail="No code found for this email. Please request a new one.")
    if datetime.utcnow() > stored["expires"]:
        _otp_store.pop(body.email, None)
        raise HTTPException(status_code=400, detail="Code has expired. Please request a new one.")
    if stored["code"] != body.code.strip():
        raise HTTPException(status_code=400, detail="Incorrect code. Please try again.")

    _otp_store.pop(body.email, None)
    return {"verified": True}


# ── Email verification (post-signup) ─────────────────────────────────────────

@router.post("/send-verification")
async def send_verification(body: WelcomeRequest):
    """
    Called by frontend after Supabase signup.
    - Sends a welcome + email-verify link for founders/advisors.
    - Skips for admin emails.
    """
    if _is_admin(body.email):
        return {"sent": False, "message": "Admin accounts do not require email verification"}

    try:
        from app.services.resend_service import send_verification_email, send_welcome_email
        from app.config import settings

        token = secrets.token_urlsafe(32)
        _verify_store[token] = {
            "email": body.email,
            "expires": datetime.utcnow() + timedelta(hours=24),
        }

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
    record = _verify_store.get(body.token)
    if not record:
        raise HTTPException(status_code=400, detail="Invalid or expired verification link.")
    if datetime.utcnow() > record["expires"]:
        _verify_store.pop(body.token, None)
        raise HTTPException(status_code=400, detail="This link has expired. Please request a new one.")

    email = record["email"]
    _verify_store.pop(body.token, None)

    # Mark email_verified in our DB if we track it
    try:
        result = await db.execute(select(User).where(User.email == email))
        user = result.scalars().first()
        if user and hasattr(user, "email_verified"):
            user.email_verified = True
            await db.commit()
    except Exception:
        pass

    return {"verified": True, "email": email}


# ── Welcome trigger (called explicitly after profile setup) ──────────────────

@router.post("/welcome")
async def trigger_welcome(body: WelcomeRequest):
    """Send a welcome email. Skips for admin."""
    if _is_admin(body.email):
        return {"sent": False}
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
