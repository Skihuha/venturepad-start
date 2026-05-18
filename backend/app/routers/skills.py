"""
VenturePrep — Founder Skills Engine Router
/api/v1/skills
"""
from fastapi import APIRouter, Depends, Query
from typing import Optional

from app.auth import optional_user
from app.services.skills_engine import (
    get_all_skills,
    get_recommended_skills,
    get_skills_by_gap,
    get_skills_by_category,
    SKILL_LIBRARY,
)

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
    # Build context from query params first, then user profile if authenticated
    context: dict = {}

    if current_user:
        context = {
            "stage":          current_user.get("stage", "pre_seed"),
            "startup_type":   current_user.get("startup_type", current_user.get("founder_type", "for_profit")),
            "business_model": current_user.get("business_model", "b2b"),
            "industry":       current_user.get("sector", "general"),
            "gaps":           current_user.get("gaps", []),
        }

    # Query params override profile
    if stage:        context["stage"] = stage
    if startup_type: context["startup_type"] = startup_type
    if business_model: context["business_model"] = business_model
    if industry:     context["industry"] = industry
    if gaps:         context["gaps"] = gaps.split(",")

    # Default context if nothing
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
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Skill not found")

    # Build personalisation context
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

    # Inject context into prompts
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
