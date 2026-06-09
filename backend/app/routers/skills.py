"""
VenturePrep — Founder Skills Engine Router
/api/v1/skills

Section 6.2: Added evidence-based LLM skill scoring via POST /skills/assess
"""
from fastapi import APIRouter, Depends, Query, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from typing import Optional, List
import uuid

from app.auth import optional_user, get_current_user
from app.database import get_db
from app.models.sessions import SimulationSession, SimulationTurn
from app.models.agent0 import Agent0Session, Agent0Answer, Agent0Report
from app.models.users import FounderProfile
from app.services.skills_engine import (
    get_all_skills,
    get_recommended_skills,
    get_skills_by_gap,
    get_skills_by_category,
    SKILL_LIBRARY,
)
from app.services.llm_service import llm_service
from pydantic import BaseModel

router = APIRouter()

CATEGORIES = ["fundraising", "research", "marketing", "operations", "product", "thinking", "legal"]


@router.get("/")
async def list_skills(
    category: Optional[str] = None,
    stage: Optional[str] = None,
    startup_type: Optional[str] = None,
    current_user: dict = Depends(optional_user),
):
    """Return all skills, optionally filtered."""
    skills = get_all_skills()
    if category and category != "all":
        skills = [s for s in skills if s["category"] == category]
    if stage:
        skills = [s for s in skills if "all" in s["stages"] or stage in s["stages"]]
    if startup_type:
        skills = [s for s in skills if "all" in s["startup_types"] or startup_type in s["startup_types"]]
    return {"skills": skills, "total": len(skills)}


@router.get("/recommended")
async def recommended_skills(
    stage:        Optional[str] = Query(None),
    startup_type: Optional[str] = Query(None),
    business_model: Optional[str] = Query(None),
    industry:     Optional[str] = Query(None),
    gaps:         Optional[str] = Query(None),   # comma-separated gap_tags
    limit:        int = Query(6, ge=1, le=20),
    current_user: dict = Depends(optional_user),
):
    """
    Return recommended skills for a founder context.
    If no context provided, falls back to user profile or returns featured skills.
    """
    context: dict = {}

    if current_user:
        context = {
            "stage":          current_user.get("stage", "pre_seed"),
            "startup_type":   current_user.get("startup_type", current_user.get("founder_type", "for_profit")),
            "business_model": current_user.get("business_model", "b2b"),
            "industry":       current_user.get("sector", "general"),
            "gaps":           current_user.get("gaps", []),
        }

    if stage:        context["stage"] = stage
    if startup_type: context["startup_type"] = startup_type
    if business_model: context["business_model"] = business_model
    if industry:     context["industry"] = industry
    if gaps:         context["gaps"] = gaps.split(",")

    if not context:
        context = {"stage": "pre_seed", "startup_type": "for_profit", "business_model": "b2b"}

    skills = get_recommended_skills(context, limit=limit)
    return {"skills": skills, "context": context}


@router.get("/categories")
async def list_categories():
    """Return all skill categories with counts."""
    return [
        {
            "id": cat,
            "label": cat.replace("_", " ").title(),
            "count": len([s for s in SKILL_LIBRARY if s["category"] == cat]),
        }
        for cat in CATEGORIES
    ]


@router.get("/by-gap/{gap_tag}")
async def skills_by_gap(
    gap_tag: str,
    current_user: dict = Depends(optional_user),
):
    """Return skills that address a specific founder gap dimension."""
    skills = get_skills_by_gap(gap_tag)
    return {"skills": skills, "gap": gap_tag, "total": len(skills)}


# ---------------------------------------------------------------------------
# Section 6.2 - Evidence-based LLM Skill Assessment
# ---------------------------------------------------------------------------

class SkillAssessRequest(BaseModel):
    """
    Optional payload to specify evidence sources.
    If not provided, the endpoint auto-fetches the latest simulation
    transcript and Agent 0 report for the authenticated founder.
    """
    simulation_session_id: Optional[str] = None
    skill_ids: Optional[List[str]] = None
    limit: int = 6


