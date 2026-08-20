from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import desc, func
from typing import List
import xml.etree.ElementTree as ET
import httpx

from app.database import get_db
from app.auth import get_current_user
from app.services.cache_service import cache
from app.models.platform import DashboardActivity
from app.models.users import FounderProfile
from app.models.agent0 import Agent0Session, Agent0Report
from app.models.sessions import SimulationSession, VoiceSession, VideoSession
from app.models.decks import DeckAnalysis
from app.schemas.dashboard import (
    ReadinessScoreSchema, ReadinessHistorySchema,
    ActivityItemSchema, ModuleProgressSchema,
)
from pydantic import BaseModel
from datetime import datetime
from sqlalchemy import update

class VaultSaveRequest(BaseModel):
    module: str
    data: dict

router = APIRouter()

@router.post("/vault/save")
async def save_to_vault(
    request: VaultSaveRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    user_id = current_user.get("id")
    query = select(FounderProfile).where(FounderProfile.user_id == user_id)
    result = await db.execute(query)
    founder = result.scalars().first()
    if not founder:
        raise HTTPException(status_code=404, detail="Founder not found")
        
    current_vault = founder.vault_data or {}
    if request.module not in current_vault:
        current_vault[request.module] = []
    
    current_vault[request.module].append({
        "timestamp": datetime.utcnow().isoformat(),
        "data": request.data
    })
    
    stmt = update(FounderProfile).where(FounderProfile.user_id == user_id).values(vault_data=current_vault)
    await db.execute(stmt)
    await db.commit()
    return {"message": "Saved to vault successfully", "vault_data": current_vault}


async def _get_founder(user_id: str, db: AsyncSession) -> FounderProfile | None:
    result = await db.execute(select(FounderProfile).where(FounderProfile.user_id == user_id))
    return result.scalars().first()


@router.get("/progress", response_model=List[ModuleProgressSchema])
async def get_module_progress(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Return live progress for all modules by querying the database.

    Cached briefly — each DB round trip here costs ~1.7-1.8s in this
    environment (see app/database.py), and this endpoint made 3-4 of them
    sequentially on every dashboard load. 30s TTL keeps repeat navigations
    fast without staying visibly stale for long after finishing something.
    """
    user_id = current_user.get("id")

    cache_key = f"dashboard_progress:{user_id}"
    cached = await cache.get(cache_key)
    if cached is not None:
        return cached

    # ── Agent 0 ──────────────────────────────────────────────────────────────
    # session_id is unique on Agent0Report, so the outer join can't fan out —
    # one query instead of two.
    agent0_row = (await db.execute(
        select(Agent0Session, Agent0Report)
        .outerjoin(Agent0Report, Agent0Report.session_id == Agent0Session.id)
        .where(Agent0Session.user_id == user_id)
        .order_by(desc(Agent0Session.created_at))
        .limit(1)
    )).first()
    latest_agent0, agent0_report = agent0_row if agent0_row else (None, None)

    agent0_status = "not_started"
    agent0_progress = 0
    agent0_last = None

    if latest_agent0:
        agent0_last = str(latest_agent0.created_at)
        if latest_agent0.status == "completed":
            agent0_status = "completed"
            agent0_progress = 100
        elif latest_agent0.status == "processing":
            agent0_status = "in_progress"
            agent0_progress = 80
        else:
            agent0_status = "in_progress"
            agent0_progress = int(min(latest_agent0.score, 99))

    # ── Simulation ───────────────────────────────────────────────────────────
    # Founder + latest simulation session in one outer join instead of two
    # sequential queries.
    sim_row = (await db.execute(
        select(FounderProfile, SimulationSession)
        .outerjoin(SimulationSession, SimulationSession.founder_id == FounderProfile.id)
        .where(FounderProfile.user_id == user_id)
        .order_by(desc(SimulationSession.created_at))
        .limit(1)
    )).first()
    latest_sim = sim_row[1] if sim_row else None
    sim_status = "not_started"
    sim_progress = 0
    sim_last = None

    if latest_sim:
        sim_last = str(latest_sim.created_at)
        if latest_sim.status == "completed":
            sim_status = "completed"
            sim_progress = 100
        else:
            sim_status = "in_progress"
            sim_progress = 30

    result = [
        {
            "module": "agent0",
            "label": "Agent 0 — Founder DNA",
            "icon": "bot",
            "progress": agent0_progress,
            "status": agent0_status,
            "last_activity": agent0_last,
            "cta_label": "View Report" if agent0_status == "completed" else "Start Assessment",
            "cta_url": "/agent0",
        },
        {
            "module": "deck_studio",
            "label": "Deck Studio",
            "icon": "presentation",
            "progress": 0,
            "status": "not_started",
            "last_activity": None,
            "cta_label": "Upload Deck",
            "cta_url": "/deck/review",
        },
        {
            "module": "simulation",
            "label": "Investor Simulation",
            "icon": "users",
            "progress": sim_progress,
            "status": sim_status,
            "last_activity": sim_last,
            "cta_label": "Start Simulation",
            "cta_url": "/simulation",
        },
        {
            "module": "voice",
            "label": "Voice Coach",
            "icon": "mic",
            "progress": 0,
            "status": "not_started",
            "last_activity": None,
            "cta_label": "Practice Pitch",
            "cta_url": "/voice",
        },
        {
            "module": "video",
            "label": "Video Review",
            "icon": "video",
            "progress": 0,
            "status": "not_started",
            "last_activity": None,
            "cta_label": "Record Session",
            "cta_url": "/video",
        },
    ]

    await cache.set(cache_key, result, ttl=30)
    return result


@router.get("/readiness", response_model=ReadinessScoreSchema)
async def get_readiness_score(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Return the founder's readiness score from the database, calculated dynamically.

    Cached briefly (30s) — this endpoint made 7-8 sequential DB round trips, each
    costing ~1.7-1.8s in this environment (see app/database.py).
    """
    user_id = current_user.get("id")

    cache_key = f"dashboard_readiness:{user_id}"
    cached = await cache.get(cache_key)
    if cached is not None:
        return cached

    result = await db.execute(select(FounderProfile).where(FounderProfile.user_id == user_id))
    founder = result.scalars().first()

    if not founder:
        # Return zero scores for new users instead of 404
        return {
            "overall": 0.0,
            "deck_score": 0.0,
            "simulation_score": 0.0,
            "voice_score": 0.0,
            "video_score": 0.0,
            "tier": "low",
            "updated_at": "",
            "breakdown": [],
            "dimensions": {},
        }

    # 1. Agent 0 score — session + report in one outer join (session_id is
    # unique on Agent0Report, so the join can't fan out).
    agent0_score = 0.0
    agent0_row = (await db.execute(
        select(Agent0Session, Agent0Report)
        .outerjoin(Agent0Report, Agent0Report.session_id == Agent0Session.id)
        .where(Agent0Session.user_id == user_id)
        .order_by(desc(Agent0Session.created_at))
        .limit(1)
    )).first()
    dimension_scores: dict = {}
    latest_agent0, latest_report = agent0_row if agent0_row else (None, None)
    if latest_agent0:
        if latest_report and latest_report.report_data:
            agent0_score = float(latest_report.report_data.get("readiness_score") or latest_agent0.score or 0.0)
            # Real per-dimension breakdown the Agent 0 LLM already computes
            # (vision/execution/traction/governance) -- was generated and
            # stored on every report but never actually returned to any
            # caller, so the Dashboard's "Founder Signal Radar" widget had
            # nothing real to show and silently filled every bar with
            # Math.random() instead. Surfacing the real numbers here is what
            # lets that widget stop fabricating data.
            raw_dims = latest_report.report_data.get("dimension_scores")
            if isinstance(raw_dims, dict):
                dimension_scores = {k: float(v) for k, v in raw_dims.items() if isinstance(v, (int, float))}
        else:
            agent0_score = float(latest_agent0.score or 0.0)

    # 2-5. Deck / Simulation / Voice / Video scores — four correlated scalar
    # subqueries collapsed into a single round trip instead of four.
    deck_subq = (
        select(DeckAnalysis.overall_score)
        .where(DeckAnalysis.founder_id == founder.id)
        .order_by(desc(DeckAnalysis.created_at))
        .limit(1)
        .scalar_subquery()
    )
    sim_subq = (
        select(SimulationSession.overall_score)
        .where(SimulationSession.founder_id == founder.id, SimulationSession.status == "completed")
        .order_by(desc(SimulationSession.created_at))
        .limit(1)
        .scalar_subquery()
    )
    voice_subq = (
        select(VoiceSession.overall_score)
        .where(VoiceSession.founder_id == founder.id)
        .order_by(desc(VoiceSession.created_at))
        .limit(1)
        .scalar_subquery()
    )
    video_subq = (
        select(VideoSession.overall_score)
        .where(VideoSession.founder_id == founder.id)
        .order_by(desc(VideoSession.created_at))
        .limit(1)
        .scalar_subquery()
    )
    scores_row = (await db.execute(select(deck_subq, sim_subq, voice_subq, video_subq))).one()
    deck_score_val, sim_score_val, voice_score_val, video_score_val = scores_row

    deck_score = float(deck_score_val) if deck_score_val is not None else 0.0
    sim_score = float(sim_score_val) if sim_score_val is not None else 0.0
    voice_score = float(voice_score_val) if voice_score_val is not None else 0.0
    video_score = float(video_score_val) if video_score_val is not None else 0.0

    # 6. Compound dynamic readiness score (Base 10 + 90 max distributed points).
    # Video Review is gated to "Coming Soon" (VIDEO_REVIEW_ENABLED=false on the
    # frontend) -- its old 15-pt slot was still in this formula, meaning no
    # founder could reach 100 (or realistically the "ready" tier) since those
    # points were structurally unearnable. Reassigned video's 15 pts to Voice
    # Coach (its closest sibling module) so the other four modules sum to the
    # full 90 again. Video's own contribution is kept as pure bonus on top --
    # not required, but a founder with a historical video score (recorded
    # before the gate) still gets credit for it rather than losing it outright.
    dna_contrib = 20.0 * (agent0_score / 100.0) if agent0_score > 0 else 0.0
    deck_contrib = 25.0 * (deck_score / 100.0) if deck_score > 0 else 0.0
    sim_contrib = 25.0 * (sim_score / 100.0) if sim_score > 0 else 0.0
    voice_contrib = 20.0 * (voice_score / 100.0) if voice_score > 0 else 0.0
    video_bonus = 15.0 * (video_score / 100.0) if video_score > 0 else 0.0

    overall_comp = 10.0 + dna_contrib + deck_contrib + sim_contrib + voice_contrib + video_bonus
    overall = round(max(0.0, min(100.0, overall_comp)), 1)

    # Sync back to DB founder profile readiness_score column for parity
    if overall != founder.readiness_score:
        founder.readiness_score = overall
        await db.commit()

    # 7. Compile explainability breakdown
    breakdown = []
    if agent0_score > 0:
        breakdown.append(f"DNA Assessment: Completed ({round(dna_contrib, 1)} pts / 20.0 max)")
    else:
        breakdown.append("DNA Assessment: Not started (Complete DNA assessment to earn up to 20 pts)")

    if deck_score > 0:
        breakdown.append(f"Deck Doctor: Slide analysis completed ({round(deck_contrib, 1)} pts / 25.0 max)")
    else:
        breakdown.append("Deck Doctor: No deck analyzed (Upload deck for AI analysis to earn up to 25 pts)")

    if sim_score > 0:
        breakdown.append(f"Investor Simulator: Mock sessions completed ({round(sim_contrib, 1)} pts / 25.0 max)")
    else:
        breakdown.append("Investor Simulator: No simulation complete (Practice pitch simulation to earn up to 25 pts)")

    if voice_score > 0:
        breakdown.append(f"Voice Coach: Delivery practiced ({round(voice_contrib, 1)} pts / 20.0 max)")
    else:
        breakdown.append("Voice Coach: Not practiced (Test delivery on voice coach to earn up to 20 pts)")

    # Video Review is gated to "Coming Soon" -- not part of the achievable
    # 100, but a bonus for anyone with a score from before the gate.
    if video_score > 0:
        breakdown.append(f"Video Review: Bonus from a prior recording ({round(video_bonus, 1)} pts)")

    tier = "low"
    if overall > 50:
        tier = "mid"
    if overall > 75:
        tier = "high"
    if overall > 90:
        tier = "ready"

    readiness_result = {
        "overall": overall,
        "deck_score": deck_score,
        "simulation_score": sim_score,
        "voice_score": voice_score,
        "video_score": video_score,
        "tier": tier,
        "updated_at": str(founder.created_at),
        "breakdown": breakdown,
        "dimensions": dimension_scores,
    }
    await cache.set(cache_key, readiness_result, ttl=30)
    return readiness_result


@router.get("/readiness/history", response_model=ReadinessHistorySchema)
async def get_readiness_history(current_user: dict = Depends(get_current_user)):
    return {"scores": []}


@router.get("/activity", response_model=List[ActivityItemSchema])
async def get_recent_activity(
    limit: int = 10,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Return recent dashboard activity for the user."""
    user_id = current_user.get("id")

    try:
        query = (
            select(DashboardActivity)
            .where(DashboardActivity.user_id == user_id)
            .order_by(desc(DashboardActivity.created_at))
            .limit(limit)
        )
        result = await db.execute(query)
        activities = result.scalars().all()

        return [
            {
                "id": str(act.id),
                "module": act.module,
                "action": getattr(act, "action", "activity"),
                "description": act.description,
                "timestamp": str(act.created_at),
            }
            for act in activities
        ]
    except Exception:
        # Schema mismatch (e.g. 'action' column not yet migrated) — return empty list
        # rather than a 500 that breaks the whole dashboard.
        return []


@router.get("/agents")
async def get_agents_status(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Return the status of all agents for the current user."""
    user_id = current_user.get("id")

    cache_key = f"dashboard_agents:{user_id}"
    cached = await cache.get(cache_key)
    if cached is not None:
        return cached

    # Agent 0 sessions + the latest one's report in a single outer join
    # (session_id is unique on Agent0Report, so this can't fan out rows).
    agent0_rows = (await db.execute(
        select(Agent0Session, Agent0Report)
        .outerjoin(Agent0Report, Agent0Report.session_id == Agent0Session.id)
        .where(Agent0Session.user_id == user_id)
        .order_by(desc(Agent0Session.created_at))
        .limit(5)
    )).all()
    agent0_sessions = [row[0] for row in agent0_rows]
    latest_report = agent0_rows[0][1] if agent0_rows else None

    agents = [
        {
            "id": "agent0",
            "name": "Founder DNA Analyst",
            "description": "Maps your founder archetype, strengths, blind spots, and investor match.",
            "icon": "bot",
            "status": agent0_sessions[0].status if agent0_sessions else "not_started",
            "sessions_count": len(agent0_sessions),
            "latest_session_id": str(agent0_sessions[0].id) if agent0_sessions else None,
            "latest_report": {
                "archetype": latest_report.archetype,
                "strengths": latest_report.strengths,
                "investor_match": latest_report.investor_match,
            } if latest_report else None,
            "cta_url": "/agent0",
            "cta_label": "View Report" if latest_report else "Start Assessment",
        },
        {
            "id": "simulation",
            "name": "Investor Simulation",
            "description": "Practice your pitch with AI investor personas — Alex Chen, Priya Sharma, Marcus Okafor.",
            "icon": "users",
            "status": "not_started",
            "sessions_count": 0,
            "latest_session_id": None,
            "latest_report": None,
            "cta_url": "/simulation",
            "cta_label": "Start Simulation",
        },
        {
            "id": "deck_coach",
            "name": "Deck Coach",
            "description": "Upload your pitch deck and get slide-by-slide AI feedback from our deck analysis agent.",
            "icon": "presentation",
            "status": "not_started",
            "sessions_count": 0,
            "latest_session_id": None,
            "latest_report": None,
            "cta_url": "/deck/review",
            "cta_label": "Upload Deck",
        },
    ]

    result = {"agents": agents}
    await cache.set(cache_key, result, ttl=30)
    return result


@router.get("/feed")
async def get_dashboard_feed(current_user: dict = Depends(get_current_user)):
    """Supplies the dynamic streams for the Founder Dashboard — scrapes live startup news."""
    news_items = []
    try:
        # Use async httpx so we never block the FastAPI event loop while fetching the RSS feed.
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(
                "https://techcrunch.com/feed/",
                headers={"User-Agent": "Mozilla/5.0"},
                follow_redirects=True,
            )
            resp.raise_for_status()
            root = ET.fromstring(resp.text)
            for i, item in enumerate(root.findall("./channel/item")[:3]):
                title_el   = item.find("title")
                link_el    = item.find("link")
                pubdate_el = item.find("pubDate")
                news_items.append({
                    "id":     str(i),
                    "title":  title_el.text   if title_el   is not None else "No title",
                    "source": "TechCrunch",
                    "date":   (pubdate_el.text[:16] if pubdate_el is not None else ""),
                    "url":    link_el.text    if link_el    is not None else "#",
                })
    except Exception:
        news_items = [
            {"id": "1", "title": "African tech funding crosses $1B mark in Q1", "source": "Disrupt Africa", "date": "1 day ago", "url": "#"},
            {"id": "2", "title": "Stripe acquires Bridge for $1.1B in stablecoin push", "source": "TechCrunch", "date": "2 days ago", "url": "#"},
            {"id": "3", "title": "Y Combinator opens applications for the next batch", "source": "YC Blog", "date": "3 days ago", "url": "#"},
        ]

    return {
        "fellowships": [
            {"id": "1", "title": "Y Combinator S24", "deadline": "2025-04-15", "type": "Accelerator", "url": "https://ycombinator.com"},
            {"id": "2", "title": "Techstars Lagos", "deadline": "2025-05-01", "type": "Accelerator", "url": "https://techstars.com"},
            {"id": "3", "title": "Google Black Founders Fund", "deadline": "2025-06-10", "type": "Equity-Free Grant", "url": "#"},
        ],
        "news": news_items,
        "ai_hacks": [
            {"id": "1", "title": "The 'Brutal VC' Prompt", "description": "Paste your entire deck text into Claude and use the brutal VC prompt from our Prompt Library to spot logic gaps."},
            {"id": "2", "title": "Automated Competitor Analysis", "description": "Use Perplexity AI to instantly map out the feature parity of your top 5 competitors in under 3 minutes."},
            {"id": "3", "title": "Investor Email Personalization", "description": "Feed an investor's latest 3 posts into an LLM to generate a highly customized intro sentence for your cold email."},
        ],
    }
