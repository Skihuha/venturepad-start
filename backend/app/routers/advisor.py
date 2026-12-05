from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import desc, or_, func
from sqlalchemy.orm import selectinload
from typing import List, Optional
from pydantic import BaseModel
from datetime import datetime, timezone, timedelta
import logging
import uuid

logger = logging.getLogger(__name__)

from app.database import get_db
from app.auth import get_current_user, optional_user
from app.models.users import AdvisorProfile, FounderProfile, User
from app.models.advisor import (
    AdvisorRequest, AdvisorMessage, AdvisorDeliverable,
    AdvisorTransaction, AdvisorReassignment, AdvisorReview,
)
from app.models.advisor_application import AdvisorApplication
from app.models.vault import VaultFile, VaultAccessGrant, DataRoomShare
import secrets
from app.schemas.advisor import AdvisorProfileSchema, AdvisorJobSchema, AdvisorApplicationSchema
from app.services import notification_service
from sqlalchemy.orm.attributes import flag_modified

router = APIRouter()

FALLBACK_ADVISORS = [
    {
        "id": "ai-deck-architect", "full_name": "Deck Architect AI (Instant)",
        "bio": "Our brutally honest AI agent trained on thousands of VC pitch decks. Get an immediate, slide-by-slide audit without the 7-day wait.",
        "expertise": ["Pitch Decks", "Instant Review", "Brutal Honesty"],
        "expertise_areas": ["Pitch Decks", "Instant Review"],
        "rating": 5.0, "jobs_completed": 1204, "review_price_usd": 49,
        "verified": True, "geography": "Global",
        "availability_status": "available",
        "avatar_url": "https://api.dicebear.com/7.x/bottts/svg?seed=deckarchitect",
        "turnaround_days": {"standard": 0, "fast": 0, "express": 0},
        "min_founder_score": 0,
    },
    {
        "id": "fa1", "full_name": "Amara Osei-Bonsu",
        "bio": "Former VC analyst at Helios Investment Partners. Helped 40+ African startups close their seed rounds.",
        "expertise": ["Pitch Decks", "Fundraising Strategy", "Investor Relations"],
        "expertise_areas": ["Pitch Decks", "Fundraising Strategy"],
        "rating": 4.9, "jobs_completed": 41, "review_price_usd": 350,
        "verified": True, "geography": "Pan-Africa",
        "availability_status": "available",
        "avatar_url": "https://i.pravatar.cc/150?u=amara",
        "turnaround_days": {"standard": 7, "fast": 3, "express": 1},
        "min_founder_score": 80,
    },
    {
        "id": "fa2", "full_name": "Zainab Musa",
        "bio": "CFO background at two fintech exits. Specialist in DFI/grant applications and impact reporting.",
        "expertise": ["Financial Modeling", "Due Diligence", "Grant Writing"],
        "expertise_areas": ["Financial Modeling", "Due Diligence"],
        "rating": 4.8, "jobs_completed": 28, "review_price_usd": 400,
        "verified": True, "geography": "West Africa",
        "availability_status": "available",
        "avatar_url": "https://i.pravatar.cc/150?u=zainab",
        "turnaround_days": {"standard": 7, "fast": 3, "express": 1},
        "min_founder_score": 80,
    },
    {
        "id": "fa3", "full_name": "David Kamau",
        "bio": "Built distribution networks in 12 African markets. Current advisor to Catalyst Impact Ventures portfolio.",
        "expertise": ["Go-To-Market", "Africa Market Entry", "Distribution"],
        "expertise_areas": ["Go-To-Market", "Africa Market Entry"],
        "rating": 4.7, "jobs_completed": 35, "review_price_usd": 300,
        "verified": True, "geography": "East Africa",
        "availability_status": "busy",
        "avatar_url": "https://i.pravatar.cc/150?u=david",
        "turnaround_days": {"standard": 7, "fast": 3, "express": 1},
        "min_founder_score": 0,
    },
    {
        "id": "fa4", "full_name": "Fatima Al-Hassan",
        "bio": "10 years in impact investing across MENA and Sub-Saharan Africa. Deep network in DFI/development finance.",
        "expertise": ["Impact Investing", "Due Diligence Prep", "Fundraising Strategy"],
        "expertise_areas": ["Impact Investing", "Due Diligence Prep"],
        "rating": 4.8, "jobs_completed": 22, "review_price_usd": 375,
        "verified": True, "geography": "MENA / Pan-Africa",
        "availability_status": "available",
        "avatar_url": "https://i.pravatar.cc/150?u=fatima",
        "turnaround_days": {"standard": 7, "fast": 3, "express": 1},
        "min_founder_score": 0,
    },
    {
        "id": "fa5", "full_name": "Chukwuemeka Obi",
        "bio": "Serial founder with two exits. Now mentors B2B SaaS and fintech founders on product-market fit and Series A preparation.",
        "expertise": ["Product Strategy", "Series A Prep", "B2B SaaS"],
        "expertise_areas": ["Product Strategy", "Series A Prep"],
        "rating": 4.9, "jobs_completed": 19, "review_price_usd": 325,
        "verified": True, "geography": "Nigeria / West Africa",
        "availability_status": "available",
        "avatar_url": "https://i.pravatar.cc/150?u=chukwu",
        "turnaround_days": {"standard": 7, "fast": 3, "express": 1},
        "min_founder_score": 80,
    },
    {
        "id": "fa6", "full_name": "Njeri Wangari",
        "bio": "Former Safaricom innovation lead. Expert in mobile-first product design, M-Pesa integrations, and East Africa GTM.",
        "expertise": ["Mobile Product", "East Africa GTM", "Fintech"],
        "expertise_areas": ["Mobile Product", "East Africa GTM"],
        "rating": 4.6, "jobs_completed": 31, "review_price_usd": 280,
        "verified": True, "geography": "Kenya / East Africa",
        "availability_status": "available",
        "avatar_url": "https://i.pravatar.cc/150?u=njeri",
        "turnaround_days": {"standard": 7, "fast": 3, "express": 1},
        "min_founder_score": 0,
    },
]

TIER_CONFIG = {
    "standard": {"multiplier": 1.0, "days": 7, "label": "Standard (7 days)"},
    "fast":     {"multiplier": 1.5, "days": 3, "label": "Fast (3 days)"},
    "express":  {"multiplier": 2.5, "days": 1, "label": "Express (24 hrs)"},
}


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _fmt_ts(dt: datetime | None) -> str:
    if not dt:
        return ""
    return dt.strftime("%I:%M %p").lstrip("0")


def _serialize_message(m: AdvisorMessage) -> dict:
    return {
        "id": str(m.id),
        "sender_id": str(m.sender_id),
        "role": m.sender_role or "founder",
        "content": m.content,
        "file_url": m.file_url,
        "message_type": m.message_type or "text",
        "is_read_by_advisor": m.is_read_by_advisor,
        "is_read_by_founder": m.is_read_by_founder,
        "timestamp": _fmt_ts(m.created_at),
        "created_at": str(m.created_at),
    }


def _serialize_deliverable(d: AdvisorDeliverable) -> dict:
    return {
        "id": str(d.id),
        "request_id": str(d.request_id),
        "title": d.title or "",
        "description": d.description or "",
        "deliverable_type": d.deliverable_type or "document",
        "file_url": d.file_url,
        "loom_url": d.loom_url,
        "voice_url": d.voice_url,
        "video_url": d.video_url,
        "thumbnail_url": d.thumbnail_url,
        "duration_seconds": d.duration_seconds,
        "status": d.status or "submitted",
        "revision_notes": d.revision_notes,
        "submitted_at": str(d.submitted_at) if d.submitted_at else None,
        "created_at": str(d.created_at),
    }


def _serialize_job(req: AdvisorRequest, messages: list = None, deliverables: list = None) -> dict:
    return {
        "id": str(req.id),
        "founder_id": str(req.founder_id),
        "advisor_id": str(req.advisor_id) if req.advisor_id else "",
        "service_type": req.service_type or "",
        "description": req.description or "",
        "status": req.status,
        "price_usd": req.price_usd or 0.0,
        "base_price_usd": req.base_price_usd or req.price_usd or 0.0,
        "turnaround_tier": req.turnaround_tier or "standard",
        "tier_multiplier": req.tier_multiplier or 1.0,
        "revision_count": req.revision_count or 0,
        "max_revisions": req.max_revisions or 2,
        "created_at": str(req.created_at),
        "deadline": str(req.deadline) if req.deadline else None,
        "dataroom_token": (req.extra_data or {}).get("dataroom_token"),
        "dataroom_file_ids": (req.extra_data or {}).get("dataroom_file_ids", []),
        "files": [],
        "messages": [_serialize_message(m) for m in (messages or [])],
        "deliverables": [_serialize_deliverable(d) for d in (deliverables or [])],
    }


async def _get_founder_and_advisor_profiles(db: AsyncSession, user_uuid: uuid.UUID):
    """Returns (founder_profile | None, advisor_profile | None) for a user.
    Only use this when both are genuinely needed (e.g. a job could be owned by
    either) — most call sites only need one, see _get_founder_profile /
    _get_advisor_profile below, which are half the round trips."""
    fp = await db.execute(select(FounderProfile).where(FounderProfile.user_id == user_uuid))
    ap = await db.execute(select(AdvisorProfile).where(AdvisorProfile.user_id == user_uuid))
    return fp.scalars().first(), ap.scalars().first()


