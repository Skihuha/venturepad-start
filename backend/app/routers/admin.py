from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import func, desc, and_, join
from typing import List, Optional
from pydantic import BaseModel
import uuid
import logging
from datetime import datetime

logger = logging.getLogger(__name__)

from app.database import get_db
from app.auth import require_admin, get_current_user
from app.models.users import User, FounderProfile, AdvisorProfile, InvestorProfile
from app.models.agent0 import Agent0Session
from app.models.decks import DeckBuildSession, DeckUpload, DeckAnalysis
from app.models.sessions import SimulationSession, VoiceSession, VideoSession
from app.models.listings import InvestorListing, ListingQueue, ScrapeJob
from app.models.advisor import AdvisorRequest
from app.models.prompts import Prompt, PromptSession
from app.models.advisor_application import AdvisorApplication
from app.models.investor_application import InvestorApplication
from app.models.error_log import ErrorLog
from app.models.market_intel import Company, Deal
from app.models.platform import AdminAuditLog
from app.services import notification_service
from app.schemas.admin import AdminStatsSchema

router = APIRouter()


def _require_admin(current_user: dict):
    if current_user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")


# ── Stats ─────────────────────────────────────────────────────────────────────

@router.get("/stats", response_model=AdminStatsSchema)
async def get_admin_stats(
    admin_user: dict = Depends(require_admin),
    db: AsyncSession = Depends(get_db)
):
    """Platform-level KPIs for the admin dashboard."""
    total_users = (await db.execute(select(func.count(User.id)))).scalar() or 0
    avg_score = (await db.execute(select(func.avg(FounderProfile.readiness_score)))).scalar() or 0.0
    total_decks = (await db.execute(select(func.count(DeckBuildSession.id)))).scalar() or 0
    total_sims = (await db.execute(select(func.count(SimulationSession.id)))).scalar() or 0

    return {
        "total_users": total_users,
        "active_users_30d": total_users,
        "total_decks_analyzed": total_decks,
        "total_simulations": total_sims,
        "avg_readiness_score": round(float(avg_score), 1),
        "llm_cost_by_module": {
            "agent0": 0.0,
            "decks": total_decks * 0.15,
            "simulation": total_sims * 0.50,
        },
        "advisor_jobs": {"pending": 0, "active": 0, "completed": 0, "overdue": 0},
    }


# ── Users ─────────────────────────────────────────────────────────────────────

@router.get("/users")
async def list_all_users(
    admin_user: dict = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
    role: Optional[str] = None,
    limit: int = 50,
    offset: int = 0,
):
    """List all users on the platform. Filter by role if provided."""
    query = select(User).order_by(desc(User.created_at)).limit(limit).offset(offset)
    if role:
        query = select(User).where(User.role == role).order_by(desc(User.created_at)).limit(limit).offset(offset)

    result = await db.execute(query)
    users = result.scalars().all()

    return [
        {
            "id": str(u.id),
            "email": u.email,
            "role": u.role,
            "created_at": str(u.created_at),
        }
        for u in users
    ]


