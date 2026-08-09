import json
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import desc
from pydantic import BaseModel
from typing import Optional, Any, List

from app.database import get_db
from app.auth import get_current_user
from app.models.users import FounderProfile
from app.models.sessions import VoiceSession
from app.services.llm_service import llm_service

router = APIRouter()


class PersonalizationUpdate(BaseModel):
    investor_persona: Optional[str] = None
    feedback_tone: Optional[str] = None
    target_raise_usd: Optional[float] = None
    funding_target: Optional[str] = None
    traction_summary: Optional[str] = None
    hardest_objection: Optional[str] = None
    ai_coach_persona: Optional[str] = None
    founder_dna: Optional[dict] = None
    founder_voice: Optional[dict] = None
    # Core profile fields — updatable here so OAuth signups (which skip the
    # email/password wizard that normally collects these) can fill them in
    # on a post-signup "complete your profile" step.
    startup_name: Optional[str] = None
    sector: Optional[str] = None
    stage: Optional[str] = None
    country: Optional[str] = None
    founder_type: Optional[str] = None
    full_name: Optional[str] = None
    # Classification fields — narrow down `sector` for better investor matching.
    sub_vertical: Optional[str] = None
    business_model: Optional[str] = None
    target_customer_segment: Optional[str] = None
    monthly_revenue_range: Optional[str] = None
    funding_raised_range: Optional[str] = None
    operating_countries: Optional[List[str]] = None


async def _get_founder(user_id: str, db: AsyncSession) -> FounderProfile:
    import uuid
    u_uuid = uuid.UUID(user_id) if isinstance(user_id, str) else user_id
    result = await db.execute(select(FounderProfile).where(FounderProfile.user_id == u_uuid))
    founder = result.scalars().first()
    if not founder:
        founder = FounderProfile(user_id=u_uuid, full_name="Founder")
        db.add(founder)
        await db.commit()
        await db.refresh(founder)
    return founder