async def _get_founder_profile(db: AsyncSession, user_uuid: uuid.UUID):
    fp = await db.execute(select(FounderProfile).where(FounderProfile.user_id == user_uuid))
    return fp.scalars().first()


async def _get_advisor_profile(db: AsyncSession, user_uuid: uuid.UUID):
    ap = await db.execute(select(AdvisorProfile).where(AdvisorProfile.user_id == user_uuid))
    return ap.scalars().first()


# ---------------------------------------------------------------------------
# Advisor Application
# ---------------------------------------------------------------------------

class AdvisorApplyRequest(BaseModel):
    full_name: str
    bio: str
    linkedin_url: str
    portfolio_url: Optional[str] = None
    expertise_areas: List[str] = []
    sector_focus: List[str] = []
    years_experience: Optional[str] = None
    geography: Optional[str] = None
    why_join: Optional[str] = None


@router.post("/apply", status_code=status.HTTP_201_CREATED)
async def apply_to_be_advisor(
    application: AdvisorApplyRequest,
    current_user: dict = Depends(optional_user),
    db: AsyncSession = Depends(get_db),
):
    user_id = uuid.UUID(current_user["id"]) if current_user else None

    if user_id:
        existing = await db.execute(
            select(AdvisorApplication).where(AdvisorApplication.user_id == user_id)
        )
        existing_app = existing.scalars().first()
        if existing_app:
            if existing_app.status in ("pending", "approved"):
                raise HTTPException(
                    status_code=400,
                    detail=f"You already have a{'n' if existing_app.status == 'approved' else ''} {existing_app.status} application.",
                )
            # status == "rejected" — resubmission. Reuse the row rather than
            # blocking forever; reset it back into the review queue.
            existing_app.full_name = application.full_name
            existing_app.bio = application.bio
            existing_app.linkedin_url = application.linkedin_url
            existing_app.portfolio_url = application.portfolio_url
            existing_app.expertise_areas = application.expertise_areas
            existing_app.sector_focus = application.sector_focus
            existing_app.years_experience = application.years_experience
            existing_app.geography = application.geography
            existing_app.why_join = application.why_join
            existing_app.status = "pending"
            existing_app.rejection_reason = None
            existing_app.reviewed_by = None
            existing_app.reviewed_at = None
            await db.commit()
            return {"message": "Application resubmitted.", "application_id": str(existing_app.id)}

    app_id = uuid.uuid4()
    new_app = AdvisorApplication(
        id=app_id,
        user_id=user_id,
        full_name=application.full_name,
        bio=application.bio,
        linkedin_url=application.linkedin_url,
        portfolio_url=application.portfolio_url,
        expertise_areas=application.expertise_areas,
        sector_focus=application.sector_focus,
        years_experience=application.years_experience,
        geography=application.geography,
        why_join=application.why_join,
        status="pending",
    )
    db.add(new_app)
    await db.commit()
    return {"message": "Application submitted.", "application_id": str(app_id)}


@router.get("/application-status")
async def check_application_status(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    user_id = uuid.UUID(current_user["id"])
    result = await db.execute(
        select(AdvisorApplication).where(AdvisorApplication.user_id == user_id)
    )
    app = result.scalars().first()
    if not app:
        return {"status": "not_applied"}
    return {
        "status": app.status,
        "rejection_reason": getattr(app, "rejection_reason", None),
        "applied_at": str(app.created_at),
    }


# ---------------------------------------------------------------------------
# Advisor Directory
# ---------------------------------------------------------------------------

@router.get("/directory")
async def list_approved_advisors(
    db: AsyncSession = Depends(get_db),
):
    from app.services.cache_service import cache
    CACHE_KEY = "advisor_directory"
    cached = await cache.get(CACHE_KEY)
    if cached:
        return cached

    result = await db.execute(
        select(AdvisorProfile)
        .order_by(AdvisorProfile.verified.desc(), AdvisorProfile.avg_rating.desc())
    )
    advisors = result.scalars().all()

    db_advisors = []
    if advisors:
        db_advisors = [
            {
                "id": str(a.id),
                "full_name": a.full_name,
                "bio": a.bio or "",
                "expertise": a.expertise or [],
                "expertise_areas": a.expertise or [],
                "verified": a.verified,
                "avatar_url": a.avatar_url,
                "linkedin_url": a.linkedin_url,
                "calendar_link": a.calendar_link,
                "years_experience": a.years_experience,
                "sector_focus": a.sector_focus or [],
                "stage_focus": a.stage_focus or [],
                "geography": a.geography or [],
                "availability_status": a.availability_status or "available",
                "avg_rating": a.avg_rating or 0.0,
                "jobs_completed": a.jobs_completed or 0,
                "review_price_usd": (a.pricing or {}).get("standard_usd") or (a.pricing or {}).get("review_usd") or 0.0,
                "pricing": a.pricing or {},
                "turnaround_days": {"standard": 7, "fast": 3, "express": 1},
                "key_win": a.key_win,
                "advising_style": a.advising_style,
                "notable_alumni": a.notable_alumni or [],
                "min_founder_score": a.min_founder_score or 0,
                "packages": a.packages or [],
            }
            for a in advisors
        ]

    result_payload = {"advisors": db_advisors + FALLBACK_ADVISORS}
    await cache.set(CACHE_KEY, result_payload, ttl=300)
    return result_payload


# ---------------------------------------------------------------------------
# Report Cross-Sell — Advisor Recommendations (J5/J7/J8)
# ---------------------------------------------------------------------------

# Report surfaces don't share vocabulary with advisor expertise tags, so each
# context maps to the expertise strings that are actually useful for it.
CONTEXT_KEYWORDS = {
    "deck": ["Pitch Decks", "Fundraising Strategy", "Financial Modeling", "Due Diligence", "Series A Prep", "Investor Relations"],
    "voice": ["Pitch Decks", "Investor Relations", "Fundraising Strategy"],
    "video": ["Pitch Decks", "Investor Relations", "Fundraising Strategy"],
    "simulation": ["Fundraising Strategy", "Investor Relations", "Due Diligence", "Series A Prep"],
    "agent0": ["Product Strategy", "Go-To-Market", "Fundraising Strategy"],
}


def _keyword_overlap(expertise: list, keywords: list) -> int:
    hay = " ".join(str(e).lower() for e in (expertise or []))
    return sum(1 for kw in keywords if kw.lower() in hay)


@router.get("/recommendations")
async def get_advisor_recommendations(
    context: str,
    limit: int = 3,
    db: AsyncSession = Depends(get_db),
    current_user: dict = Depends(get_current_user),
):
    keywords = CONTEXT_KEYWORDS.get(context.lower())
    if not keywords:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown context '{context}'. Expected one of: {list(CONTEXT_KEYWORDS)}",
        )

    directory = await list_approved_advisors(db=db)
    advisors = directory["advisors"]

    # Soft velvet-rope: hide advisors whose min_founder_score exceeds this founder's
    # real readiness score, but never let the filter empty the result set.
    founder_score = None
    try:
        from app.routers.dashboard import get_readiness_score
        readiness = await get_readiness_score(current_user=current_user, db=db)
        founder_score = readiness.get("overall") if isinstance(readiness, dict) else None
    except Exception:
        founder_score = None

    scored = [(_keyword_overlap(a.get("expertise") or a.get("expertise_areas"), keywords), a) for a in advisors]
    scored = [(s, a) for s, a in scored if s > 0]
    if not scored:
        scored = [(0, a) for a in advisors if a.get("verified")]

    def eligible(a):
        return founder_score is None or (a.get("min_founder_score") or 0) <= founder_score

    gated = [(s, a) for s, a in scored if eligible(a)]
    pool = gated if gated else scored
    pool.sort(key=lambda pair: (pair[0], pair[1].get("avg_rating") or pair[1].get("rating") or 0), reverse=True)

    return {"context": context, "advisors": [a for _, a in pool[:limit]]}


# ---------------------------------------------------------------------------
# Request / body schemas
# ---------------------------------------------------------------------------

class JobRequestBody(BaseModel):
    service_type: str
    description: str
    price_usd: float = 0.0
    turnaround_tier: str = "standard"
    vault_file_ids: List[str] = []


class MessageBody(BaseModel):
    content: str
    file_url: Optional[str] = None
    message_type: str = "text"