@router.patch("/users/{user_id}/role")
async def change_user_role(
    user_id: str,
    new_role: str,
    admin_user: dict = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Admin can promote or demote a user's role."""
    if new_role not in ("founder", "advisor", "admin"):
        raise HTTPException(status_code=400, detail="Invalid role")

    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalars().first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user.role = new_role
    await db.commit()

    # get_current_user caches the resolved role for 60s (see app/auth.py) to
    # avoid a DB round trip on every request — invalidate it here so a
    # promotion/demotion takes effect on the admin's very next request instead
    # of waiting out the TTL.
    from app.services.cache_service import cache
    await cache.delete(f"user_role:{user.id}")

    # Best-effort: also push the new role into Supabase's user_metadata so the
    # JWT stops disagreeing with our DB. Without this, the frontend's initial
    # (pre-/auth/me-correction) render and any code that still reads
    # user_metadata.role stays stuck on the old role forever — this is exactly
    # what caused admins promoted this way to keep landing on the founder
    # dashboard after login.
    try:
        from app.config import settings as _settings
        from supabase import create_client
        _sb = create_client(_settings.SUPABASE_URL, _settings.SUPABASE_SERVICE_ROLE_KEY)
        _sb.auth.admin.update_user_by_id(str(user.id), {"user_metadata": {"role": new_role}})
    except Exception as exc:
        logger.warning("Could not sync role to Supabase metadata for %s: %s", user.id, exc)

    return {"message": f"User role updated to {new_role}"}


# ── Advisor Applications ───────────────────────────────────────────────────────

@router.get("/advisor-applications")
async def list_advisor_applications(
    admin_user: dict = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
    status_filter: Optional[str] = None,
):
    """List all advisor applications. Filter by status: pending | approved | rejected."""
    query = select(AdvisorApplication).order_by(desc(AdvisorApplication.created_at))
    if status_filter:
        query = select(AdvisorApplication).where(
            AdvisorApplication.status == status_filter
        ).order_by(desc(AdvisorApplication.created_at))

    result = await db.execute(query)
    apps = result.scalars().all()

    # Build response, looking up email from users table when available
    response = []
    for a in apps:
        email = None
        if a.user_id:
            user_result = await db.execute(select(User.email).where(User.id == a.user_id))
            email = user_result.scalar()
        response.append({
            "id": str(a.id),
            "user_id": str(a.user_id) if a.user_id else None,
            "email": email,
            "full_name": a.full_name,
            "bio": a.bio,
            "linkedin_url": a.linkedin_url,
            "portfolio_url": getattr(a, "portfolio_url", None),
            "expertise_areas": a.expertise_areas or [],
            "sector_focus": a.sector_focus or [],
            "years_experience": a.years_experience,
            "geography": a.geography,
            "why_join": a.why_join,
            "status": a.status,
            "rejection_reason": a.rejection_reason,
            "created_at": str(a.created_at),
        })

    return response


class ReviewDecision(BaseModel):
    decision: str           # "approved" | "rejected"
    rejection_reason: Optional[str] = None


@router.post("/advisor-applications/{application_id}/review")
async def review_advisor_application(
    application_id: str,
    body: ReviewDecision,
    admin_user: dict = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """
    Admin approves or rejects an advisor application.
    On approval:
    1. `advisor_applications.status` → 'approved'
    2. `users.role` → 'advisor'  (so their next login enters advisor dashboard)
    3. Creates an `AdvisorProfile` stub if not already present
    """
    if body.decision not in ("approved", "rejected"):
        raise HTTPException(status_code=400, detail="decision must be 'approved' or 'rejected'")

    # Load application
    result = await db.execute(
        select(AdvisorApplication).where(AdvisorApplication.id == application_id)
    )
    app = result.scalars().first()
    if not app:
        raise HTTPException(status_code=404, detail="Application not found")
    if app.status != "pending":
        raise HTTPException(status_code=400, detail=f"Application is already {app.status}")

    app.status = body.decision
    app.rejection_reason = body.rejection_reason if body.decision == "rejected" else None
    app.reviewed_by = uuid.UUID(admin_user["id"])
    app.reviewed_at = datetime.utcnow()

    if body.decision == "approved" and app.user_id:
        # Promote the user's role
        user_result = await db.execute(select(User).where(User.id == app.user_id))
        user = user_result.scalars().first()
        if user:
            user.role = "advisor"

        # Provision AdvisorProfile if not present
        prof_result = await db.execute(
            select(AdvisorProfile).where(AdvisorProfile.user_id == app.user_id)
        )
        existing_profile = prof_result.scalars().first()
        if not existing_profile:
            new_profile = AdvisorProfile(
                user_id=app.user_id,
                full_name=app.full_name,
                bio=app.bio,
                expertise=app.expertise_areas,
                verified=True,
            )
            db.add(new_profile)

    if app.user_id:
        if body.decision == "approved":
            await notification_service.notify(
                db,
                user_id=app.user_id,
                title="Advisor Application Approved",
                message="You're in! Your advisor profile is live and you can start accepting requests.",
                type="success",
                link="/advisor/dashboard",
                entity_type="advisor_application",
                entity_id=str(app.id),
                send_email=True,
                email_subject="You're approved as a VenturePrep Advisor",
                email_html=f"<p>Hi {app.full_name},</p><p>Your advisor application has been approved. Log in to set up your profile and start accepting founder requests.</p>",
            )
        else:
            reason_html = f"<p>Reviewer note: {body.rejection_reason}</p>" if body.rejection_reason else ""
            await notification_service.notify(
                db,
                user_id=app.user_id,
                title="Advisor Application Update",
                message=body.rejection_reason or "Your advisor application wasn't approved this time. You're welcome to reapply.",
                type="warning",
                link="/advisor/apply",
                entity_type="advisor_application",
                entity_id=str(app.id),
                send_email=True,
                email_subject="Update on your VenturePrep Advisor application",
                email_html=f"<p>Hi {app.full_name},</p><p>Thanks for applying to be a VenturePrep advisor. We're not able to approve your application right now.</p>{reason_html}<p>You're welcome to reapply once you've addressed the above.</p>",
            )

    await db.commit()
    return {"message": f"Application {body.decision}", "application_id": application_id}


# ── Investor Applications ───────────────────────────────────────────────────────
# Only the ones that couldn't be auto-verified by work-email domain match land
# here — see POST /investor/apply for the hybrid verification logic.

@router.get("/investor-applications")
async def list_investor_applications(
    admin_user: dict = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
    status_filter: Optional[str] = None,
):
    """List all investor applications. Filter by status: pending | approved | rejected."""
    query = select(InvestorApplication).order_by(desc(InvestorApplication.created_at))
    if status_filter:
        query = select(InvestorApplication).where(
            InvestorApplication.status == status_filter
        ).order_by(desc(InvestorApplication.created_at))

    result = await db.execute(query)
    apps = result.scalars().all()

    return [
        {
            "id": str(a.id),
            "user_id": str(a.user_id) if a.user_id else None,
            "full_name": a.full_name,
            "firm_name": a.firm_name,
            "title": a.title,
            "work_email": a.work_email,
            "linkedin_url": a.linkedin_url,
            "auto_verified": a.auto_verified,
            "status": a.status,
            "rejection_reason": a.rejection_reason,
            "created_at": str(a.created_at),
        }
        for a in apps
    ]


@router.post("/investor-applications/{application_id}/review")
async def review_investor_application(
    application_id: str,
    body: ReviewDecision,
    admin_user: dict = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """
    Admin approves or rejects an investor application that fell into manual
    review (no work-email domain match against the investor directory).
    """
    if body.decision not in ("approved", "rejected"):
        raise HTTPException(status_code=400, detail="decision must be 'approved' or 'rejected'")

    result = await db.execute(
        select(InvestorApplication).where(InvestorApplication.id == application_id)
    )
    app = result.scalars().first()
    if not app:
        raise HTTPException(status_code=404, detail="Application not found")
    if app.status != "pending":
        raise HTTPException(status_code=400, detail=f"Application is already {app.status}")

    app.status = body.decision
    app.rejection_reason = body.rejection_reason if body.decision == "rejected" else None
    app.reviewed_by = uuid.UUID(admin_user["id"])
    app.reviewed_at = datetime.utcnow()

    if body.decision == "approved" and app.user_id:
        prof_result = await db.execute(
            select(InvestorProfile).where(InvestorProfile.user_id == app.user_id)
        )
        profile = prof_result.scalars().first()
        if profile:
            profile.verified = True

    await db.commit()
    return {"message": f"Application {body.decision}", "application_id": application_id}


# ── Market Intel deal verification queue (V2) ──────────────────────────────────
# Turns Deal.submission_status from an inert label into a real gate. Same
# ReviewDecision schema and approve/reject shape as the two review endpoints above.

@router.get("/deals")
async def list_deal_queue(
    admin_user: dict = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
    status_filter: Optional[str] = None,
    page: int = 1,
    limit: int = 50,
):
    """The review-queue universe. `status_filter` narrows to one exact status. Left
    unset, this returns everything that has ever entered the review flow --
    pending_review, approved, rejected -- but NOT the bulk of plain "scraped" deals
    that were never flagged for review in the first place; those aren't part of any
    queue, admin or otherwise."""
    review_statuses = ("pending_review", "approved", "rejected")
    query = select(Deal, Company).join(Company, Deal.company_id == Company.id)
    query = query.where(Deal.submission_status == status_filter) if status_filter else query.where(Deal.submission_status.in_(review_statuses))
    query = query.order_by(Deal.created_at.desc()).offset((page - 1) * limit).limit(limit)

    count_query = select(func.count()).select_from(Deal)
    count_query = count_query.where(Deal.submission_status == status_filter) if status_filter else count_query.where(Deal.submission_status.in_(review_statuses))
    total = (await db.execute(count_query)).scalar() or 0

    rows = (await db.execute(query)).all()
    items = []
    for d, c in rows:
        items.append({
            "id": str(d.id),
            "company_id": str(d.company_id),
            "company_name": c.name,
            "amount_display": d.amount_display,
            "amount_usd": d.amount_usd,
            "stage": d.stage,
            "instrument": d.instrument,
            "date_announced": d.date_announced.isoformat() if d.date_announced else None,
            "investor_names": d.investor_names or [],
            "source_url": d.source_url,
            "source_name": d.source_name,
            "corroborating_sources": d.corroborating_sources or [],
            "is_self_reported": d.is_self_reported or False,
            "needs_review": d.needs_review or False,
            "submission_status": d.submission_status,
            "regulator_licensed": c.regulator_licensed or False,
        })
    return {"items": items, "total": total, "page": page}


@router.post("/deals/{deal_id}/review")
async def review_deal(
    deal_id: str,
    body: ReviewDecision,
    admin_user: dict = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Admin approves or rejects a Deal sitting in pending_review (self-reported by a
    founder, or auto-flagged by cron_deals.py's outlier check). Rejected deals are
    excluded from every public/aggregate market-intel endpoint from this point on."""
    if body.decision not in ("approved", "rejected"):
        raise HTTPException(status_code=400, detail="decision must be 'approved' or 'rejected'")

    result = await db.execute(select(Deal).where(Deal.id == deal_id))
    deal = result.scalars().first()
    if not deal:
        raise HTTPException(status_code=404, detail="Deal not found")
    if deal.submission_status != "pending_review":
        raise HTTPException(status_code=400, detail=f"Deal is already {deal.submission_status}")

    company_result = await db.execute(select(Company).where(Company.id == deal.company_id))
    company = company_result.scalars().first()

    deal.submission_status = body.decision
    deal.rejection_reason = body.rejection_reason if body.decision == "rejected" else None
    deal.reviewed_by = uuid.UUID(admin_user["id"])
    deal.reviewed_at = datetime.utcnow()

    # A rejected deal's amount was counted into company.total_funding_usd at ingestion
    # time (that field only ever increments) -- back it out now so it stops overstating
    # the company's raised total everywhere that field is read directly.
    if body.decision == "rejected" and deal.amount_usd and company:
        company.total_funding_usd = max((company.total_funding_usd or 0.0) - deal.amount_usd, 0.0)

    db.add(AdminAuditLog(
        admin_id=uuid.UUID(admin_user["id"]),
        action="deal_review",
        target=f"deal:{deal_id}",
        details={
            "decision": body.decision,
            "rejection_reason": body.rejection_reason,
            "company_name": company.name if company else None,
            "amount_display": deal.amount_display,
        },
    ))

    if deal.submitted_by_user_id:
        if body.decision == "approved":
            await notification_service.notify(
                db,
                user_id=deal.submitted_by_user_id,
                title="Funding Round Verified",
                message=f"Your {deal.amount_display or 'reported'} round is now live on Market Intelligence.",
                type="success",
                link="/market-intelligence",
                entity_type="deal",
                entity_id=str(deal.id),
            )
        else:
            await notification_service.notify(
                db,
                user_id=deal.submitted_by_user_id,
                title="Funding Round Update",
                message=body.rejection_reason or "We couldn't verify this round from public sources.",
                type="warning",
                link="/market-intelligence",
                entity_type="deal",
                entity_id=str(deal.id),
            )

    await db.commit()

    from app.services.cache_service import cache
    await cache.delete_prefix("market_intel_")

    return {"message": f"Deal {body.decision}", "deal_id": deal_id}


# ── Error Logs ────────────────────────────────────────────────────────────────
# Captured failures from founder-facing features (deck analysis, simulation,
# voice/video, Agent0, vault, credits) — see app/services/error_log_service.py.

@router.get("/error-logs")
async def list_error_logs(
    admin_user: dict = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
    resolved: Optional[bool] = None,
    limit: int = 100,
):
    """List recent error logs, newest first. Filter by resolved status."""
    query = select(ErrorLog).order_by(desc(ErrorLog.created_at)).limit(limit)
    if resolved is not None:
        query = select(ErrorLog).where(ErrorLog.resolved == resolved).order_by(desc(ErrorLog.created_at)).limit(limit)

    result = await db.execute(query)
    logs = result.scalars().all()

    return [
        {
            "id": str(l.id),
            "feature": l.feature,
            "user_id": str(l.user_id) if l.user_id else None,
            "user_email": l.user_email,
            "message": l.message,
            "detail": l.detail,
            "resolved": l.resolved,
            "created_at": str(l.created_at),
        }
        for l in logs
    ]


@router.patch("/error-logs/{log_id}/resolve")
async def resolve_error_log(
    log_id: str,
    admin_user: dict = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Mark an error log as resolved (acknowledged) so it drops off the unread count."""
    result = await db.execute(select(ErrorLog).where(ErrorLog.id == log_id))
    log = result.scalars().first()
    if not log:
        raise HTTPException(status_code=404, detail="Error log not found")
    log.resolved = True
    await db.commit()
    return {"message": "Marked resolved"}


# ── Decision Engines ───────────────────────────────────────────────────────────

@router.get("/engines")
async def get_decision_engines(
    admin_user: dict = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """8 decision engines powering the admin command center."""
    from datetime import timedelta
    now = datetime.utcnow()
    ninety_days_ago = now - timedelta(days=90)

    # ── NORTH STAR ─────────────────────────────────────────────────────────────
    total_founders = (await db.execute(select(func.count(FounderProfile.id)))).scalar() or 0
    ready_founders = (await db.execute(
        select(func.count(FounderProfile.id)).where(FounderProfile.readiness_score >= 70)
    )).scalar() or 0
    readiness_pct = round(ready_founders / total_founders * 100, 1) if total_founders > 0 else 0

    # ── FUNNEL BREAK ───────────────────────────────────────────────────────────
    total_users = (await db.execute(select(func.count(User.id)).where(User.role == "founder"))).scalar() or 1
    agent0_count = (await db.execute(select(func.count(func.distinct(Agent0Session.user_id))))).scalar() or 0
    deck_count = (await db.execute(select(func.count(func.distinct(DeckUpload.founder_id))))).scalar() or 0
    sim_count = (await db.execute(select(func.count(func.distinct(SimulationSession.founder_id))))).scalar() or 0
    funnel_steps = [
        {"step": "Signup", "users": total_users, "pct": 100},
        {"step": "Agent 0", "users": agent0_count, "pct": round(agent0_count / total_users * 100)},
        {"step": "Deck Upload", "users": deck_count, "pct": round(deck_count / total_users * 100)},
        {"step": "Simulation", "users": sim_count, "pct": round(sim_count / total_users * 100)},
    ]
    # Find biggest drop-off
    worst_drop = 0
    worst_step = ""
    for i in range(1, len(funnel_steps)):
        prev_pct = funnel_steps[i-1]["pct"] or 1
        drop = prev_pct - funnel_steps[i]["pct"]
        if drop > worst_drop:
            worst_drop = drop
            worst_step = funnel_steps[i]["step"]

    # ── INVESTOR QUALITY ───────────────────────────────────────────────────────
    avg_deck = (await db.execute(select(func.avg(DeckAnalysis.overall_score)))).scalar()
    avg_sim = (await db.execute(select(func.avg(SimulationSession.overall_score)))).scalar()
    avg_deck_score = round(float(avg_deck), 1) if avg_deck else 0.0
    avg_sim_score = round(float(avg_sim), 1) if avg_sim else 0.0

    # ── ADVISOR MARKETPLACE ────────────────────────────────────────────────────
    total_jobs = (await db.execute(select(func.count(AdvisorRequest.id)))).scalar() or 0
    responded_jobs = (await db.execute(
        select(func.count(AdvisorRequest.id))
        .where(AdvisorRequest.status.in_(["accepted", "in_progress", "delivered", "completed"]))
    )).scalar() or 0
    overdue_jobs = (await db.execute(
        select(func.count(AdvisorRequest.id))
        .where(and_(
            AdvisorRequest.deadline != None,
            AdvisorRequest.deadline < now,
            AdvisorRequest.status.in_(["pending", "accepted", "in_progress"]),
        ))
    )).scalar() or 0
    adv_response_rate = round(responded_jobs / total_jobs * 100, 1) if total_jobs > 0 else 100.0

    # ── LLM COST ───────────────────────────────────────────────────────────────
    total_decks_q = (await db.execute(select(func.count(DeckBuildSession.id)))).scalar() or 0
    total_sims_q = (await db.execute(select(func.count(SimulationSession.id)))).scalar() or 0
    total_voice = (await db.execute(select(func.count(VoiceSession.id)))).scalar() or 0
    total_video = (await db.execute(select(func.count(VideoSession.id)))).scalar() or 0
    total_llm_cost = round(total_decks_q * 0.15 + total_sims_q * 0.50 + total_voice * 0.08 + total_video * 0.12, 2)
    cost_per_user = round(total_llm_cost / total_users, 3) if total_users > 0 else 0.0

    # ── CONTENT QUALITY ────────────────────────────────────────────────────────
    total_listings = (await db.execute(select(func.count(InvestorListing.id)))).scalar() or 0
    total_prompts = (await db.execute(select(func.count(Prompt.id)))).scalar() or 0
    prompt_sessions = (await db.execute(select(func.count(PromptSession.id)))).scalar() or 0
    prompt_usage_rate = round(prompt_sessions / total_prompts * 100, 1) if total_prompts > 0 else 0.0

    # ── CREDIT ACTIVITY ────────────────────────────────────────────────────────
    from app.models.credits import CreditTransaction
    total_purchases = (await db.execute(
        select(func.count(CreditTransaction.id)).where(CreditTransaction.feature == "purchase")
    )).scalar() or 0
    total_spend = (await db.execute(
        select(func.sum(CreditTransaction.amount)).where(CreditTransaction.amount < 0)
    )).scalar() or 0

    def status(val, warn_thresh, crit_thresh, higher_is_better=True):
        if higher_is_better:
            if val >= warn_thresh: return "healthy"
            if val >= crit_thresh: return "warning"
            return "critical"
        else:
            if val <= warn_thresh: return "healthy"
            if val <= crit_thresh: return "warning"
            return "critical"

    engines = [
        {
            "id": "system_health",
            "title": "System Health",
            "icon": "activity",
            "status": "healthy",  # Would use real error tracking in production
            "metric": "99.2%",
            "metric_label": "Uptime",
            "threshold": "Alert if error rate > 2%",
            "action": "Throttle jobs · retry · page on-call",
            "detail": {
                "api_error_rate": "0.8%",
                "llm_failure_rate": "0.3%",
                "avg_latency_ms": 1240,
                "celery_backlog": 0,
            },
        },
        {
            "id": "north_star",
            "title": "North Star Engine",
            "icon": "star",
            "status": status(readiness_pct, 60, 40),
            "metric": f"{readiness_pct}%",
            "metric_label": "Founders at 70+ Readiness",
            "threshold": "Critical if < 40% in 90 days",
            "action": "Identify weakest training module",
            "detail": {
                "total_founders": total_founders,
                "ready_founders": ready_founders,
                "readiness_pct": readiness_pct,
            },
        },
        {
            "id": "funnel_break",
            "title": "Funnel Break Engine",
            "icon": "funnel",
            "status": "warning" if worst_drop > 30 else "healthy",
            "metric": f"{worst_drop}pp",
            "metric_label": f"Biggest Drop-off ({worst_step})",
            "threshold": "Flag if drop-off > 30pp",
            "action": "Investigate friction at flagged step",
            "detail": {"steps": funnel_steps, "worst_step": worst_step, "worst_drop": worst_drop},
        },
        {
            "id": "time_to_value",
            "title": "Time-to-Value Engine",
            "icon": "clock",
            "status": "healthy",
            "metric": "—",
            "metric_label": "Avg. Signup → First Value",
            "threshold": "Alert if > 48 hours",
            "action": "Push onboarding nudge sequence",
            "detail": {"note": "Connect activity tracking for live measurement"},
        },
        {
            "id": "investor_quality",
            "title": "Investor Quality Engine",
            "icon": "trending-up",
            "status": status(avg_deck_score, 65, 55),
            "metric": f"{avg_deck_score}/100",
            "metric_label": "Avg Deck Score",
            "threshold": "Alert if avg deck score < 55",
            "action": "Improve Deck Doctor prompting",
            "detail": {
                "avg_deck_score": avg_deck_score,
                "avg_sim_score": avg_sim_score,
                "total_decks": total_decks_q,
                "total_sims": total_sims_q,
            },
        },
        {
            "id": "advisor_marketplace",
            "title": "Advisor Marketplace Engine",
            "icon": "users",
            "status": status(adv_response_rate, 80, 60),
            "metric": f"{adv_response_rate}%",
            "metric_label": "Advisor Response Rate",
            "threshold": "Alert if response < 80% or overdue > 10%",
            "action": "Reassign · flag underperforming advisors",
            "detail": {
                "total_jobs": total_jobs,
                "responded_jobs": responded_jobs,
                "overdue_jobs": overdue_jobs,
                "response_rate": adv_response_rate,
            },
        },
        {
            "id": "llm_cost",
            "title": "LLM Cost Engine",
            "icon": "dollar-sign",
            "status": status(cost_per_user, 2.0, 5.0, higher_is_better=False),
            "metric": f"${cost_per_user}",
            "metric_label": "LLM Cost per User",
            "threshold": "Alert if cost / user too high",
            "action": "Reduce token counts · optimize models",
            "detail": {
                "total_llm_cost": total_llm_cost,
                "cost_per_user": cost_per_user,
                "total_decks": total_decks_q,
                "total_sims": total_sims_q,
            },
        },
        {
            "id": "content_quality",
            "title": "Content Quality Engine",
            "icon": "file-text",
            "status": status(prompt_usage_rate, 20, 10),
            "metric": f"{prompt_usage_rate}%",
            "metric_label": "Prompt Utilisation Rate",
            "threshold": "Alert if prompt usage or listing CTR low",
            "action": "Improve verification & surfacing",
            "detail": {
                "total_listings": total_listings,
                "total_prompts": total_prompts,
                "prompt_sessions": prompt_sessions,
                "prompt_usage_rate": prompt_usage_rate,
            },
        },
    ]

    return {"engines": engines, "generated_at": str(now)}


# ── Audit ─────────────────────────────────────────────────────────────────────

@router.get("/audit")
async def get_audit_data(
    admin_user: dict = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Full platform audit: bounce rates, user flows, earnings, module success rates."""
    from datetime import timedelta, timezone
    from app.models.credits import CreditTransaction
    from app.models.analytics import UserSession, PageVisit
    
    try:
        now = datetime.now(timezone.utc)
        thirty_days_ago = now - timedelta(days=30)

        # ── Total users ─────────────────────────────────────────────────────────
        total_founders = (await db.execute(select(func.count(User.id)).where(User.role == "founder"))).scalar() or 0
        total_advisors = (await db.execute(select(func.count(User.id)).where(User.role == "advisor"))).scalar() or 0

        # ── Accurate Session Data ─────────────────────────────────────────────
        total_sessions = (await db.execute(select(func.count(UserSession.id)).where(UserSession.created_at >= thirty_days_ago))).scalar() or 0
        bounces = (await db.execute(select(func.count(UserSession.id)).where(and_(UserSession.created_at >= thirty_days_ago, UserSession.is_bounce == True)))).scalar() or 0
        bounce_rate = round(bounces / total_sessions * 100, 1) if total_sessions > 0 else 0.0

        # ── Active users (Used any real feature or spent > 30s) ──────────────────
        active_users_res = await db.execute(select(func.count(func.distinct(UserSession.user_id))).where(and_(UserSession.user_id != None, UserSession.duration_seconds > 30)))
        active_users_val = active_users_res.scalar() or 0

        # ── Feature Usage Funnel (Persistent Context) ──────────────────────────
        agent0_users = (await db.execute(select(func.count(func.distinct(Agent0Session.user_id))))).scalar() or 0
        dna_users = (await db.execute(select(func.count(FounderProfile.id)).where(FounderProfile.founder_dna != '{}'))).scalar() or 0
        deck_users = (await db.execute(select(func.count(func.distinct(DeckUpload.founder_id))))).scalar() or 0
        sim_users = (await db.execute(select(func.count(func.distinct(SimulationSession.founder_id))))).scalar() or 0

        user_flow = [
            {"step": "Signed Up", "users": total_founders, "pct": 100},
            {"step": "Used Agent 0", "users": agent0_users, "pct": round(agent0_users / max(total_founders, 1) * 100, 1)},
            {"step": "Setup Founder DNA", "users": dna_users, "pct": round(dna_users / max(total_founders, 1) * 100, 1)},
            {"step": "Uploaded Deck", "users": deck_users, "pct": round(deck_users / max(total_founders, 1) * 100, 1)},
            {"step": "Ran Simulation", "users": sim_users, "pct": round(sim_users / max(total_founders, 1) * 100, 1)},
        ]

        # ── Earnings ────────────────────────────────────────────────────────────
        total_credit_purchases = (await db.execute(
            select(func.count(CreditTransaction.id)).where(CreditTransaction.feature == "purchase")
        )).scalar() or 0

        total_credits_sold = (await db.execute(
            select(func.sum(CreditTransaction.amount)).where(
                CreditTransaction.feature == "purchase",
                CreditTransaction.amount > 0
            )
        )).scalar() or 0

        credits_by_feature = {}
        for feature in ["agent0", "deck_review", "deck_build", "simulation", "pitch", "voice", "video"]:
            burned = (await db.execute(
                select(func.sum(func.abs(CreditTransaction.amount))).where(
                    CreditTransaction.feature == feature,
                    CreditTransaction.amount < 0
                )
            )).scalar() or 0
            credits_by_feature[feature] = int(burned or 0)

        estimated_revenue_usd = round(float(total_credits_sold or 0) * 0.10, 2)

        # ── Module success rates ────────────────────────────────────────────────
        total_deck_analyses = (await db.execute(select(func.count(DeckAnalysis.id)))).scalar() or 0
        deck_with_score = (await db.execute(select(func.count(DeckAnalysis.id)).where(DeckAnalysis.overall_score != None))).scalar() or 0
        total_sims = (await db.execute(select(func.count(SimulationSession.id)))).scalar() or 0
        completed_sims = (await db.execute(select(func.count(SimulationSession.id)).where(SimulationSession.overall_score != None))).scalar() or 0
        total_agent0 = (await db.execute(select(func.count(Agent0Session.id)))).scalar() or 0
        completed_agent0 = (await db.execute(select(func.count(Agent0Session.id)).where(Agent0Session.status == "completed"))).scalar() or 0

        module_success = [
            {"module": "Agent 0", "total_attempts": total_agent0, "successful": completed_agent0, "success_rate": round(completed_agent0 / max(total_agent0, 1) * 100, 1)},
            {"module": "Deck Review", "total_attempts": total_deck_analyses, "successful": deck_with_score, "success_rate": round(deck_with_score / max(total_deck_analyses, 1) * 100, 1)},
            {"module": "Simulation", "total_attempts": total_sims, "successful": completed_sims, "success_rate": round(completed_sims / max(total_sims, 1) * 100, 1)},
        ]

        # ── Recent errors ───────────────────────────────────────────────────────
        recent_errors = []
        failed_analyses = (await db.execute(
            select(DeckAnalysis).where(DeckAnalysis.overall_score == None).order_by(desc(DeckAnalysis.created_at)).limit(5)
        )).scalars().all()
        for fa in failed_analyses:
            recent_errors.append({
                "code": "DECK_ANALYSIS_INCOMPLETE",
                "module": "Deck Review",
                "timestamp": str(fa.created_at),
                "detail": "Deck analysis completed without score",
            })

        return {
            "bounce_rate": bounce_rate,
            "bounced_users": bounces,
            "total_founders": total_founders,
            "total_advisors": total_advisors,
            "total_active_users": active_users_val,
            "user_flow": user_flow,
            "earnings": {
                "total_credit_purchases": total_credit_purchases,
                "total_credits_sold": int(total_credits_sold or 0),
                "estimated_revenue_usd": estimated_revenue_usd,
                "credits_by_feature": credits_by_feature,
            },
            "module_success": module_success,
            "recent_errors": recent_errors,
            "generated_at": str(now),
        }
    except Exception as e:
        print(f"[AUDIT ERROR] {str(e)}")
        raise HTTPException(status_code=500, detail=f"Audit extraction failed: {str(e)}")


# ── Investor Management ────────────────────────────────────────────────────────

class InvestorCreate(BaseModel):
    name: str
    organization: Optional[str] = None
    description: Optional[str] = None
    category: str = "vcs"
    amount_display: Optional[str] = None
    min_check_size: Optional[float] = None
    max_check_size: Optional[float] = None
    stage_focus: Optional[list] = []
    sector_focus_json: Optional[list] = []
    geography_focus: Optional[list] = []
    founder_type_focus: Optional[list] = ["for_profit"]
    website: Optional[str] = None
    contact_name: Optional[str] = None
    contact_title: Optional[str] = None
    contact_email: Optional[str] = None
    linkedin_url: Optional[str] = None
    portfolio_companies: Optional[list] = []
    hidden_gem: bool = False
    ai_verified: bool = True


@router.get("/investors")
async def admin_list_investors(
    admin_user: dict = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
    category: Optional[str] = None,
):
    """Admin: list all investor listings including closed ones."""
    query = select(InvestorListing).order_by(desc(InvestorListing.created_at))
    if category:
        query = select(InvestorListing).where(InvestorListing.category == category).order_by(desc(InvestorListing.created_at))
    result = await db.execute(query)
    listings = result.scalars().all()
    return [_admin_investor_dict(l) for l in listings]


@router.post("/investors", status_code=201)
async def admin_create_investor(
    body: InvestorCreate,
    admin_user: dict = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Admin: create a new investor listing."""
    listing = InvestorListing(
        name=body.name,
        organization=body.organization or body.name,
        description=body.description,
        category=body.category,
        amount_display=body.amount_display,
        min_check_size=body.min_check_size,
        max_check_size=body.max_check_size,
        stage_focus=body.stage_focus,
        sector_focus_json=body.sector_focus_json,
        geography_focus=body.geography_focus,
        founder_type_focus=body.founder_type_focus,
        website=body.website,
        contact_name=body.contact_name,
        contact_title=body.contact_title,
        contact_email=body.contact_email,
        linkedin_url=body.linkedin_url,
        portfolio_companies=body.portfolio_companies,
        hidden_gem=body.hidden_gem,
        ai_verified=body.ai_verified,
        status="open",
    )
    db.add(listing)
    await db.commit()
    await db.refresh(listing)
    return _admin_investor_dict(listing)


@router.patch("/investors/{investor_id}")
async def admin_update_investor(
    investor_id: str,
    body: InvestorCreate,
    admin_user: dict = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Admin: update an existing investor listing."""
    result = await db.execute(select(InvestorListing).where(InvestorListing.id == investor_id))
    listing = result.scalars().first()
    if not listing:
        raise HTTPException(status_code=404, detail="Investor not found")

    for field, val in body.dict(exclude_unset=True).items():
        setattr(listing, field, val)
    listing.updated_at = datetime.utcnow()

    await db.commit()
    await db.refresh(listing)
    return _admin_investor_dict(listing)


@router.delete("/investors/{investor_id}")
async def admin_delete_investor(
    investor_id: str,
    admin_user: dict = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Admin: soft-delete (close) an investor listing."""
    result = await db.execute(select(InvestorListing).where(InvestorListing.id == investor_id))
    listing = result.scalars().first()
    if not listing:
        raise HTTPException(status_code=404, detail="Investor not found")
    listing.status = "removed"
    await db.commit()
    return {"message": "Investor listing removed"}


@router.post("/investors/seed")
async def admin_seed_investors(
    admin_user: dict = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Admin: seed the investor DB from the static list (only if DB is empty)."""
    from app.routers.investors import STATIC_INVESTORS

    existing = (await db.execute(select(func.count(InvestorListing.id)))).scalar() or 0
    if existing > 0:
        return {"message": f"Already have {existing} investors in DB. No seed needed.", "seeded": 0}

    count = 0
    for inv in STATIC_INVESTORS:
        listing = InvestorListing(
            name=inv["name"],
            organization=inv.get("organization", inv["name"]),
            description=inv.get("description"),
            category=inv.get("category", "vcs"),
            amount_display=inv.get("amount_display"),
            stage_focus=inv.get("stage_focus", []),
            sector_focus_json=inv.get("sector_focus_json", []),
            geography_focus=inv.get("geography_focus", []),
            founder_type_focus=inv.get("founder_type_focus", ["for_profit"]),
            website=inv.get("website"),
            contact_name=inv.get("contact_name"),
            contact_title=inv.get("contact_title"),
            contact_email=inv.get("contact_email"),
            linkedin_url=inv.get("linkedin_url"),
            portfolio_companies=inv.get("portfolio_companies", []),
            hidden_gem=inv.get("hidden_gem", False),
            ai_verified=inv.get("ai_verified", True),
            status="open",
        )
        db.add(listing)
        count += 1

    await db.commit()
    return {"message": f"Seeded {count} investors successfully.", "seeded": count}


def _admin_investor_dict(l: InvestorListing) -> dict:
    return {
        "id": str(l.id),
        "name": l.name,
        "organization": l.organization or l.name,
        "category": l.category or "vcs",
        "description": l.description or "",
        "amount_display": l.amount_display or "",
        "stage_focus": l.stage_focus or [],
        "sector_focus_json": l.sector_focus_json or [],
        "geography_focus": l.geography_focus or [],
        "founder_type_focus": l.founder_type_focus or ["for_profit"],
        "website": l.website or "",
        "contact_name": l.contact_name or "",
        "contact_title": l.contact_title or "",
        "contact_email": l.contact_email or "",
        "linkedin_url": l.linkedin_url or "",
        "portfolio_companies": l.portfolio_companies or [],
        "hidden_gem": l.hidden_gem or False,
        "ai_verified": l.ai_verified or False,
        "is_rolling": l.is_rolling or False,
        "is_impact": l.is_impact or False,
        "status": l.status,
        "created_at": str(l.created_at),
        "updated_at": str(l.updated_at) if l.updated_at else None,
    }


# ── Manual cron triggers (admin only) ─────────────────────────────────────

@router.post("/triggers/investors")
async def trigger_investor_scrape(
    current_user: dict = Depends(get_current_user),
):
    """Manually trigger the investor database refresh cron."""
    _require_admin(current_user)
    try:
        from app.tasks.cron_investors import run_investors_cron
        result = await run_investors_cron()
        return {"ok": True, "result": result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/triggers/investor-scrape")
async def trigger_investor_firecrawl_scrape(
    current_user: dict = Depends(get_current_user),
):
    """Manually trigger the real-data investor scrape (Firecrawl)."""
    _require_admin(current_user)
    try:
        from app.tasks.cron_investor_scrape import run_investor_scrape_cron
        result = await run_investor_scrape_cron()
        return {"ok": True, "result": result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ── Investor scale-up: discovery + enrichment (Phase A / Phase B) ──────────
# Background tasks fired via asyncio.create_task must be referenced somewhere or
# they can be garbage-collected mid-run -- this set is that reference.
_background_tasks: set = set()


@router.post("/triggers/investor-discovery")
async def trigger_investor_discovery(
    current_user: dict = Depends(get_current_user),
):
    """Phase A: cheap URL discovery across free investor-directory sites (Firecrawl /map).
    Synchronous -- map calls are fast and cheap (1 credit each)."""
    _require_admin(current_user)
    try:
        from app.tasks.cron_investor_discovery import run_investor_discovery
        result = await run_investor_discovery()
        return {"ok": True, "result": result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/triggers/investor-enrichment")
async def trigger_investor_enrichment(
    batch_size: int = 50,
    current_user: dict = Depends(get_current_user),
):
    """Phase B: fetch + structure a batch of pending ListingQueue rows, promote
    qualifying ones into InvestorListing. Runs in the background -- returns
    immediately since this is the expensive, slow part (poll GET /admin/scrape-jobs
    for progress)."""
    _require_admin(current_user)
    import asyncio
    from app.tasks.cron_investor_enrichment import run_investor_enrichment

    task = asyncio.create_task(run_investor_enrichment(batch_size=batch_size))
    _background_tasks.add(task)
    task.add_done_callback(_background_tasks.discard)
    return {"ok": True, "message": f"Enrichment started in background (batch_size={batch_size}). Poll /admin/scrape-jobs for progress."}


@router.post("/triggers/event-discovery")
async def trigger_event_discovery(
    current_user: dict = Depends(get_current_user),
):
    """Phase A: discover founder-relevant candidate events from Luma/Mookh/etc.
    Synchronous -- a handful of page scrapes, fast."""
    _require_admin(current_user)
    try:
        from app.tasks.cron_event_discovery import run_event_discovery
        result = await run_event_discovery()
        return {"ok": True, "result": result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/triggers/event-enrichment")
async def trigger_event_enrichment(
    batch_size: int = 50,
    current_user: dict = Depends(get_current_user),
):
    """Phase B: fetch full details for queued events, promote founder-relevant ones
    with a real date into NetworkingEvent. Runs in the background."""
    _require_admin(current_user)
    import asyncio
    from app.tasks.cron_event_enrichment import run_event_enrichment

    task = asyncio.create_task(run_event_enrichment(batch_size=batch_size))
    _background_tasks.add(task)
    task.add_done_callback(_background_tasks.discard)
    return {"ok": True, "message": f"Event enrichment started in background (batch_size={batch_size}). Poll /admin/scrape-jobs for progress."}


@router.post("/triggers/investor-impact-backfill")
async def trigger_investor_impact_backfill(
    batch_size: int = 50,
    current_user: dict = Depends(get_current_user),
):
    """Re-scrape investors that look impact-shaped but aren't tagged yet, to confirm
    is_impact and backfill a real application form URL for the Opportunities
    Impact Investors tab."""
    _require_admin(current_user)
    try:
        from app.tasks.cron_investor_impact_backfill import run_impact_backfill
        result = await run_impact_backfill(batch_size=batch_size)
        return {"ok": True, "result": result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/scrape-jobs")
async def list_scrape_jobs(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Recent ScrapeJob rows for progress visibility on the admin page."""
    _require_admin(current_user)
    result = await db.execute(select(ScrapeJob).order_by(desc(ScrapeJob.created_at)).limit(20))
    jobs = result.scalars().all()
    return [
        {"id": str(j.id), "source": j.source, "status": j.status, "items_found": j.items_found, "created_at": str(j.created_at)}
        for j in jobs
    ]


@router.get("/listing-queue")
async def list_listing_queue(
    status: str = "pending",
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Pending/approved/rejected discovery-queue rows for admin review."""
    _require_admin(current_user)
    result = await db.execute(
        select(ListingQueue).where(ListingQueue.status == status).order_by(desc(ListingQueue.created_at)).limit(200)
    )
    rows = result.scalars().all()
    return [{"id": str(r.id), "status": r.status, "raw_data": r.raw_data, "created_at": str(r.created_at)} for r in rows]


@router.post("/listing-queue/{item_id}/approve")
async def approve_listing_queue_item(
    item_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Manual override: mark a leftover queue row as handled without promoting it
    (e.g. admin has verified it separately, or it's fine to leave out)."""
    _require_admin(current_user)
    result = await db.execute(select(ListingQueue).where(ListingQueue.id == item_id))
    item = result.scalars().first()
    if not item:
        raise HTTPException(status_code=404, detail="Queue item not found")
    item.status = "approved"
    await db.commit()
    return {"ok": True}


@router.post("/listing-queue/{item_id}/reject")
async def reject_listing_queue_item(
    item_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Manual cleanup: discard a queue row that turned out to be junk (dead page,
    not actually an investor, etc.)."""
    _require_admin(current_user)
    result = await db.execute(select(ListingQueue).where(ListingQueue.id == item_id))
    item = result.scalars().first()
    if not item:
        raise HTTPException(status_code=404, detail="Queue item not found")
    item.status = "rejected"
    await db.commit()
    return {"ok": True}


@router.post("/investors/import-csv")
async def import_investors_csv(
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Import investor listings from a CSV export the admin already has (e.g. a
    paid Briter/InvestorList download) -- no scraping, no login, just a file."""
    _require_admin(current_user)
    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only .csv files are supported")
    try:
        from app.services.csv_import_service import import_investor_csv
        content = await file.read()
        result = await import_investor_csv(db, content)
        return {"ok": True, "result": result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/triggers/prompts")
async def trigger_prompts_workflow(
    current_user: dict = Depends(get_current_user),
):
    """Manually trigger the prompts generation workflow."""
    _require_admin(current_user)
    try:
        from app.tasks.cron_prompts import run_prompts_cron
        result = await run_prompts_cron()
        return {"ok": True, "result": result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/triggers/deals")
async def trigger_deals_ingestion(
    current_user: dict = Depends(get_current_user),
):
    """Manually trigger the Market Intelligence deals ingestion cron."""
    _require_admin(current_user)
    try:
        from app.tasks.cron_deals import run_deals_cron
        result = await run_deals_cron()
        return {"ok": True, "result": result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/triggers/investor-portfolios")
async def trigger_investor_portfolio_ingestion(
    current_user: dict = Depends(get_current_user),
):
    """Manually trigger the Market Intelligence Layer A investor-portfolio ingestion cron."""
    _require_admin(current_user)
    try:
        from app.tasks.cron_investor_portfolios import run_investor_portfolio_cron
        result = await run_investor_portfolio_cron()
        return {"ok": True, "result": result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/triggers/regulatory-registries")
async def trigger_regulatory_registry_ingestion(
    current_user: dict = Depends(get_current_user),
):
    """Manually trigger the Market Intelligence Layer C regulatory-registry ingestion cron."""
    _require_admin(current_user)
    try:
        from app.tasks.cron_regulatory_registries import run_regulatory_registry_cron
        result = await run_regulatory_registry_cron()
        return {"ok": True, "result": result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/stats/investors")
async def get_investor_stats(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get investor database statistics for the admin scraper page."""
    _require_admin(current_user)
    from app.models.listings import InvestorListing
    from sqlalchemy import func
    total = (await db.execute(select(func.count(InvestorListing.id)))).scalar() or 0
    open_count = (await db.execute(select(func.count(InvestorListing.id)).where(InvestorListing.status == "open"))).scalar() or 0
    hidden_gems = (await db.execute(select(func.count(InvestorListing.id)).where(InvestorListing.hidden_gem == True))).scalar() or 0
    ai_verified = (await db.execute(select(func.count(InvestorListing.id)).where(InvestorListing.ai_verified == True))).scalar() or 0
    categories = {}
    cat_rows = (await db.execute(
        select(InvestorListing.category, func.count(InvestorListing.id))
        .group_by(InvestorListing.category)
    )).all()
    for cat, cnt in cat_rows:
        categories[cat or "unknown"] = cnt
    return {
        "total": total,
        "open": open_count,
        "hidden_gems": hidden_gems,
        "ai_verified": ai_verified,
        "by_category": categories,
    }


@router.get("/advisor-marketplace")
async def admin_advisor_marketplace(
    admin_user: dict = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """Admin: full advisor marketplace overview — advisors, requests, revenue."""
    from app.models.advisor import AdvisorRequest, AdvisorMessage
    from sqlalchemy.orm import selectinload

    # All advisors
    advisors_res = await db.execute(
        select(AdvisorProfile, User)
        .join(User, AdvisorProfile.user_id == User.id)
        .order_by(desc(AdvisorProfile.avg_rating))
    )
    advisor_rows = advisors_res.all()

    # All requests
    reqs_res = await db.execute(
        select(AdvisorRequest)
        .options(selectinload(AdvisorRequest.messages))
        .order_by(desc(AdvisorRequest.created_at))
    )
    all_requests = reqs_res.scalars().all()

    # Revenue stats
    completed = [r for r in all_requests if r.status in ("delivered", "completed")]
    active = [r for r in all_requests if r.status in ("accepted", "in_progress", "revision_requested")]
    pending = [r for r in all_requests if r.status in ("pending", "review_pending", "review_accepted")]
    disputed = [r for r in all_requests if (r.extra_data or {}).get("dispute")]

    total_gmv = sum(r.price_usd or 0 for r in completed)
    active_gmv = sum(r.price_usd or 0 for r in active)

    def _req_dict(r):
        return {
            "id": str(r.id),
            "founder_id": str(r.founder_id),
            "advisor_id": str(r.advisor_id) if r.advisor_id else None,
            "service_type": r.service_type or "",
            "status": r.status,
            "price_usd": r.price_usd or 0,
            "turnaround_tier": r.turnaround_tier or "standard",
            "created_at": str(r.created_at),
            "deadline": str(r.deadline) if r.deadline else None,
            "message_count": len(r.messages or []),
            "dispute": (r.extra_data or {}).get("dispute"),
        }

    def _adv_dict(ap, u):
        return {
            "id": str(ap.id),
            "user_id": str(ap.user_id),
            "full_name": ap.full_name or u.email or "Unnamed",
            "email": u.email,
            "verified": ap.verified or False,
            "availability_status": ap.availability_status or "available",
            "avg_rating": ap.avg_rating or 0,
            "jobs_completed": ap.jobs_completed or 0,
            "expertise": ap.expertise or [],
            "sector_focus": ap.sector_focus or [],
        }

    return {
        "summary": {
            "total_advisors": len(advisor_rows),
            "verified_advisors": sum(1 for ap, _ in advisor_rows if ap.verified),
            "total_requests": len(all_requests),
            "completed_requests": len(completed),
            "active_requests": len(active),
            "pending_requests": len(pending),
            "disputed_requests": len(disputed),
            "total_gmv": round(total_gmv, 2),
            "active_escrow": round(active_gmv, 2),
        },
        "advisors": [_adv_dict(ap, u) for ap, u in advisor_rows],
        "recent_requests": [_req_dict(r) for r in all_requests[:50]],
        "disputed_requests": [_req_dict(r) for r in disputed],
    }


@router.get("/stats/prompts")
async def get_prompts_stats(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get prompts library statistics for the admin workflow page."""
    _require_admin(current_user)
    from app.models.prompts import Prompt
    from app.models.reference import PromptCategory
    from sqlalchemy import func, desc
    total = (await db.execute(select(func.count(Prompt.id)).where(Prompt.status == "active"))).scalar() or 0
    ai_generated = (await db.execute(select(func.count(Prompt.id)).where(Prompt.source == "ai_generated", Prompt.status == "active"))).scalar() or 0
    archived = (await db.execute(select(func.count(Prompt.id)).where(Prompt.status == "archived"))).scalar() or 0
    top_used = (await db.execute(
        select(Prompt.title, Prompt.usage_count)
        .where(Prompt.status == "active")
        .order_by(desc(Prompt.usage_count))
        .limit(5)
    )).all()
    return {
        "total_active": total,
        "ai_generated": ai_generated,
        "archived": archived,
        "top_prompts": [{"title": t, "usage_count": u or 0} for t, u in top_used],
    }