@router.get("/profile")
async def get_personalization_profile(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Returns full founder personalization data."""
    founder = await _get_founder(current_user.get("id"), db)
    dna = founder.founder_dna if isinstance(founder.founder_dna, dict) else {}
    voice = founder.founder_voice if isinstance(founder.founder_voice, dict) else {}
    
    return {
        "investor_persona": founder.investor_persona,
        "feedback_tone": founder.feedback_tone or "balanced",
        "target_raise_usd": founder.target_raise_usd,
        "funding_target": founder.funding_target,
        "traction_summary": founder.traction_summary,
        "hardest_objection": founder.hardest_objection,
        "saved_investor_ids": founder.saved_investor_ids or [],
        "roadmap_data": founder.roadmap_data,
        "ai_coach_persona": founder.ai_coach_persona or "vc_partner",
        # core profile fields for convenience
        "startup_name": founder.startup_name,
        "sector": founder.sector,
        "stage": founder.stage,
        "country": founder.country,
        "founder_type": founder.founder_type,
        "founder_dna": founder.founder_dna or {},
        "founder_voice": founder.founder_voice or {},
        # classification fields
        "sub_vertical": founder.sub_vertical,
        "business_model": founder.business_model,
        "target_customer_segment": founder.target_customer_segment,
        "monthly_revenue_range": founder.monthly_revenue_range,
        "funding_raised_range": founder.funding_raised_range,
        "operating_countries": founder.operating_countries or [],
    }


@router.put("/profile")
async def update_personalization_profile(
    body: PersonalizationUpdate,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update personalization fields on the founder profile."""
    founder = await _get_founder(current_user.get("id"), db)

    if body.investor_persona is not None:
        founder.investor_persona = body.investor_persona
    if body.feedback_tone is not None:
        founder.feedback_tone = body.feedback_tone
    if body.target_raise_usd is not None:
        founder.target_raise_usd = body.target_raise_usd
    if body.funding_target is not None:
        founder.funding_target = body.funding_target
    if body.traction_summary is not None:
        founder.traction_summary = body.traction_summary
    if body.hardest_objection is not None:
        founder.hardest_objection = body.hardest_objection
    if body.ai_coach_persona is not None:
        founder.ai_coach_persona = body.ai_coach_persona
    if body.founder_dna is not None:
        founder.founder_dna = body.founder_dna
        from sqlalchemy.orm.attributes import flag_modified
        flag_modified(founder, "founder_dna")
    if body.founder_voice is not None:
        founder.founder_voice = body.founder_voice
        from sqlalchemy.orm.attributes import flag_modified
        flag_modified(founder, "founder_voice")
    if body.startup_name is not None:
        founder.startup_name = body.startup_name
    if body.sector is not None:
        founder.sector = body.sector
    if body.stage is not None:
        founder.stage = body.stage
    if body.country is not None:
        founder.country = body.country
    if body.founder_type is not None:
        founder.founder_type = body.founder_type
    if body.full_name is not None:
        founder.full_name = body.full_name
    if body.sub_vertical is not None:
        founder.sub_vertical = body.sub_vertical
    if body.business_model is not None:
        founder.business_model = body.business_model
    if body.target_customer_segment is not None:
        founder.target_customer_segment = body.target_customer_segment
    if body.monthly_revenue_range is not None:
        founder.monthly_revenue_range = body.monthly_revenue_range
    if body.funding_raised_range is not None:
        founder.funding_raised_range = body.funding_raised_range
    if body.operating_countries is not None:
        founder.operating_countries = body.operating_countries
        from sqlalchemy.orm.attributes import flag_modified
        flag_modified(founder, "operating_countries")

    await db.commit()
    return {"message": "Profile updated"}


@router.post("/founder-voice/enhance")
async def enhance_founder_voice(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Analyzes historical interaction data (simulation chat, advisor messages)
    to define the founder's unique communication style.
    """
    founder = await _get_founder(current_user.get("id"), db)
    
    # Gather samples
    samples = []
    
    # 1. From simulations
    from app.models.sessions import SimulationSession, SimulationTurn
    sim_turns = await db.execute(
        select(SimulationTurn.user_message)
        .join(SimulationSession, SimulationTurn.session_id == SimulationSession.id)
        .where(SimulationSession.founder_id == founder.id)
        .order_by(desc(SimulationTurn.created_at))
        .limit(20)
    )
    for row in sim_turns.scalars():
        if row: samples.append(row)
        
    # 2. From advisor messages
    from app.models.advisor import AdvisorMessage
    advisor_msgs = await db.execute(
        select(AdvisorMessage.content)
        .where(AdvisorMessage.sender_id == current_user.get("id"))
        .order_by(desc(AdvisorMessage.created_at))
        .limit(10)
    )
    for row in advisor_msgs.scalars():
        if row: samples.append(row)

    if not samples:
        raise HTTPException(status_code=400, detail="Not enough writing samples found. Engage with Agent 0 or Simulation first.")
        
    full_sample_text = "\n---\n".join(samples)
    
    try:
        raw_json = await llm_service.extract_founder_voice(full_sample_text)
        start = raw_json.find("{")
        end = raw_json.rfind("}") + 1
        if start != -1:
            extracted_voice = json.loads(raw_json[start:end])
            founder.founder_voice = extracted_voice
            from sqlalchemy.orm.attributes import flag_modified
            flag_modified(founder, "founder_voice")
            await db.commit()
            return {"founder_voice": extracted_voice, "message": "Voice profile synthesized"}
        else:
            raise HTTPException(status_code=500, detail="AI failed to generate voice JSON")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/investor-watchlist/{investor_id}")
async def add_investor_watchlist(
    investor_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Add an investor to the saved watchlist."""
    founder = await _get_founder(current_user.get("id"), db)
    current_list = founder.saved_investor_ids or []
    if investor_id not in current_list:
        # SQLAlchemy JSONB needs a new list object to detect change
        founder.saved_investor_ids = current_list + [investor_id]
        from sqlalchemy.orm.attributes import flag_modified
        flag_modified(founder, "saved_investor_ids")
        await db.commit()
    return {"saved_investor_ids": founder.saved_investor_ids}


@router.delete("/investor-watchlist/{investor_id}")
async def remove_investor_watchlist(
    investor_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Remove an investor from the saved watchlist."""
    founder = await _get_founder(current_user.get("id"), db)
    current_list = founder.saved_investor_ids or []
    founder.saved_investor_ids = [i for i in current_list if i != investor_id]
    from sqlalchemy.orm.attributes import flag_modified
    flag_modified(founder, "saved_investor_ids")
    await db.commit()
    return {"saved_investor_ids": founder.saved_investor_ids}


@router.get("/roadmap")
async def get_roadmap(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Returns stored roadmap_data for the founder."""
    founder = await _get_founder(current_user.get("id"), db)
    return {"roadmap_data": founder.roadmap_data}


@router.post("/roadmap/generate")
async def generate_roadmap(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Generate an adaptive roadmap from the latest voice session scores."""
    founder = await _get_founder(current_user.get("id"), db)

    # Fetch the most recent completed voice session
    result = await db.execute(
        select(VoiceSession)
        .where(
            VoiceSession.founder_id == founder.id,
            VoiceSession.status == "completed",
        )
        .order_by(desc(VoiceSession.created_at))
        .limit(1)
    )
    latest_session = result.scalars().first()

    scores_json = {}
    if latest_session and latest_session.deep_analysis:
        da = latest_session.deep_analysis
        scores_json = {
            "overall_score": da.get("overall_score", 5),
            "delivery": da.get("delivery", {}),
            "content": da.get("content", {}),
            "investor_readiness": da.get("investor_readiness", "not ready"),
        }
    elif latest_session and latest_session.dimensions_score:
        scores_json = latest_session.dimensions_score
    else:
        # Fallback: use founder readiness score
        scores_json = {
            "overall_score": founder.readiness_score or 5,
            "note": "Based on Founder DNA assessment. Complete a voice pitch for deeper insights.",
        }

    system_prompt = (
        "You are an expert startup pitch coach for African founders. "
        "Generate a JSON action plan based on the founder's readiness scores. "
        "Return ONLY valid JSON, no markdown fences."
    )
    user_msg = (
        f"Given this founder's readiness scores: {json.dumps(scores_json)}\n\n"
        "Generate a JSON action plan:\n"
        '{"priority_actions": [{"rank": 1, "tool": "deck", "dimension": "Market Sizing", '
        '"current_score": 4, "target_score": 8, "action": "specific actionable step", '
        '"why": "investor concern this addresses", "estimated_sessions": 2}], '
        '"weekly_focus": "...", "investor_readiness_level": "early|mid|late", '
        '"next_milestone": "..."}\n'
        "Return ONLY valid JSON."
    )

    roadmap_data = None
    try:
        response = await llm_service.generate_chat_response(
            [{"role": "user", "content": user_msg}],
            system_prompt=system_prompt,
            model="claude-sonnet-4-5",
            timeout=30.0,
        )
        start = response.find("{")
        end = response.rfind("}") + 1
        if start != -1:
            roadmap_data = json.loads(response[start:end])
    except Exception as e:
        print(f"[ROADMAP] LLM failed: {e}", flush=True)

    if not roadmap_data:
        # Sensible fallback
        roadmap_data = {
            "priority_actions": [
                {
                    "rank": 1,
                    "tool": "voice",
                    "dimension": "Pitch Delivery",
                    "current_score": int(scores_json.get("overall_score", 5)),
                    "target_score": 8,
                    "action": "Record a 60-second elevator pitch and review the deep analysis report",
                    "why": "Investors form 70% of their impression in the first 60 seconds",
                    "estimated_sessions": 3,
                },
                {
                    "rank": 2,
                    "tool": "deck",
                    "dimension": "Market Credibility",
                    "current_score": 4,
                    "target_score": 8,
                    "action": "Add bottom-up TAM/SAM/SOM calculation with cited sources to your deck",
                    "why": "Unsupported market size claims are the #1 investor red flag",
                    "estimated_sessions": 1,
                },
                {
                    "rank": 3,
                    "tool": "simulation",
                    "dimension": "Objection Handling",
                    "current_score": 5,
                    "target_score": 9,
                    "action": "Run 3 simulation sessions with a skeptical VC persona",
                    "why": "Prepared founders raise faster — handle objections before the room",
                    "estimated_sessions": 3,
                },
            ],
            "weekly_focus": "Focus this week on tightening your opening 30 seconds — it sets the entire tone of the pitch.",
            "investor_readiness_level": "early",
            "next_milestone": "Score 7+ across all content dimensions in voice analysis",
        }

    founder.roadmap_data = roadmap_data
    from sqlalchemy.orm.attributes import flag_modified
    flag_modified(founder, "roadmap_data")
    await db.commit()

    return {"roadmap_data": roadmap_data}


@router.get("/pitch-timeline")
async def get_pitch_timeline(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Returns all voice sessions ordered by created_at with their deep_analysis scores."""
    founder = await _get_founder(current_user.get("id"), db)

    result = await db.execute(
        select(VoiceSession)
        .where(VoiceSession.founder_id == founder.id)
        .order_by(VoiceSession.created_at)
    )
    sessions = result.scalars().all()

    timeline = []
    for s in sessions:
        entry = {
            "id": str(s.id),
            "status": s.status,
            "created_at": s.created_at.isoformat() if s.created_at else None,
            "overall_score": s.overall_score,
            "deep_analysis": s.deep_analysis,
            "dimensions_score": s.dimensions_score,
        }
        timeline.append(entry)

    return {"timeline": timeline}


@router.post("/founder-dna/enhance")
async def enhance_founder_dna(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Scans recent deck analyses, Agent 0 reports, and voice sessions
    to extract factual Founder DNA into the structured schema.
    """
    founder = await _get_founder(current_user.get("id"), db)
    
    # 1. Gather all unstructured context
    context_parts = []
    
    # Deck analysis
    from app.models.decks import DeckAnalysis
    deck_res = await db.execute(select(DeckAnalysis).where(DeckAnalysis.founder_id == founder.id).order_by(desc(DeckAnalysis.created_at)).limit(1))
    latest_deck = deck_res.scalars().first()
    if latest_deck:
        context_parts.append(f"LATEST PITCH DECK ANALYSIS:\n{json.dumps(latest_deck.analysis_data)}")

    # Agent 0 Report
    from app.models.agent0 import Agent0Session, Agent0Report
    agent0_res = await db.execute(
        select(Agent0Report)
        .join(Agent0Session, Agent0Report.session_id == Agent0Session.id)
        .where(Agent0Session.user_id == current_user.get("id"))
        .order_by(desc(Agent0Report.created_at))
        .limit(1)
    )
    latest_agent0 = agent0_res.scalars().first()
    if latest_agent0:
        context_parts.append(f"AGENT 0 READINESS REPORT:\n{json.dumps(latest_agent0.report_data)}")

    # Voice sessions
    voice_res = await db.execute(select(VoiceSession).where(VoiceSession.founder_id == founder.id).order_by(desc(VoiceSession.created_at)).limit(2))
    recent_voice = voice_res.scalars().all()
    for v in recent_voice:
        if v.deep_analysis:
            context_parts.append(f"VOICE PITCH ANALYSIS (Sess ID: {v.id}):\n{json.dumps(v.deep_analysis)}")

    if not context_parts:
        # Fallback to current profile info
        profile_info = {
            "startup_name": founder.startup_name,
            "sector": founder.sector,
            "stage": founder.stage,
            "country": founder.country,
            "traction": founder.traction_summary,
            "ask": founder.target_raise_usd
        }
        context_parts.append(f"CURRENT PROFILE INFO:\n{json.dumps(profile_info)}")

    full_context = "\n\n---\n\n".join(context_parts)
    
    # 2. Call extraction service
    try:
        raw_json = await llm_service.extract_founder_dna(full_context)
        
        # Clean up JSON (it might be in a code block)
        start = raw_json.find("{")
        end = raw_json.rfind("}") + 1
        if start != -1:
            extracted_dna = json.loads(raw_json[start:end])
            founder.founder_dna = extracted_dna
            from sqlalchemy.orm.attributes import flag_modified
            flag_modified(founder, "founder_dna")
            await db.commit()
            return {"founder_dna": extracted_dna, "message": "DNA successfully extracted and saved"}
        else:
            raise HTTPException(status_code=500, detail="AI failed to generate valid JSON DNA")
            
    except Exception as e:
        print(f"[DNA] Enhancement failed: {e}", flush=True)
        raise HTTPException(status_code=500, detail=f"Enhancement error: {str(e)}")