@router.post("/assess")
async def assess_founder_skills(
    payload: SkillAssessRequest = None,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """
    Section 6.2 - Evidence-based LLM skill scoring.

    Pulls the founder's most recent simulation transcript and Agent 0 DNA report,
    then asks Claude to score each skill with real behavioral evidence - not
    self-reported rubric data.

    Returns skills with:
      - evidence_score: 0-100 LLM-judged score
      - evidence_quote: Specific quote/behavior that justifies the score
      - gap_assessment: What the founder needs to improve
      - confidence: high|medium|low (based on evidence quality)
    """
    if payload is None:
        payload = SkillAssessRequest()

    # Fetch founder profile
    f_result = await db.execute(
        select(FounderProfile).where(FounderProfile.user_id == user.id)
    )
    founder = f_result.scalars().first()
    if not founder:
        raise HTTPException(status_code=404, detail="Founder profile not found")

    # Fetch simulation evidence
    sim_session = None
    sim_transcript = ""

    if payload.simulation_session_id:
        try:
            session_id = uuid.UUID(payload.simulation_session_id)
            s_result = await db.execute(
                select(SimulationSession).where(
                    SimulationSession.id == session_id,
                    SimulationSession.founder_id == founder.id,
                )
            )
            sim_session = s_result.scalars().first()
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid session_id format")
    else:
        s_result = await db.execute(
            select(SimulationSession)
            .where(
                SimulationSession.founder_id == founder.id,
                SimulationSession.status == "completed",
            )
            .order_by(SimulationSession.created_at.desc())
            .limit(1)
        )
        sim_session = s_result.scalars().first()

    if sim_session:
        t_result = await db.execute(
            select(SimulationTurn)
            .where(SimulationTurn.session_id == sim_session.id)
            .order_by(SimulationTurn.created_at)
        )
        turns = t_result.scalars().all()
        lines = []
        for turn in turns:
            speaker = "Investor" if turn.speaker == "persona" else "Founder"
            lines.append(f"{speaker}: {turn.content}")
        sim_transcript = "\n".join(lines)[:6000]

    # Fetch Agent 0 DNA evidence
    dna_summary = ""
    a_result = await db.execute(
        select(Agent0Report)
        .join(Agent0Session, Agent0Session.id == Agent0Report.session_id)
        .where(Agent0Session.user_id == user.id)
        .order_by(Agent0Report.created_at.desc())
        .limit(1)
    )
    a0_report = a_result.scalars().first()
    if a0_report and a0_report.report_data:
        dna_summary = str(a0_report.report_data)[:2000]

    if not sim_transcript and not dna_summary:
        raise HTTPException(
            status_code=422,
            detail="No simulation transcript or DNA report found. Complete at least one simulation or Agent 0 session first."
        )

    # Select skills to assess
    if payload.skill_ids:
        skills_to_assess = [
            s for s in SKILL_LIBRARY
            if s["id"] in payload.skill_ids or s.get("slug") in payload.skill_ids
        ][:payload.limit]
    else:
        context = {
            "stage": founder.stage or "pre_seed",
            "startup_type": founder.founder_type or "for_profit",
            "business_model": "b2b",
        }
        skills_to_assess = get_recommended_skills(context, limit=payload.limit)

    if not skills_to_assess:
        raise HTTPException(status_code=404, detail="No skills found to assess")

    skill_list = "\n".join([
        f"- {s['id']} | {s['title']} | Category: {s['category']} | Outcome: {s.get('outcome', '')}"
        for s in skills_to_assess
    ])

    evidence_block = ""
    if sim_transcript:
        evidence_block += f"\n\n## SIMULATION TRANSCRIPT (Investor Role-Play)\n{sim_transcript}"
    if dna_summary:
        evidence_block += f"\n\n## FOUNDER DNA REPORT (Agent 0 Assessment)\n{dna_summary}"

    system_prompt = (
        "You are a senior venture coach who scores founder capabilities based on real behavioral evidence "
        "from investor simulations and founder self-assessments. You never score based on opinions - "
        "only on specific quotes, claims, or behaviors visible in the evidence.\n\n"
        "For each skill, produce a JSON object in this exact schema:\n"
        '{"skill_id": "...", "evidence_score": 0-100, "evidence_quote": "exact quote or behavior from transcript", '
        '"gap_assessment": "one sentence on what to improve", "confidence": "high|medium|low"}\n\n'
        "evidence_score rubric:\n"
        "  90-100: Clear mastery with multiple concrete examples\n"
        "  70-89:  Competent with at least one strong example\n"
        "  50-69:  Partial evidence - addressed but not convincingly\n"
        "  30-49:  Weak - vague or evasive on this topic\n"
        "  0-29:   No evidence - topic was avoided or founder showed gap\n\n"
        "confidence=low if evidence is thin.\n"
        "Return ONLY a valid JSON array, no markdown."
    )

    user_msg = (
        f"Assess the following founder skills based on their behavioral evidence:\n\n"
        f"## SKILLS TO ASSESS\n{skill_list}"
        f"{evidence_block}\n\n"
        f"Return a JSON array of assessment objects for all {len(skills_to_assess)} skills."
    )

    try:
        import json as _json
        raw = await llm_service.generate_chat_response(
            messages=[{"role": "user", "content": user_msg}],
            system_prompt=system_prompt,
            model="claude-sonnet-4-5",
            temperature=0.2,
            timeout=60.0,
            max_tokens=2000,
        )
        assessments = _json.loads(raw.strip())
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"LLM assessment failed: {str(e)}"
        )

    skill_map = {s["id"]: s for s in skills_to_assess}
    slug_map = {s.get("slug", ""): s for s in skills_to_assess}

    result = []
    for item in assessments:
        skill_id = item.get("skill_id", "")
        skill_meta = skill_map.get(skill_id) or slug_map.get(skill_id) or {}
        result.append({
            **skill_meta,
            "evidence_score": item.get("evidence_score", 0),
            "evidence_quote": item.get("evidence_quote", ""),
            "gap_assessment": item.get("gap_assessment", ""),
            "confidence": item.get("confidence", "low"),
        })

    return {
        "assessments": result,
        "evidence_sources": {
            "simulation_session_id": str(sim_session.id) if sim_session else None,
            "has_dna_report": bool(a0_report),
        },
        "total": len(result),
    }


