"""
Investor Portal — signup application + verification.

Verification is hybrid, not blanket admin approval:
  1. Reject personal email domains outright (gmail, yahoo, outlook, etc.) — an
     investor account must be signed up with a work email.
  2. If the work-email domain matches an existing InvestorListing's website
     domain, auto-verify instantly — no wait, no admin involved.
  3. Otherwise, fall into the same admin-review queue advisors already use.

This stops a founder from just picking "Investor" at signup and getting
instant deal-flow access, without making every genuinely-known investor
(the common case — most funds worth caring about are already in the
InvestorListing directory) wait on a human.
"""
import logging
import re
import uuid
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select

from app.auth import get_current_user
from app.database import get_db
from app.models.users import InvestorProfile
from app.models.investor_application import InvestorApplication
from app.models.listings import InvestorListing

logger = logging.getLogger(__name__)
router = APIRouter()

# ── Personal / free email providers — an investor account must use a work email ──
PERSONAL_EMAIL_DOMAINS = {
    "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.uk", "outlook.com",
    "hotmail.com", "hotmail.co.uk", "icloud.com", "me.com", "mac.com", "aol.com",
    "protonmail.com", "proton.me", "live.com", "msn.com", "yandex.com", "yandex.ru",
    "mail.com", "gmx.com", "gmx.de", "zoho.com", "rocketmail.com", "inbox.com",
    "fastmail.com", "hey.com", "qq.com", "163.com", "126.com", "web.de", "naver.com",
}


def _email_domain(email: str) -> str:
    return (email or "").strip().lower().split("@")[-1]


def _url_domain(url: str) -> str:
    if not url:
        return ""
    d = url.strip().lower()
    d = re.sub(r"^https?://", "", d)
    d = re.sub(r"^www\.", "", d)
    d = d.split("/")[0].split("?")[0].split(":")[0]
    return d


class InvestorApplyRequest(BaseModel):
    full_name: str
    firm_name: Optional[str] = None
    title: Optional[str] = None
    investor_type: Optional[str] = None
    linkedin_url: Optional[str] = None
    website: Optional[str] = None
    check_size_min_usd: Optional[float] = None
    check_size_max_usd: Optional[float] = None
    target_sectors: List[str] = []
    target_stages: List[str] = []
    target_geographies: List[str] = []
    target_business_models: List[str] = []


async def _get_investor(user_id: uuid.UUID, db: AsyncSession) -> InvestorProfile:
    result = await db.execute(select(InvestorProfile).where(InvestorProfile.user_id == user_id))
    profile = result.scalars().first()
    if not profile:
        profile = InvestorProfile(user_id=user_id, full_name="Investor")
        db.add(profile)
        await db.commit()
        await db.refresh(profile)
    return profile


@router.post("/apply", status_code=status.HTTP_201_CREATED)
async def apply_to_be_investor(
    application: InvestorApplyRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    user_id = uuid.UUID(current_user["id"])
    email = current_user.get("email", "")
    domain = _email_domain(email)

    if not domain or domain in PERSONAL_EMAIL_DOMAINS:
        raise HTTPException(
            status_code=400,
            detail="Please use your work email for an investor account — personal email "
                   "domains (Gmail, Yahoo, Outlook, etc.) aren't accepted.",
        )

    existing = await db.execute(select(InvestorApplication).where(InvestorApplication.user_id == user_id))
    if existing.scalars().first():
        raise HTTPException(status_code=400, detail="You have already submitted an application.")

    # Try to auto-verify against the existing investor directory.
    matched_listing = None
    listings_result = await db.execute(select(InvestorListing).where(InvestorListing.website.isnot(None)))
    for listing in listings_result.scalars().all():
        if _url_domain(listing.website) == domain:
            matched_listing = listing
            break

    auto_verified = matched_listing is not None

    new_app = InvestorApplication(
        id=uuid.uuid4(),
        user_id=user_id,
        full_name=application.full_name,
        firm_name=application.firm_name,
        title=application.title,
        work_email=email,
        linkedin_url=application.linkedin_url,
        auto_verified=auto_verified,
        matched_listing_id=matched_listing.id if matched_listing else None,
        status="approved" if auto_verified else "pending",
        reviewed_at=datetime.utcnow() if auto_verified else None,
    )
    db.add(new_app)

    profile = await _get_investor(user_id, db)
    profile.full_name = application.full_name
    profile.firm_name = application.firm_name
    profile.title = application.title
    profile.investor_type = application.investor_type
    profile.linkedin_url = application.linkedin_url
    profile.website = application.website
    profile.check_size_min_usd = application.check_size_min_usd
    profile.check_size_max_usd = application.check_size_max_usd
    profile.target_sectors = application.target_sectors
    profile.target_stages = application.target_stages
    profile.target_geographies = application.target_geographies
    profile.target_business_models = application.target_business_models
    if auto_verified:
        profile.verified = True
        profile.matched_listing_id = matched_listing.id

    await db.commit()

    return {
        "status": new_app.status,
        "auto_verified": auto_verified,
        "matched_organization": (matched_listing.organization or matched_listing.name) if matched_listing else None,
    }


@router.get("/application-status")
async def check_investor_application_status(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    user_id = uuid.UUID(current_user["id"])
    result = await db.execute(select(InvestorApplication).where(InvestorApplication.user_id == user_id))
    app = result.scalars().first()
    if not app:
        return {"status": "not_applied"}
    return {
        "status": app.status,
        "auto_verified": app.auto_verified,
        "rejection_reason": app.rejection_reason,
        "applied_at": str(app.created_at),
    }


@router.get("/profile")
async def get_investor_profile(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    profile = await _get_investor(uuid.UUID(current_user["id"]), db)
    return {
        "full_name": profile.full_name,
        "firm_name": profile.firm_name,
        "title": profile.title,
        "investor_type": profile.investor_type,
        "linkedin_url": profile.linkedin_url,
        "website": profile.website,
        "verified": profile.verified,
        "check_size_min_usd": profile.check_size_min_usd,
        "check_size_max_usd": profile.check_size_max_usd,
        "target_sectors": profile.target_sectors or [],
        "target_stages": profile.target_stages or [],
        "target_geographies": profile.target_geographies or [],
        "target_business_models": profile.target_business_models or [],
    }