class DeliverableBody(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    deliverable_type: str = "document"   # document | loom_video | voice_note | video_file | link
    file_url: Optional[str] = None
    loom_url: Optional[str] = None
    voice_url: Optional[str] = None
    video_url: Optional[str] = None
    thumbnail_url: Optional[str] = None
    duration_seconds: Optional[int] = None


class RevisionRequestBody(BaseModel):
    notes: str


class ReviewBody(BaseModel):
    request_id: str
    rating: int   # 1–5
    review_text: Optional[str] = None
    is_public: bool = True


class VaultGrantBody(BaseModel):
    vault_file_id: str
    advisor_id: str
    request_id: Optional[str] = None
    access_level: str = "view"
    expires_days: Optional[int] = 30   # None = indefinite


# ---------------------------------------------------------------------------
# Advisor Jobs
# ---------------------------------------------------------------------------

@router.get("/jobs")
async def list_user_jobs(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    user_id = current_user.get("id")
    user_uuid = uuid.UUID(user_id)

    founder, advisor = await _get_founder_and_advisor_profiles(db, user_uuid)

    requests = []
    if founder:
        result = await db.execute(
            select(AdvisorRequest)
            .options(
                selectinload(AdvisorRequest.messages),
                selectinload(AdvisorRequest.deliverables),
            )
            .where(AdvisorRequest.founder_id == founder.id)
            .order_by(desc(AdvisorRequest.created_at))
        )
        requests = result.scalars().all()
    elif advisor:
        # Show jobs assigned to this advisor OR unassigned pending jobs (marketplace)
        result = await db.execute(
            select(AdvisorRequest)
            .options(
                selectinload(AdvisorRequest.messages),
                selectinload(AdvisorRequest.deliverables),
            )
            .where(
                or_(
                    AdvisorRequest.advisor_id == advisor.id,
                    # Unassigned pending jobs visible to all advisors
                    (AdvisorRequest.advisor_id == None) & (AdvisorRequest.status == "pending"),
                )
            )
            .order_by(desc(AdvisorRequest.created_at))
        )
        requests = result.scalars().all()

    return [_serialize_job(r, r.messages, r.deliverables) for r in requests]


@router.get("/jobs/{job_id}")
async def get_job_detail(
    job_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        j_uuid = uuid.UUID(job_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid job ID")

    result = await db.execute(
        select(AdvisorRequest)
        .options(
            selectinload(AdvisorRequest.messages),
            selectinload(AdvisorRequest.deliverables),
        )
        .where(AdvisorRequest.id == j_uuid)
    )
    job = result.scalars().first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    # Ownership check — this job's messages/deliverables are private between the
    # founder and the assigned advisor. Only they (or, for an unassigned pending
    # job, any advisor browsing the marketplace — same visibility as /jobs) may
    # view the detail.
    user_id = current_user.get("id")
    user_uuid = uuid.UUID(user_id)
    founder, advisor = await _get_founder_and_advisor_profiles(db, user_uuid)
    is_owner_founder = founder and job.founder_id == founder.id
    is_assigned_advisor = advisor and job.advisor_id == advisor.id
    is_marketplace_visible = advisor and job.advisor_id is None and job.status == "pending"
    if not (is_owner_founder or is_assigned_advisor or is_marketplace_visible):
        raise HTTPException(status_code=404, detail="Job not found")

    return _serialize_job(job, job.messages, job.deliverables)


@router.post("/jobs/{advisor_id}")
async def create_advisory_job(
    advisor_id: str,
    body: JobRequestBody,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    user_id = current_user.get("id")
    user_uuid = uuid.UUID(user_id)

    founder_result = await db.execute(
        select(FounderProfile).where(FounderProfile.user_id == user_uuid)
    )
    founder = founder_result.scalars().first()
    if not founder:
        raise HTTPException(status_code=400, detail="Founder profile not found")

    try:
        adv_uuid = uuid.UUID(advisor_id)
    except (ValueError, AttributeError):
        adv_uuid = None

    # Velvet-Rope Access Protocol Gating Check (Choice 3)
    min_score = 0
    advisor_name = "this advisor"
    
    fallback_adv = next((a for a in FALLBACK_ADVISORS if a["id"] == advisor_id), None)
    if fallback_adv:
        min_score = fallback_adv.get("min_founder_score") or 0
        advisor_name = fallback_adv.get("full_name") or "this advisor"
    elif adv_uuid:
        adv_res = await db.execute(
            select(AdvisorProfile).where(AdvisorProfile.id == adv_uuid)
        )
        adv_profile = adv_res.scalars().first()
        if adv_profile:
            min_score = adv_profile.min_founder_score or 0
            advisor_name = adv_profile.full_name or "this advisor"

    if min_score > 0:
        founder_score = founder.readiness_score or 0.0
        if founder_score < min_score:
            raise HTTPException(
                status_code=403,
                detail=(
                    f"🔒 Access Gated: {advisor_name} requires a minimum Pitch Simulator "
                    f"readiness score of {min_score} to book office hours. Your current "
                    f"score is {int(founder_score)}. Please complete a simulation and "
                    f"improve your score to unlock booking."
                )
            )

    tier = TIER_CONFIG.get(body.turnaround_tier, TIER_CONFIG["standard"])
    base_price = body.price_usd
    final_price = round(base_price * tier["multiplier"], 2)
    deadline = datetime.now(timezone.utc) + timedelta(days=tier["days"])

    request_id = uuid.uuid4()

    new_request = AdvisorRequest(
        id=request_id,
        founder_id=founder.id,
        advisor_id=adv_uuid,
        service_type=body.service_type,
        description=body.description,
        base_price_usd=base_price,
        price_usd=final_price,
        turnaround_tier=body.turnaround_tier,
        tier_multiplier=tier["multiplier"],
        status="review_pending",
        deadline=deadline,
    )
    db.add(new_request)

    # Auto-create a scoped data room share for this job when vault files are provided
    if body.vault_file_ids:
        try:
            vault_uuids = [uuid.UUID(fid) for fid in body.vault_file_ids]
            v_result = await db.execute(
                select(VaultFile).where(VaultFile.id.in_(vault_uuids))
            )
            vault_files = v_result.scalars().all()

            # Create a private data room share scoped to exactly these files
            dr_token = secrets.token_urlsafe(24)
            dr_share = DataRoomShare(
                founder_id=founder.id,
                token=dr_token,
                label=f"Advisor Job: {body.service_type}",
                investor_name=advisor_name,
                requires_nda=False,
                allowed_file_ids=[str(vf.id) for vf in vault_files],
                visible_sections=[],
                is_active=True,
                expires_at=deadline,  # Expires when the job deadline passes
            )
            db.add(dr_share)

            # Store token on the job for easy retrieval
            new_request.extra_data = {
                **(new_request.extra_data or {}),
                "dataroom_token": dr_token,
                "dataroom_file_ids": [str(vf.id) for vf in vault_files],
            }

            # Also post a system message in the thread so the advisor sees it
            db.add(AdvisorMessage(
                id=uuid.uuid4(),
                request_id=request_id,
                sender_id=user_uuid,
                sender_role="founder",
                message_type="system",
                content=f"📂 {len(vault_files)} document(s) shared via private data room link. Use the 'View Documents' button above to access them.",
                is_read_by_advisor=False,
                is_read_by_founder=True,
            ))
        except Exception as ve:
            logger.warning("Failed to create advisor data room: %s", ve)

    await db.commit()

    # Notify advisor via rich Resend email
    try:
        if adv_uuid:
            advisor_user_res = await db.execute(
                select(User.email, User.id).join(AdvisorProfile).where(AdvisorProfile.id == adv_uuid)
            )
            row = advisor_user_res.first()
            if row:
                adv_email, adv_user_id = row
                founder_user_res = await db.execute(select(User).where(User.id == founder.user_id))
                founder_user = founder_user_res.scalars().first()
                from app.services.resend_service import send_advisor_request_email
                import asyncio
                asyncio.create_task(send_advisor_request_email(
                    advisor_email=adv_email,
                    advisor_name=advisor_profile.full_name if advisor_profile else "Advisor",
                    founder_name=founder.full_name or "A Founder",
                    founder_email=founder_user.email if founder_user else "",
                    service_type=body.service_type,
                    brief=body.description or "",
                    price_usd=float(body.price_usd or 0),
                    job_id=str(request_id),
                ))
    except Exception as ne:
        logger.warning("Failed to send advisor request email: %s", ne)

    result = await db.execute(
        select(AdvisorRequest)
        .options(selectinload(AdvisorRequest.messages), selectinload(AdvisorRequest.deliverables))
        .where(AdvisorRequest.id == request_id)
    )
    job = result.scalars().first()
    return _serialize_job(job, job.messages, job.deliverables)


@router.patch("/jobs/{job_id}/status")
async def update_job_status(
    job_id: str,
    new_status: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        j_uuid = uuid.UUID(job_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid job ID")

    result = await db.execute(select(AdvisorRequest).where(AdvisorRequest.id == j_uuid))
    job = result.scalars().first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    allowed = ["review_pending", "review_accepted", "accepted", "declined", "in_progress", "delivered", "completed", "revision_requested"]
    if new_status not in allowed:
        raise HTTPException(status_code=400, detail=f"Invalid status. Must be one of: {allowed}")

    user_uuid = uuid.UUID(current_user["id"])
    founder, advisor = await _get_founder_and_advisor_profiles(db, user_uuid)

    is_owner_founder = founder and job.founder_id == founder.id
    is_assigned_advisor = advisor and job.advisor_id == advisor.id
    is_claiming_advisor = (
        advisor and not job.advisor_id and job.status == "pending"
        and new_status in ("accepted", "review_accepted", "declined")
    )
    if not (is_owner_founder or is_assigned_advisor or is_claiming_advisor):
        raise HTTPException(status_code=403, detail="Not authorized to update this job")

    old_status = job.status
    job.status = new_status

    # Auto-assign advisor if job is unassigned and they're accepting
    if new_status in ("accepted", "review_accepted") and advisor and not job.advisor_id:
        job.advisor_id = advisor.id

    await db.flush()

    try:
        if new_status == "review_accepted" and advisor:
            founder_res = await db.execute(
                select(FounderProfile).where(FounderProfile.id == job.founder_id)
            )
            fp = founder_res.scalars().first()
            if fp:
                founder_user = await db.execute(select(User).where(User.id == fp.user_id))
                fu = founder_user.scalars().first()
                if fu:
                    try:
                        from app.services.resend_service import send_founder_review_accepted_email
                        import asyncio
                        asyncio.create_task(send_founder_review_accepted_email(
                            founder_email=fu.email,
                            founder_name=fp.full_name or "Founder",
                            advisor_name=advisor.full_name or "Advisor",
                            service_type=job.service_type or "Review",
                            job_id=str(job.id),
                            price_usd=float(job.price_usd or 0.0),
                        ))
                    except Exception as ex:
                        logger.warning("Failed to send founder review accepted email: %s", ex)

        elif new_status == "accepted" and advisor:
            # Get advisor name
            founder_res = await db.execute(
                select(FounderProfile).where(FounderProfile.id == job.founder_id)
            )
            fp = founder_res.scalars().first()
            if fp:
                founder_user = await db.execute(select(User).where(User.id == fp.user_id))
                fu = founder_user.scalars().first()
                await notification_service.notify_job_accepted(
                    db, str(fp.user_id), advisor.full_name, job_id
                )

        elif new_status == "declined" and advisor:
            founder_res = await db.execute(
                select(FounderProfile).where(FounderProfile.id == job.founder_id)
            )
            fp = founder_res.scalars().first()
            if fp:
                await notification_service.notify_job_declined(
                    db, str(fp.user_id), advisor.full_name, job_id
                )
                # Email founder
                try:
                    fu_res = await db.execute(select(User).where(User.id == fp.user_id))
                    fu = fu_res.scalars().first()
                    if fu:
                        from app.services.resend_service import send_job_status_email
                        import asyncio as _as2
                        _as2.create_task(send_job_status_email(
                            to_email=fu.email,
                            recipient_name=fp.full_name or "Founder",
                            status="declined",
                            service_type=job.service_type or "Review",
                            other_party_name=advisor.full_name or "Advisor",
                            job_id=job_id,
                        ))
                except Exception:
                    pass
    except Exception as e:
        logger.warning("Notification failed: %s", e)

    await db.commit()
    return _serialize_job(job)


# ---------------------------------------------------------------------------
# Messaging
# ---------------------------------------------------------------------------

@router.get("/jobs/{job_id}/messages")
async def get_job_messages(
    job_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get all messages for a job and mark them as read."""
    try:
        j_uuid = uuid.UUID(job_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid job ID")

    result = await db.execute(select(AdvisorRequest).where(AdvisorRequest.id == j_uuid))
    job = result.scalars().first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    user_uuid = uuid.UUID(current_user["id"])
    founder, advisor = await _get_founder_and_advisor_profiles(db, user_uuid)

    is_owner_founder = founder and job.founder_id == founder.id
    is_assigned_advisor = advisor and job.advisor_id == advisor.id
    if not (is_owner_founder or is_assigned_advisor):
        raise HTTPException(status_code=404, detail="Job not found")

    result = await db.execute(
        select(AdvisorMessage)
        .where(AdvisorMessage.request_id == j_uuid)
        .order_by(AdvisorMessage.created_at)
    )
    messages = result.scalars().all()

    # Mark messages as read for this reader
    for m in messages:
        if founder:
            m.is_read_by_founder = True
        elif advisor:
            m.is_read_by_advisor = True

    await db.commit()

    return [_serialize_message(m) for m in messages]


@router.post("/jobs/{job_id}/messages")
async def send_workspace_message(
    job_id: str,
    body: MessageBody,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        j_uuid = uuid.UUID(job_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid job ID")

    result = await db.execute(select(AdvisorRequest).where(AdvisorRequest.id == j_uuid))
    job = result.scalars().first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
        
    if job.status == "completed":
        raise HTTPException(status_code=400, detail="Cannot send messages on a completed job.")

    user_uuid = uuid.UUID(current_user["id"])
    founder, advisor = await _get_founder_and_advisor_profiles(db, user_uuid)

    # Determine sender role: if current user's founder profile owns this job → founder, else advisor
    is_founder_sender = founder and str(job.founder_id) == str(founder.id)
    is_assigned_advisor = advisor and job.advisor_id and str(job.advisor_id) == str(advisor.id)
    is_claimable_by_advisor = advisor and not job.advisor_id and job.status == "pending"
    if not (is_founder_sender or is_assigned_advisor or is_claimable_by_advisor):
        raise HTTPException(status_code=403, detail="Not authorized to message on this job")
    sender_role = "founder" if is_founder_sender else "advisor"

    # Auto-assign advisor if job is unassigned and an advisor is sending
    if sender_role == "advisor" and advisor and not job.advisor_id:
        job.advisor_id = advisor.id
        if job.status == "pending":
            job.status = "accepted"

    now = datetime.now(timezone.utc)
    msg_id = uuid.uuid4()
    message = AdvisorMessage(
        id=msg_id,
        request_id=job.id,
        sender_id=user_uuid,
        sender_role=sender_role,
        content=body.content,
        file_url=body.file_url,
        message_type=body.message_type or "text",
        is_read_by_founder=(sender_role == "founder"),
        is_read_by_advisor=(sender_role == "advisor"),
    )
    db.add(message)
    await db.commit()

    # Fire notification in background (separate session so it can't corrupt the message tx)
    try:
        import asyncio as _asyncio
        if sender_role == "founder" and job.advisor_id:
            adv_res = await db.execute(select(AdvisorProfile).where(AdvisorProfile.id == job.advisor_id))
            adv = adv_res.scalars().first()
            if adv:
                _asyncio.create_task(
                    notification_service.notify_new_message(
                        db, str(adv.user_id),
                        (founder.full_name or "Founder") if founder else "Founder",
                        job_id, is_advisor_recipient=True,
                    )
                )
        elif sender_role == "advisor" and advisor and job.founder_id:
            fp_res = await db.execute(select(FounderProfile).where(FounderProfile.id == job.founder_id))
            fp = fp_res.scalars().first()
            if fp:
                _asyncio.create_task(
                    notification_service.notify_new_message(
                        db, str(fp.user_id),
                        advisor.full_name or "Advisor",
                        job_id, is_advisor_recipient=False,
                    )
                )
    except Exception as e:
        logger.warning("Message notification skipped: %s", e)

    # ── Email the other party ──────────────────────────────────────────────
    try:
        import asyncio as _asyncio2
        from app.services.resend_service import send_advisor_reply_to_founder, send_email
        if sender_role == "advisor" and advisor and job.founder_id:
            fp_res2 = await db.execute(select(FounderProfile).where(FounderProfile.id == job.founder_id))
            fp2 = fp_res2.scalars().first()
            if fp2:
                fu_res = await db.execute(select(User).where(User.id == fp2.user_id))
                fu = fu_res.scalars().first()
                adv_user_res = await db.execute(select(User).where(User.id == advisor.user_id))
                adv_user = adv_user_res.scalars().first()
                if fu and adv_user and body.message_type != "file":
                    _asyncio2.create_task(send_advisor_reply_to_founder(
                        founder_email=fu.email,
                        founder_name=fp2.full_name or "Founder",
                        advisor_name=advisor.full_name or "Advisor",
                        advisor_email=adv_user.email,
                        service_type=job.service_type or "Review",
                        message=body.content,
                        job_id=job_id,
                    ))
    except Exception as e2:
        logger.warning("Email reply skipped: %s", e2)

    return _serialize_message(message)


# Keep old route alias for backward compat
@router.post("/jobs/{job_id}/message")
async def send_workspace_message_alias(
    job_id: str,
    body: MessageBody,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await send_workspace_message(job_id, body, current_user, db)


# ---------------------------------------------------------------------------
# Deliverables
# ---------------------------------------------------------------------------

@router.post("/jobs/{job_id}/deliverables", status_code=status.HTTP_201_CREATED)
async def submit_deliverable(
    job_id: str,
    body: DeliverableBody,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Advisor submits a deliverable for the founder to review."""
    result = await db.execute(select(AdvisorRequest).where(AdvisorRequest.id == job_id))
    job = result.scalars().first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    user_uuid = uuid.UUID(current_user["id"])
    advisor = await _get_advisor_profile(db, user_uuid)

    if not advisor or str(job.advisor_id) != str(advisor.id):
        raise HTTPException(status_code=403, detail="Only the assigned advisor can submit deliverables")

    deliverable_id = uuid.uuid4()
    deliverable = AdvisorDeliverable(
        id=deliverable_id,
        request_id=job.id,
        title=body.title,
        description=body.description,
        deliverable_type=body.deliverable_type,
        file_url=body.file_url,
        loom_url=body.loom_url,
        voice_url=body.voice_url,
        video_url=body.video_url,
        thumbnail_url=body.thumbnail_url,
        duration_seconds=body.duration_seconds,
        status="submitted",
    )
    db.add(deliverable)

    # Update job status to delivered
    job.status = "delivered"

    # Notify founder
    try:
        founder_profile_res = await db.execute(
            select(FounderProfile).where(FounderProfile.id == job.founder_id)
        )
        fp = founder_profile_res.scalars().first()
        if fp:
            await notification_service.notify_deliverable_submitted(
                db, str(fp.user_id), advisor.full_name, job_id
            )
    except Exception as e:
        logger.warning("Deliverable notification failed: %s", e)

    await db.commit()
    return _serialize_deliverable(deliverable)


@router.get("/jobs/{job_id}/deliverables")
async def list_deliverables(
    job_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    job_result = await db.execute(select(AdvisorRequest).where(AdvisorRequest.id == job_id))
    job = job_result.scalars().first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    user_uuid = uuid.UUID(current_user["id"])
    founder, advisor = await _get_founder_and_advisor_profiles(db, user_uuid)
    is_owner_founder = founder and job.founder_id == founder.id
    is_assigned_advisor = advisor and job.advisor_id == advisor.id
    if not (is_owner_founder or is_assigned_advisor):
        raise HTTPException(status_code=404, detail="Job not found")

    result = await db.execute(
        select(AdvisorDeliverable)
        .where(AdvisorDeliverable.request_id == job_id)
        .order_by(AdvisorDeliverable.created_at)
    )
    return [_serialize_deliverable(d) for d in result.scalars().all()]


@router.patch("/jobs/{job_id}/deliverables/{deliverable_id}/accept")
async def accept_deliverable(
    job_id: str,
    deliverable_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Founder accepts the deliverable → job moves to completed."""
    d_result = await db.execute(
        select(AdvisorDeliverable).where(AdvisorDeliverable.id == deliverable_id)
    )
    deliverable = d_result.scalars().first()
    if not deliverable:
        raise HTTPException(status_code=404, detail="Deliverable not found")

    j_result = await db.execute(select(AdvisorRequest).where(AdvisorRequest.id == job_id))
    job = j_result.scalars().first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    user_uuid = uuid.UUID(current_user["id"])
    founder = await _get_founder_profile(db, user_uuid)
    if not founder or job.founder_id != founder.id:
        raise HTTPException(status_code=403, detail="Only the founder who owns this job can accept a deliverable")

    deliverable.status = "accepted"
    job.status = "completed"

    # Notify advisor
    try:
        adv_result = await db.execute(
            select(AdvisorProfile).where(AdvisorProfile.id == job.advisor_id)
        )
        adv = adv_result.scalars().first()
        if adv and founder:
            # Bump advisor stats
            adv.jobs_completed = (adv.jobs_completed or 0) + 1
            await notification_service.notify_delivery_accepted(
                db, str(adv.user_id), founder.full_name or "Founder", job_id
            )
    except Exception as e:
        logger.warning("Accept deliverable notification failed: %s", e)

    await db.commit()
    return _serialize_deliverable(deliverable)


@router.patch("/jobs/{job_id}/deliverables/{deliverable_id}/revision")
async def request_revision(
    job_id: str,
    deliverable_id: str,
    body: RevisionRequestBody,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Founder requests a revision on a deliverable."""
    d_result = await db.execute(
        select(AdvisorDeliverable).where(AdvisorDeliverable.id == deliverable_id)
    )
    deliverable = d_result.scalars().first()
    if not deliverable:
        raise HTTPException(status_code=404, detail="Deliverable not found")

    j_result = await db.execute(select(AdvisorRequest).where(AdvisorRequest.id == job_id))
    job = j_result.scalars().first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    user_uuid = uuid.UUID(current_user["id"])
    founder = await _get_founder_profile(db, user_uuid)
    if not founder or job.founder_id != founder.id:
        raise HTTPException(status_code=403, detail="Only the founder who owns this job can request a revision")

    if (job.revision_count or 0) >= (job.max_revisions or 2):
        raise HTTPException(status_code=400, detail="Maximum revisions reached for this job")

    deliverable.status = "revision_requested"
    deliverable.revision_notes = body.notes
    job.status = "revision_requested"
    job.revision_count = (job.revision_count or 0) + 1

    # Notify advisor
    try:
        user_uuid = uuid.UUID(current_user["id"])
        founder = await _get_founder_profile(db, user_uuid)
        adv_result = await db.execute(
            select(AdvisorProfile).where(AdvisorProfile.id == job.advisor_id)
        )
        adv = adv_result.scalars().first()
        if adv and founder:
            await notification_service.notify_revision_requested(
                db, str(adv.user_id), founder.full_name or "Founder", job_id
            )
    except Exception as e:
        logger.warning("Revision notification failed: %s", e)

    await db.commit()
    return _serialize_deliverable(deliverable)


# ---------------------------------------------------------------------------
# Job-level Data Room sharing (founder adds/updates files for an advisor job)
# ---------------------------------------------------------------------------

class ShareVaultBody(BaseModel):
    vault_file_ids: List[str]


@router.post("/jobs/{job_id}/share-vault")
async def share_vault_with_advisor(
    job_id: str,
    body: ShareVaultBody,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Founder shares additional vault files with the advisor on a specific job.
    If a data room already exists for this job, adds the new files to it.
    If none exists, creates a new one.
    """
    user_uuid = uuid.UUID(current_user["id"])
    founder = await _get_founder_profile(db, user_uuid)
    if not founder:
        raise HTTPException(status_code=403, detail="Only founders can share vault files")

    j_uuid = uuid.UUID(job_id)
    job_res = await db.execute(select(AdvisorRequest).where(AdvisorRequest.id == j_uuid, AdvisorRequest.founder_id == founder.id))
    job = job_res.scalars().first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    vault_uuids = [uuid.UUID(fid) for fid in body.vault_file_ids]
    v_result = await db.execute(select(VaultFile).where(VaultFile.id.in_(vault_uuids)))
    vault_files = v_result.scalars().all()
    if not vault_files:
        raise HTTPException(status_code=400, detail="No valid vault files found")

    extra = dict(job.extra_data or {})
    existing_token = extra.get("dataroom_token")
    existing_file_ids = extra.get("dataroom_file_ids", [])

    if existing_token:
        # Update the existing data room share — add new file IDs
        share_res = await db.execute(select(DataRoomShare).where(DataRoomShare.token == existing_token))
        share = share_res.scalars().first()
        if share:
            new_ids = list(set(existing_file_ids + [str(vf.id) for vf in vault_files]))
            share.allowed_file_ids = new_ids
            extra["dataroom_file_ids"] = new_ids
            job.extra_data = extra
            flag_modified(job, "extra_data")
            await db.commit()
            token = existing_token
        else:
            existing_token = None  # Share was deleted, recreate

    if not existing_token:
        # Create a fresh data room share for this job
        token = secrets.token_urlsafe(24)
        all_file_ids = list(set(existing_file_ids + [str(vf.id) for vf in vault_files]))
        dr_share = DataRoomShare(
            founder_id=founder.id,
            token=token,
            label=f"Advisor Job: {job.service_type}",
            requires_nda=False,
            allowed_file_ids=all_file_ids,
            visible_sections=[],
            is_active=True,
        )
        db.add(dr_share)
        extra["dataroom_token"] = token
        extra["dataroom_file_ids"] = all_file_ids
        job.extra_data = extra
        flag_modified(job, "extra_data")

    # Post a system message in the thread
    new_names = ", ".join(vf.display_name or vf.filename for vf in vault_files)
    db.add(AdvisorMessage(
        id=uuid.uuid4(),
        request_id=j_uuid,
        sender_id=user_uuid,
        sender_role="founder",
        message_type="system",
        content=f"📂 Shared {len(vault_files)} additional document(s) via data room: {new_names}",
        is_read_by_advisor=False,
        is_read_by_founder=True,
    ))
    await db.commit()

    return {
        "dataroom_token": token,
        "dataroom_url": f"/?d={token}",  # the host only serves "/" on a fresh load
        "files_shared": len(vault_files),
    }


# ---------------------------------------------------------------------------
# Vault Access Grants
# ---------------------------------------------------------------------------

@router.post("/vault/grants", status_code=status.HTTP_201_CREATED)
async def grant_vault_access(
    body: VaultGrantBody,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Founder grants an advisor time-limited access to a vault file."""
    user_uuid = uuid.UUID(current_user["id"])
    founder = await _get_founder_profile(db, user_uuid)
    if not founder:
        raise HTTPException(status_code=403, detail="Only founders can grant vault access")

    # Verify the vault file belongs to this founder
    vf_result = await db.execute(
        select(VaultFile).where(
            VaultFile.id == body.vault_file_id,
            VaultFile.founder_id == founder.id,
        )
    )
    vf = vf_result.scalars().first()
    if not vf:
        raise HTTPException(status_code=404, detail="Vault file not found or access denied")

    expires_at = None
    if body.expires_days is not None:
        expires_at = datetime.now(timezone.utc) + timedelta(days=body.expires_days)

    grant = VaultAccessGrant(
        vault_file_id=body.vault_file_id,
        advisor_id=body.advisor_id,
        request_id=body.request_id or None,
        granted_by_founder_id=founder.id,
        access_level=body.access_level,
        expires_at=expires_at,
    )
    db.add(grant)

    # Notify advisor
    try:
        adv_result = await db.execute(
            select(AdvisorProfile).where(AdvisorProfile.id == body.advisor_id)
        )
        adv = adv_result.scalars().first()
        if adv:
            await notification_service.notify_vault_access_granted(
                db, str(adv.user_id), founder.full_name or "Founder",
                vf.filename, body.request_id or ""
            )
    except Exception as e:
        logger.warning("Vault grant notification failed: %s", e)

    await db.commit()
    return {
        "id": str(grant.id),
        "vault_file_id": str(grant.vault_file_id),
        "advisor_id": str(grant.advisor_id),
        "access_level": grant.access_level,
        "expires_at": str(grant.expires_at) if grant.expires_at else None,
        "filename": vf.filename,
        "file_url": vf.file_url,
    }


@router.get("/vault/grants")
async def list_vault_grants(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List vault grants — founders see grants they've made, advisors see grants they've received."""
    user_uuid = uuid.UUID(current_user["id"])
    founder, advisor = await _get_founder_and_advisor_profiles(db, user_uuid)

    now = datetime.now(timezone.utc)

    if founder:
        result = await db.execute(
            select(VaultAccessGrant)
            .where(
                VaultAccessGrant.granted_by_founder_id == founder.id,
                VaultAccessGrant.revoked_at == None,
            )
        )
    elif advisor:
        result = await db.execute(
            select(VaultAccessGrant)
            .where(
                VaultAccessGrant.advisor_id == advisor.id,
                VaultAccessGrant.revoked_at == None,
            )
        )
    else:
        return []

    grants = result.scalars().all()
    output = []
    for g in grants:
        # Check if expired
        is_expired = g.expires_at and g.expires_at < now
        vf_res = await db.execute(select(VaultFile).where(VaultFile.id == g.vault_file_id))
        vf = vf_res.scalars().first()
        output.append({
            "id": str(g.id),
            "vault_file_id": str(g.vault_file_id),
            "advisor_id": str(g.advisor_id),
            "request_id": str(g.request_id) if g.request_id else None,
            "access_level": g.access_level,
            "expires_at": str(g.expires_at) if g.expires_at else None,
            "is_expired": is_expired,
            "created_at": str(g.created_at),
            "filename": vf.filename if vf else "",
            "file_url": vf.file_url if vf and not is_expired else None,
        })

    return output


@router.delete("/vault/grants/{grant_id}")
async def revoke_vault_access(
    grant_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    user_uuid = uuid.UUID(current_user["id"])
    founder = await _get_founder_profile(db, user_uuid)

    result = await db.execute(
        select(VaultAccessGrant).where(VaultAccessGrant.id == grant_id)
    )
    grant = result.scalars().first()
    if not grant:
        raise HTTPException(status_code=404, detail="Grant not found")

    if not founder or str(grant.granted_by_founder_id) != str(founder.id):
        raise HTTPException(status_code=403, detail="Only the granting founder can revoke access")

    grant.revoked_at = datetime.now(timezone.utc)
    await db.commit()
    return {"message": "Access revoked"}


# ---------------------------------------------------------------------------
# Reviews
# ---------------------------------------------------------------------------

@router.post("/reviews", status_code=status.HTTP_201_CREATED)
async def submit_review(
    body: ReviewBody,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Founder submits a star rating + review after a completed job."""
    if body.rating < 1 or body.rating > 5:
        raise HTTPException(status_code=400, detail="Rating must be between 1 and 5")

    user_uuid = uuid.UUID(current_user["id"])
    founder = await _get_founder_profile(db, user_uuid)
    if not founder:
        raise HTTPException(status_code=403, detail="Only founders can submit reviews")

    # Verify the job
    j_result = await db.execute(
        select(AdvisorRequest).where(
            AdvisorRequest.id == body.request_id,
            AdvisorRequest.founder_id == founder.id,
        )
    )
    job = j_result.scalars().first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found or access denied")

    if job.status not in ("completed", "delivered"):
        raise HTTPException(status_code=400, detail="Job must be completed before reviewing")

    # Check for duplicate
    existing = await db.execute(
        select(AdvisorReview).where(AdvisorReview.request_id == body.request_id)
    )
    if existing.scalars().first():
        raise HTTPException(status_code=400, detail="You have already reviewed this job")

    review = AdvisorReview(
        request_id=body.request_id,
        founder_id=founder.id,
        advisor_id=job.advisor_id,
        rating=body.rating,
        review_text=body.review_text,
        is_public=body.is_public,
    )
    db.add(review)

    # Recalculate advisor avg_rating
    try:
        adv_result = await db.execute(
            select(AdvisorProfile).where(AdvisorProfile.id == job.advisor_id)
        )
        adv = adv_result.scalars().first()
        if adv:
            reviews_result = await db.execute(
                select(func.avg(AdvisorReview.rating)).where(
                    AdvisorReview.advisor_id == job.advisor_id
                )
            )
            new_avg = reviews_result.scalar() or body.rating
            adv.avg_rating = round(float(new_avg), 2)
    except Exception as e:
        logger.warning("Failed to update avg_rating: %s", e)

    await db.commit()
    return {
        "id": str(review.id),
        "request_id": body.request_id,
        "rating": body.rating,
        "review_text": body.review_text,
    }


@router.get("/advisors/{advisor_id}/reviews")
async def get_advisor_reviews(
    advisor_id: str,
    db: AsyncSession = Depends(get_db),
):
    """Public endpoint — returns approved reviews for an advisor's profile page."""
    result = await db.execute(
        select(AdvisorReview)
        .where(
            AdvisorReview.advisor_id == advisor_id,
            AdvisorReview.is_public == True,
        )
        .order_by(desc(AdvisorReview.created_at))
    )
    reviews = result.scalars().all()
    return [
        {
            "id": str(r.id),
            "rating": r.rating,
            "review_text": r.review_text,
            "created_at": str(r.created_at),
        }
        for r in reviews
    ]


# ---------------------------------------------------------------------------
# File Upload
# ---------------------------------------------------------------------------

@router.post("/upload")
async def upload_advisor_docs(
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
):
    return {"message": "File received", "file_url": f"uploads/advisor/{file.filename}"}


@router.post("/panel/photo")
async def upload_advisor_photo(
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Upload advisor profile photo; stores in Supabase Storage and saves URL."""
    import io, re
    user_uuid = uuid.UUID(current_user["id"])

    # Validate file type
    allowed = {"image/jpeg", "image/png", "image/webp"}
    if file.content_type not in allowed:
        raise HTTPException(status_code=400, detail="Only JPEG, PNG, or WEBP images are allowed")

    contents = await file.read()
    if len(contents) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Photo must be under 5 MB")

    ext = file.filename.rsplit(".", 1)[-1].lower() if "." in (file.filename or "") else "jpg"
    storage_path = f"advisor-photos/{current_user['id']}.{ext}"

    # Try Supabase Storage upload
    try:
        from app.config import settings as _s
        from supabase import create_client
        _sb = create_client(_s.SUPABASE_URL, _s.SUPABASE_SERVICE_ROLE_KEY)
        # Remove existing file silently
        try:
            _sb.storage.from_("advisor-photos").remove([f"{current_user['id']}.{ext}"])
        except Exception:
            pass
        _sb.storage.from_("advisor-photos").upload(
            path=storage_path,
            file=io.BytesIO(contents),
            file_options={"content-type": file.content_type, "upsert": "true"},
        )
        public_url = _sb.storage.from_("advisor-photos").get_public_url(storage_path)
    except Exception as upload_err:
        logger.error("Advisor photo Supabase upload failed: %s", upload_err)
        raise HTTPException(status_code=500, detail="Photo upload failed — please try a URL instead")

    # Save URL to advisor profile
    result = await db.execute(select(AdvisorProfile).where(AdvisorProfile.user_id == user_uuid))
    advisor = result.scalars().first()
    if advisor:
        advisor.avatar_url = public_url
        await db.commit()

    return {"url": public_url}


class DisputeRequest(BaseModel):
    reason: str
    details: Optional[str] = None


@router.post("/jobs/{job_id}/dispute")
async def raise_job_dispute(
    job_id: str,
    body: DisputeRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Raise a dispute on a job — flags for admin review."""
    user_uuid = uuid.UUID(current_user["id"])

    job_res = await db.execute(select(AdvisorRequest).where(AdvisorRequest.id == uuid.UUID(job_id)))
    job = job_res.scalars().first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    # Verify requester is either the founder or the advisor
    founder, advisor = await _get_founder_and_advisor_profiles(db, user_uuid)
    is_advisor = advisor and job.advisor_id == advisor.id
    is_founder = founder and job.founder_id == founder.id

    if not is_advisor and not is_founder:
        raise HTTPException(status_code=403, detail="Not your job")

    # Flag dispute in job extra_data
    job.extra_data = {**(job.extra_data or {}), "dispute": {
        "raised_by": "advisor" if is_advisor else "founder",
        "reason": body.reason,
        "details": body.details or "",
        "raised_at": datetime.utcnow().isoformat(),
        "status": "open",
    }}
    flag_modified(job, "extra_data")
    await db.commit()

    # Notify admins (fire-and-forget)
    try:
        from app.services.notification_service import create_notification
        # We can't easily get all admin IDs here — log it at minimum
        logger.info("Job %s disputed by %s: %s", job_id, "advisor" if is_advisor else "founder", body.reason)
    except Exception:
        pass

    return {"message": "Dispute raised. Our team will review within 48 hours.", "job_id": job_id}


# ---------------------------------------------------------------------------
# Advisor Panel — Advisor's own command center
# ---------------------------------------------------------------------------

@router.get("/panel")
async def get_advisor_panel(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    user_id = uuid.UUID(current_user["id"])

    advisor_result = await db.execute(
        select(AdvisorProfile).where(AdvisorProfile.user_id == user_id)
    )
    advisor = advisor_result.scalars().first()
    if not advisor:
        return {
            "advisor": {"id": "", "full_name": "Advisor", "bio": "", "expertise": []},
            "today_focus": {"high_value_count": 0, "urgent_count": 0, "pending_new": 0, "overdue_count": 0},
            "job_counts": {"new": 0, "active": 0, "delivered": 0},
            "jobs": {"new": [], "active": [], "delivered": [], "deals_of_month": []},
            "performance": {"response_rate": 100, "delivery_rate": 100, "total_completed": 0, "overdue_count": 0},
            "earnings": {"total_earned": 0, "pending_payout": 0, "projected": 0},
            "workload": {"active_count": 0, "can_take_more": True, "capacity_pct": 0},
            "reputation": {"total_completed": 0, "badges": [], "repeat_client_rate": 0},
            "suggestions": [{"type": "tip", "text": "Your advisor profile is being set up."}],
        }

    jobs_result = await db.execute(
        select(AdvisorRequest)
        .options(
            selectinload(AdvisorRequest.messages),
            selectinload(AdvisorRequest.deliverables),
        )
        .where(
            or_(
                AdvisorRequest.advisor_id == advisor.id,
                # Unassigned new jobs — visible in the marketplace
                (AdvisorRequest.advisor_id == None) & (AdvisorRequest.status.in_(["pending", "review_pending"])),
            )
        )
        .order_by(desc(AdvisorRequest.created_at))
    )
    all_jobs = jobs_result.scalars().all()

    now = datetime.utcnow()

    def job_badges(j):
        badges = []
        if (j.price_usd or 0) >= 400:
            badges.append("High Value")
        if j.turnaround_tier == "express":
            badges.append("Express")
        elif j.turnaround_tier == "fast":
            badges.append("Fast Track")
        if j.deadline and (j.deadline.replace(tzinfo=None) - now).days <= 2:
            badges.append("Urgent")
        return badges

    def serialize(j):
        unread_count = sum(1 for m in (j.messages or []) if not m.is_read_by_advisor)
        return {
            "id": str(j.id),
            "service_type": j.service_type or "Review",
            "description": j.description or "",
            "status": j.status,
            "price_usd": j.price_usd or 0.0,
            "turnaround_tier": j.turnaround_tier or "standard",
            "deadline": str(j.deadline) if j.deadline else None,
            "created_at": str(j.created_at),
            "badges": job_badges(j),
            "revision_count": j.revision_count or 0,
            "unread_messages": unread_count,
            "deliverables_count": len(j.deliverables or []),
            "days_until_deadline": (
                (j.deadline.replace(tzinfo=None) - now).days
                if j.deadline else None
            ),
        }

    new_jobs = [j for j in all_jobs if j.status in ("pending", "review_pending", "review_accepted")]
    active_jobs = [j for j in all_jobs if j.status in ("accepted", "in_progress", "revision_requested")]
    delivered_jobs = [j for j in all_jobs if j.status in ("delivered", "completed")]

    total = len(all_jobs)
    responded = len([j for j in all_jobs if j.status not in ("pending", "review_pending")])
    response_rate = round(responded / total * 100) if total > 0 else 100
    delivery_rate = round(len(delivered_jobs) / total * 100) if total > 0 else 100

    total_earned = sum(j.price_usd or 0 for j in delivered_jobs)
    pending_payout = sum(j.price_usd or 0 for j in active_jobs)

    overdue = [j for j in active_jobs if j.deadline and j.deadline.replace(tzinfo=None) < now]
    urgent_new = [j for j in new_jobs if j.deadline and (j.deadline.replace(tzinfo=None) - now).days <= 3]
    high_value_new = sorted(new_jobs, key=lambda x: x.price_usd or 0, reverse=True)[:5]

    suggestions = []
    if response_rate < 80:
        suggestions.append({"type": "warning", "text": f"Your response rate is {response_rate}% — try to accept or decline requests faster."})
    elif response_rate >= 95:
        suggestions.append({"type": "tip", "text": "Excellent response rate! You're eligible for Top Advisor badge."})
    if delivery_rate < 90:
        suggestions.append({"type": "warning", "text": "On-time delivery is below 90%. Late deliveries reduce repeat business."})
    if len(new_jobs) == 0:
        suggestions.append({"type": "tip", "text": "No new requests right now. Update your availability status to attract more founders."})
    if not suggestions:
        suggestions.append({"type": "tip", "text": "You're performing well across all metrics. Keep up the momentum!"})

    badges = []
    if response_rate >= 90:
        badges.append({"name": "Response Champion", "icon": "zap", "color": "green"})
    if delivery_rate >= 95:
        badges.append({"name": "On-Time Expert", "icon": "check-circle", "color": "blue"})
    if len(delivered_jobs) >= 10:
        badges.append({"name": "Seasoned Advisor", "icon": "award", "color": "purple"})
    if total_earned >= 1000:
        badges.append({"name": "Top Earner", "icon": "dollar-sign", "color": "amber"})
    if len(overdue) == 0 and total > 0:
        badges.append({"name": "Zero Overdue", "icon": "shield", "color": "teal"})

    deals = sorted(new_jobs + active_jobs, key=lambda x: x.price_usd or 0, reverse=True)[:5]

    return {
        "advisor": {
            "id": str(advisor.id),
            "full_name": advisor.full_name or "Advisor",
            "bio": advisor.bio or "",
            "expertise": advisor.expertise or [],
            "availability_status": advisor.availability_status or "available",
            "avg_rating": advisor.avg_rating or 0.0,
            "jobs_completed": advisor.jobs_completed or 0,
            "avatar_url": advisor.avatar_url or "",
            "linkedin_url": advisor.linkedin_url or "",
            "portfolio_url": advisor.portfolio_url or "",
            "calendar_link": advisor.calendar_link or "",
            "years_experience": advisor.years_experience or 0,
            "sector_focus": advisor.sector_focus or [],
            "stage_focus": advisor.stage_focus or [],
            "geography": advisor.geography or [],
            "key_win": advisor.key_win or "",
            "advising_style": advisor.advising_style or "",
            "notable_alumni": advisor.notable_alumni or [],
            "min_founder_score": advisor.min_founder_score or 0,
            "packages": advisor.packages or [],
            "vetting_sweet_spot": advisor.vetting_sweet_spot or "",
            "vetting_experience": advisor.vetting_experience or "",
            "vetting_milestone": advisor.vetting_milestone or "",
            "vetting_philosophy": advisor.vetting_philosophy or "",
            "extra_data": advisor.extra_data or {},
            "video_intro_url": (advisor.extra_data or {}).get("video_intro_url", ""),
        },
        "today_focus": {
            "high_value_count": len(high_value_new),
            "urgent_count": len(urgent_new),
            "pending_new": len(new_jobs),
            "overdue_count": len(overdue),
        },
        "job_counts": {
            "new": len(new_jobs),
            "active": len(active_jobs),
            "delivered": len(delivered_jobs),
        },
        "jobs": {
            "new": [serialize(j) for j in new_jobs],
            "active": [serialize(j) for j in active_jobs],
            "delivered": [serialize(j) for j in delivered_jobs],
            "deals_of_month": [serialize(j) for j in deals],
        },
        "performance": {
            "response_rate": response_rate,
            "delivery_rate": delivery_rate,
            "total_completed": len(delivered_jobs),
            "overdue_count": len(overdue),
        },
        "earnings": {
            "total_earned": round(total_earned, 2),
            "pending_payout": round(pending_payout, 2),
            "projected": round(total_earned + pending_payout * 0.9, 2),
        },
        "workload": {
            "active_count": len(active_jobs),
            "can_take_more": len(active_jobs) < (advisor.max_active_jobs or 5),
            "capacity_pct": min(round(len(active_jobs) / (advisor.max_active_jobs or 5) * 100), 100),
        },
        "reputation": {
            "total_completed": len(delivered_jobs),
            "badges": badges,
            "avg_rating": advisor.avg_rating or 0.0,
            "repeat_client_rate": 0,
        },
        "suggestions": suggestions,
    }


class UpdateAdvisorProfileRequest(BaseModel):
    full_name: Optional[str] = None
    bio: Optional[str] = None
    expertise: Optional[List[str]] = None
    avatar_url: Optional[str] = None
    linkedin_url: Optional[str] = None
    portfolio_url: Optional[str] = None
    calendar_link: Optional[str] = None
    years_experience: Optional[int] = None
    sector_focus: Optional[List[str]] = None
    stage_focus: Optional[List[str]] = None
    geography: Optional[List[str]] = None
    key_win: Optional[str] = None
    advising_style: Optional[str] = None
    notable_alumni: Optional[List[str]] = None
    min_founder_score: Optional[int] = None
    packages: Optional[List[dict]] = None
    vetting_sweet_spot: Optional[str] = None
    vetting_experience: Optional[str] = None
    vetting_milestone: Optional[str] = None
    vetting_philosophy: Optional[str] = None
    availability_status: Optional[str] = None
    video_intro_url: Optional[str] = None


@router.put("/profile")
async def update_advisor_profile(
    body: UpdateAdvisorProfileRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update advisor profile settings and vetting optimization details."""
    user_uuid = uuid.UUID(current_user["id"])
    result = await db.execute(select(AdvisorProfile).where(AdvisorProfile.user_id == user_uuid))
    advisor = result.scalars().first()
    if not advisor:
        raise HTTPException(status_code=404, detail="Advisor profile not found")

    if body.full_name is not None:
        advisor.full_name = body.full_name
    if body.bio is not None:
        advisor.bio = body.bio
    if body.expertise is not None:
        advisor.expertise = body.expertise
    if body.avatar_url is not None:
        advisor.avatar_url = body.avatar_url
    if body.linkedin_url is not None:
        advisor.linkedin_url = body.linkedin_url
    if body.portfolio_url is not None:
        advisor.portfolio_url = body.portfolio_url
    if body.calendar_link is not None:
        advisor.calendar_link = body.calendar_link
    if body.years_experience is not None:
        advisor.years_experience = body.years_experience
    if body.sector_focus is not None:
        advisor.sector_focus = body.sector_focus
    if body.stage_focus is not None:
        advisor.stage_focus = body.stage_focus
    if body.geography is not None:
        advisor.geography = body.geography
    if body.key_win is not None:
        advisor.key_win = body.key_win
    if body.advising_style is not None:
        advisor.advising_style = body.advising_style
    if body.notable_alumni is not None:
        advisor.notable_alumni = body.notable_alumni
    if body.min_founder_score is not None:
        advisor.min_founder_score = body.min_founder_score
    if body.packages is not None:
        advisor.packages = body.packages
    if body.vetting_sweet_spot is not None:
        advisor.vetting_sweet_spot = body.vetting_sweet_spot
    if body.vetting_experience is not None:
        advisor.vetting_experience = body.vetting_experience
    if body.vetting_milestone is not None:
        advisor.vetting_milestone = body.vetting_milestone
    if body.vetting_philosophy is not None:
        advisor.vetting_philosophy = body.vetting_philosophy
    if body.availability_status is not None:
        advisor.availability_status = body.availability_status
    if body.video_intro_url is not None:
        advisor.extra_data = {**(advisor.extra_data or {}), "video_intro_url": body.video_intro_url}
        flag_modified(advisor, "extra_data")

    await db.commit()
    return {"message": "Advisor profile updated successfully!"}


@router.patch("/panel/availability")
async def update_availability(
    availability_status: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update advisor availability status."""
    allowed = ["available", "busy", "on_leave", "accepting_express_only"]
    if availability_status not in allowed:
        raise HTTPException(status_code=400, detail=f"Must be one of: {allowed}")

    user_uuid = uuid.UUID(current_user["id"])
    result = await db.execute(select(AdvisorProfile).where(AdvisorProfile.user_id == user_uuid))
    advisor = result.scalars().first()
    if not advisor:
        raise HTTPException(status_code=404, detail="Advisor profile not found")

    advisor.availability_status = availability_status
    await db.commit()
    return {"availability_status": availability_status}


# ---------------------------------------------------------------------------
# Payments (Paystack)
# ---------------------------------------------------------------------------

PLATFORM_FEE_PCT = 0.15   # 15% kept by platform


@router.get("/pay/status")
async def get_payment_status(
    reference: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Check the status of a Paystack payment by reference (no job_id needed)."""
    from app.models.advisor import AdvisorTransaction
    result = await db.execute(
        select(AdvisorTransaction).where(AdvisorTransaction.paystack_reference == reference)
    )
    tx = result.scalars().first()
    if not tx:
        raise HTTPException(status_code=404, detail="Transaction not found")

    return {
        "reference": reference,
        "status": tx.status,
        "amount_usd": tx.amount_usd,
        "request_id": str(tx.request_id) if tx.request_id else None,
        "payout_status": tx.payout_status,
    }


@router.post("/jobs/{job_id}/pay/initialize")
async def initialize_payment(
    job_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Founder initializes a Paystack payment for a job.
    Returns { authorization_url, reference } to redirect the founder.
    """
    from app.services import paystack_service
    from app.models.advisor import AdvisorTransaction

    user_uuid = uuid.UUID(current_user["id"])
    founder = await _get_founder_profile(db, user_uuid)
    if not founder:
        raise HTTPException(status_code=403, detail="Only founders can initiate payments")

    j_result = await db.execute(
        select(AdvisorRequest).where(
            AdvisorRequest.id == job_id,
            AdvisorRequest.founder_id == founder.id,
        )
    )
    job = j_result.scalars().first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    if job.price_usd is None or job.price_usd <= 0:
        raise HTTPException(status_code=400, detail="This job has no payment amount set")

    # Check if already paid
    existing_tx = await db.execute(
        select(AdvisorTransaction).where(
            AdvisorTransaction.request_id == job.id,
            AdvisorTransaction.status.in_(["held", "transferred"]),
        )
    )
    if existing_tx.scalars().first():
        raise HTTPException(status_code=400, detail="This job has already been paid for")

    # Fetch founder's user email
    user_result = await db.execute(select(User).where(User.id == str(user_uuid)))
    user = user_result.scalars().first()
    if not user or not user.email:
        raise HTTPException(status_code=400, detail="User email not found")

    reference = f"vp-job-{job_id[:8]}-{uuid.uuid4().hex[:8]}"
    platform_fee = round(job.price_usd * PLATFORM_FEE_PCT, 2)
    advisor_payout = round(job.price_usd - platform_fee, 2)

    # Create transaction record (status = pending until Paystack confirms)
    tx = AdvisorTransaction(
        id=uuid.uuid4(),
        request_id=job.id,
        paystack_reference=reference,
        amount_usd=job.price_usd,
        platform_fee_usd=platform_fee,
        advisor_payout_usd=advisor_payout,
        status="pending",
        payout_status="pending",
    )
    db.add(tx)
    await db.commit()

    # Call Paystack
    try:
        callback_url = f"{getattr(__import__('app.config', fromlist=['settings']).settings, 'FRONTEND_URL', '')}/advisors?payment_ref={reference}"
        resp = await paystack_service.initialize_transaction(
            email=user.email,
            amount_usd=job.price_usd,
            reference=reference,
            metadata={
                "job_id": job_id,
                "service_type": job.service_type,
                "founder_id": str(founder.id),
            },
            callback_url=callback_url,
        )
        auth_url = resp.get("data", {}).get("authorization_url")
        access_code = resp.get("data", {}).get("access_code")
        return {
            "authorization_url": auth_url,
            "access_code": access_code,
            "reference": reference,
            "amount_usd": job.price_usd,
        }
    except Exception as e:
        # Mark transaction as failed
        tx.status = "failed"
        await db.commit()
        raise HTTPException(status_code=502, detail=f"Paystack error: {str(e)[:120]}")


@router.post("/jobs/{job_id}/pay/verify")
async def verify_payment(
    job_id: str,
    reference: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Verify a Paystack payment by reference.
    Called by the frontend after the user returns from the Paystack checkout.
    """
    from app.services import paystack_service
    from app.models.advisor import AdvisorTransaction

    user_uuid = uuid.UUID(current_user["id"])
    founder = await _get_founder_profile(db, user_uuid)
    if not founder:
        raise HTTPException(status_code=403, detail="Only founders can verify payments")

    tx_result = await db.execute(
        select(AdvisorTransaction).where(AdvisorTransaction.paystack_reference == reference)
    )
    tx = tx_result.scalars().first()
    if not tx:
        raise HTTPException(status_code=404, detail="Transaction not found")

    try:
        resp = await paystack_service.verify_transaction(reference)
        data = resp.get("data", {})
        pay_status = data.get("status")

        if pay_status == "success":
            tx.status = "held"
            job_result = await db.execute(
                select(AdvisorRequest).where(AdvisorRequest.id == str(tx.request_id))
            )
            job = job_result.scalars().first()

            # Notify founder & advisor
            try:
                if job:
                    job.status = "accepted"
                    
                    adv_result = await db.execute(
                        select(AdvisorProfile).where(AdvisorProfile.id == job.advisor_id)
                    )
                    adv = adv_result.scalars().first()
                    adv_name = adv.full_name if adv else "Advisor"
                    
                    # Notify founder in app
                    await notification_service.notify_payment_confirmed(
                        db, str(founder.user_id), adv_name, tx.amount_usd, job_id
                    )
                    
                    # Notify advisor via Gmail SMTP
                    if adv:
                        adv_user_res = await db.execute(
                            select(User).where(User.id == adv.user_id)
                        )
                        adv_user = adv_user_res.scalars().first()
                        if adv_user and adv_user.email:
                            from app.services.resend_service import send_advisor_payment_confirmed_email
                            import asyncio
                            asyncio.create_task(send_advisor_payment_confirmed_email(
                                advisor_email=adv_user.email,
                                advisor_name=adv.full_name or "Advisor",
                                founder_name=founder.full_name or "Founder",
                                service_type=job.service_type or "Review",
                                job_id=job_id,
                                price_usd=float(tx.amount_usd or 0.0),
                            ))
            except Exception as e:
                logger.warning("Failed to send payment confirmed notifications: %s", e)

            await db.commit()
            return {"status": "success", "amount_usd": tx.amount_usd}
        else:
            tx.status = "failed"
            await db.commit()
            return {"status": pay_status or "failed"}

    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Paystack verification failed: {str(e)[:120]}")


# ── M-Pesa direct Job Payments ────────────────────────────────────────────────

class MpesaJobPaymentRequest(BaseModel):
    phone_number: str

@router.post("/jobs/{job_id}/pay/mpesa")
async def pay_job_mpesa(
    job_id: str,
    req: MpesaJobPaymentRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Founder initiates an M-Pesa STK Push for an approved advisor review job — deprecated.
    """
    raise HTTPException(
        status_code=400,
        detail="M-Pesa payment method is no longer supported. Please use Card payment."
    )