@router.get("/{skill_id}")
async def get_skill(
    skill_id: str,
    stage:        Optional[str] = Query(None),
    startup_type: Optional[str] = Query(None),
    industry:     Optional[str] = Query(None),
    current_user: dict = Depends(optional_user),
):
    """
    Return a single skill with personalised prompts.
    Context variables are injected into prompt placeholders.
    """
    skill = next((s for s in SKILL_LIBRARY if s["id"] == skill_id or s["slug"] == skill_id), None)
    if not skill:
        raise HTTPException(status_code=404, detail="Skill not found")

    ctx = {}
    if current_user:
        ctx = {
            "company_name": current_user.get("company_name") or "your company",
            "stage":        current_user.get("stage") or stage or "[your stage]",
            "sector":       current_user.get("sector") or industry or "[your sector]",
            "startup_type": current_user.get("startup_type") or startup_type or "for_profit",
            "business_model": current_user.get("business_model") or "b2b",
            "geography":    current_user.get("geography") or "Africa",
        }
    if stage:    ctx["stage"] = stage
    if industry: ctx["sector"] = industry

    personalised_skill = dict(skill)
    personalised_skill["steps"] = []
    for step in skill.get("steps", []):
        s = dict(step)
        if s.get("prompt") and ctx:
            p = s["prompt"]
            for k, v in ctx.items():
                p = p.replace(f"{{{{{k}}}}}", v)
            s["prompt"] = p
        personalised_skill["steps"].append(s)

    return {"skill": personalised_skill, "context": ctx}
