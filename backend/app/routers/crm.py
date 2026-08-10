import uuid
import csv
import io
import json
import logging
from typing import List, Optional
from datetime import datetime

logger = logging.getLogger(__name__)

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import desc
from pydantic import BaseModel

from app.database import get_db
from app.auth import get_current_user
from app.models import (
    CRMInvestorEntry, CRMCustomStage, FounderICP, CRMInvestorInteraction,
    CRMOutreachTemplate, InvestorConnection, FounderProfile, AdvisorProfile,
    AdvisorRequest, CohortMember, Cohort, InvestorListing
)
from app.services.llm_service import llm_service
from app.services.email_verifier import verify_email_deliverability

router = APIRouter()

DEFAULT_STAGES = [
    {"id": "lead",          "name": "Lead",          "color": "#94a3b8", "order_index": 0},
    {"id": "outreach",      "name": "Outreach Sent", "color": "#38bdf8", "order_index": 1},
    {"id": "first-call",    "name": "First Call",    "color": "#818cf8", "order_index": 2},
    {"id": "due-diligence", "name": "Due Diligence", "color": "#fbbf24", "order_index": 3},
    {"id": "term-sheet",    "name": "Term Sheet",    "color": "#f472b6", "order_index": 4},
    {"id": "closed",        "name": "Closed / Won",  "color": "#10b981", "order_index": 5},
]


async def _get_founder(user_id: str, db: AsyncSession) -> FounderProfile:
    u_uuid = uuid.UUID(user_id) if isinstance(user_id, str) else user_id
    result = await db.execute(select(FounderProfile).where(FounderProfile.user_id == u_uuid))
    founder = result.scalars().first()
    if not founder:
        founder = FounderProfile(user_id=u_uuid, full_name="Founder")
        db.add(founder)
        await db.commit()
        await db.refresh(founder)
    return founder


def _serialize_investor(inv: CRMInvestorEntry) -> dict:
    return {
        "id": str(inv.id),
        "name": inv.name,
        "organization": inv.organization,
        "stageId": inv.stage_id,
        "lastContact": inv.last_contact,
        "notes": inv.notes,
        "amount": inv.amount,
        "email": inv.email,
        "website": inv.website,
        "primaryContact": inv.primary_contact,
        "scouts": inv.scouts or [],
        "portfolioBenchmarks": inv.portfolio_benchmarks or [],
        "createdAt": str(inv.created_at),
        "investor_listing_id": str(inv.investor_listing_id) if inv.investor_listing_id else None,
        # Caching columns
        "relevanceScore": inv.relevance_score,
        "matchRationale": inv.match_rationale,
        "verificationStatus": inv.verification_status,
    }


# ── Pydantic schemas ──────────────────────────────────────────────────────────

class InvestorCreate(BaseModel):
    name: str
    organization: str = ""
    stageId: str = "lead"
    lastContact: Optional[str] = None
    notes: Optional[str] = None
    amount: Optional[str] = None
    email: Optional[str] = None
    website: Optional[str] = None
    primaryContact: Optional[dict] = None
    scouts: Optional[List[dict]] = None
    portfolioBenchmarks: Optional[List[dict]] = None
    investor_listing_id: Optional[str] = None


class InvestorUpdate(BaseModel):
    name: Optional[str] = None
    organization: Optional[str] = None
    stageId: Optional[str] = None
    lastContact: Optional[str] = None
    notes: Optional[str] = None
    amount: Optional[str] = None
    email: Optional[str] = None
    website: Optional[str] = None
    primaryContact: Optional[dict] = None
    scouts: Optional[List[dict]] = None
    portfolioBenchmarks: Optional[List[dict]] = None
    relevanceScore: Optional[int] = None
    matchRationale: Optional[str] = None
    verificationStatus: Optional[str] = None


class StageCreate(BaseModel):
    name: str
    color: str = "#94a3b8"


class ICPUpdate(BaseModel):
    target_stages: List[str] = []
    target_sectors: List[str] = []
    target_geographies: List[str] = []
    min_check_size: Optional[float] = None
    max_check_size: Optional[float] = None


class OutreachRequest(BaseModel):
    channel: str = "email" # email, linkedin
    tone: str = "direct"   # direct, casual, formal
    focus: str = "traction" # traction, product, team, vision


class TemplateCreate(BaseModel):
    name: str
    channel: str
    subject: Optional[str] = None
    body: str
    variables: Optional[dict] = None


class UpdateGenerateRequest(BaseModel):
    progress_bullets: List[str]
    target_crm_stage: Optional[str] = None
    tone: str = "professional"


class DebriefRequest(BaseModel):
    notes: str
    call_date: str
    duration: int
    suggested_stage_id: Optional[str] = None


class ObjectionRequest(BaseModel):
    objection: str



# ── Investors ─────────────────────────────────────────────────────────────────

@router.get("/investors")
async def list_investors(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    founder = await _get_founder(current_user["id"], db)
    result = await db.execute(
        select(CRMInvestorEntry)
        .where(CRMInvestorEntry.founder_id == founder.id)
        .order_by(CRMInvestorEntry.created_at)
    )
    investors = result.scalars().all()
    return [_serialize_investor(i) for i in investors]


@router.post("/investors")
async def create_investor(
    data: InvestorCreate,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    founder = await _get_founder(current_user["id"], db)
    inv_listing_id = None
    if data.investor_listing_id:
        try:
            inv_listing_id = uuid.UUID(data.investor_listing_id)
        except ValueError:
            pass

    entry = CRMInvestorEntry(
        founder_id=founder.id,
        investor_listing_id=inv_listing_id,
        name=data.name,
        organization=data.organization,
        stage_id=data.stageId,
        last_contact=data.lastContact,
        notes=data.notes,
        amount=data.amount,
        email=data.email,
        website=data.website,
        primary_contact=data.primaryContact,
        scouts=data.scouts or [],
        portfolio_benchmarks=data.portfolioBenchmarks or [],
    )
    db.add(entry)
    await db.commit()
    await db.refresh(entry)
    return _serialize_investor(entry)


@router.patch("/investors/{investor_id}")
async def update_investor(
    investor_id: str,
    data: InvestorUpdate,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    founder = await _get_founder(current_user["id"], db)
    inv_uuid = uuid.UUID(investor_id)
    result = await db.execute(
        select(CRMInvestorEntry).where(
            CRMInvestorEntry.id == inv_uuid,
            CRMInvestorEntry.founder_id == founder.id,
        )
    )
    entry = result.scalars().first()
    if not entry:
        raise HTTPException(status_code=404, detail="Investor not found")

    update_data = data.model_dump(exclude_none=True)
    field_map = {
        "stageId": "stage_id",
        "lastContact": "last_contact",
        "primaryContact": "primary_contact",
        "portfolioBenchmarks": "portfolio_benchmarks",
        "relevanceScore": "relevance_score",
        "matchRationale": "match_rationale",
        "verificationStatus": "verification_status",
    }
    for k, v in update_data.items():
        db_field = field_map.get(k, k)
        setattr(entry, db_field, v)

    await db.commit()
    await db.refresh(entry)
    return _serialize_investor(entry)


@router.delete("/investors/{investor_id}")
async def delete_investor(
    investor_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    founder = await _get_founder(current_user["id"], db)
    inv_uuid = uuid.UUID(investor_id)
    result = await db.execute(
        select(CRMInvestorEntry).where(
            CRMInvestorEntry.id == inv_uuid,
            CRMInvestorEntry.founder_id == founder.id,
        )
    )
    entry = result.scalars().first()
    if not entry:
        raise HTTPException(status_code=404, detail="Investor not found")
    await db.delete(entry)
    await db.commit()
    return {"message": "Deleted"}


# ── Stages ────────────────────────────────────────────────────────────────────

@router.get("/stages")
async def get_stages(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    founder = await _get_founder(current_user["id"], db)
    result = await db.execute(
        select(CRMCustomStage)
        .where(CRMCustomStage.founder_id == founder.id)
        .order_by(CRMCustomStage.order_index)
    )
    custom = result.scalars().all()
    custom_ids = {s.stage_id for s in custom}
    stages = [s for s in DEFAULT_STAGES if s["id"] not in custom_ids]
    for s in custom:
        stages.append({"id": s.stage_id, "name": s.name, "color": s.color, "order_index": s.order_index})
    stages.sort(key=lambda x: x["order_index"])
    return stages


@router.post("/stages")
async def add_stage(
    data: StageCreate,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    founder = await _get_founder(current_user["id"], db)
    stage_id = data.name.lower().replace(" ", "-")
    stage = CRMCustomStage(
        founder_id=founder.id,
        stage_id=stage_id,
        name=data.name,
        color=data.color,
        order_index=100,
    )
    db.add(stage)
    await db.commit()
    return {"id": stage_id, "name": data.name, "color": data.color, "order_index": 100}


@router.delete("/stages/{stage_id}")
async def remove_stage(
    stage_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    founder = await _get_founder(current_user["id"], db)
    result = await db.execute(
        select(CRMCustomStage).where(
            CRMCustomStage.stage_id == stage_id,
            CRMCustomStage.founder_id == founder.id,
        )
    )
    stage = result.scalars().first()
    if stage:
        await db.delete(stage)
        await db.commit()
    return {"message": "Removed"}


# ── SECTION: Ranks 1-5 Copilot Implementations ───────────────────────────────

# ── Rank 3: ICP Profile Endpoints ──
@router.get("/icp")
async def get_icp_profile(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    founder = await _get_founder(current_user["id"], db)
    result = await db.execute(select(FounderICP).where(FounderICP.founder_id == founder.id))
    icp = result.scalars().first()
    if not icp:
        # Default lazy profile
        icp = FounderICP(
            founder_id=founder.id,
            target_stages=["Seed"],
            target_sectors=[founder.sector] if founder.sector else ["Fintech"],
            target_geographies=["Global"],
            min_check_size=50000.0,
            max_check_size=500000.0
        )
        db.add(icp)
        await db.commit()
        await db.refresh(icp)
        
    return {
        "targetStages": icp.target_stages or [],
        "targetSectors": icp.target_sectors or [],
        "targetGeographies": icp.target_geographies or [],
        "minCheckSize": icp.min_check_size,
        "maxCheckSize": icp.max_check_size
    }


@router.post("/icp")
async def update_icp_profile(
    data: ICPUpdate,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    founder = await _get_founder(current_user["id"], db)
    result = await db.execute(select(FounderICP).where(FounderICP.founder_id == founder.id))
    icp = result.scalars().first()
    if not icp:
        icp = FounderICP(founder_id=founder.id)
        db.add(icp)

    icp.target_stages = data.target_stages
    icp.target_sectors = data.target_sectors
    icp.target_geographies = data.target_geographies
    icp.min_check_size = data.min_check_size
    icp.max_check_size = data.max_check_size

    await db.commit()
    await db.refresh(icp)
    return {
        "targetStages": icp.target_stages,
        "targetSectors": icp.target_sectors,
        "targetGeographies": icp.target_geographies,
        "minCheckSize": icp.min_check_size,
        "maxCheckSize": icp.max_check_size
    }


# ── Rank 1: Vault-Grounded Thesis Matcher ──
@router.post("/investors/{investor_id}/match")
async def match_investor_thesis(
    investor_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    founder = await _get_founder(current_user["id"], db)
    inv_uuid = uuid.UUID(investor_id)
    
    # 1. Load CRM investor entry
    result = await db.execute(
        select(CRMInvestorEntry).where(
            CRMInvestorEntry.id == inv_uuid,
            CRMInvestorEntry.founder_id == founder.id
        )
    )
    entry = result.scalars().first()
    if not entry:
        raise HTTPException(status_code=404, detail="CRM Investor not found")
        
    # 2. Get global listing details if available, else use custom entry info
    listing_info = ""
    portfolio_details = ""
    if entry.investor_listing_id:
        list_res = await db.execute(select(InvestorListing).where(InvestorListing.id == entry.investor_listing_id))
        listing = list_res.scalars().first()
        if listing:
            listing_info = f"VC Firm Name: {listing.organization}\nDescription: {listing.description}\nSectors Focused: {listing.sector_focus_json}\nStages: {listing.stage_focus}\nGeographies: {listing.geography_focus}"
            if listing.portfolio_companies:
                portfolio_details = f"Backed Companies: {json.dumps(listing.portfolio_companies)}"
                
    if not listing_info:
        # Fallback to manual entry fields
        listing_info = f"Firm Name: {entry.organization or entry.name}\nWebsite: {entry.website or 'N/A'}\nNotes: {entry.notes or 'None'}"
        if entry.portfolio_benchmarks:
            portfolio_details = f"Sample Portcos: {json.dumps(entry.portfolio_benchmarks)}"

    # 3. Compile Vault Context (No double uploads! Pulls from profiles & grounded dna)
    vault_context = f"""
    Startup Name: {founder.startup_name or 'My Startup'}
    Sector: {founder.sector or 'Tech'}
    Active Stage: {founder.stage or 'Seed'}
    Country: {founder.country or 'Sub-Saharan Africa'}
    Raise Target: {founder.funding_target or '$250k - $500k'}
    Traction Summary: {founder.traction_summary or 'In market, initial revenue'}
    
    Founder DNA Context (Highlights from Pitch Deck & Assessments):
    {json.dumps(founder.founder_dna)}
    """

    # 4. Trigger Claude match analysis
    system_prompt = (
        "You are an elite venture capital analyst at a top-tier fund. Your job is to analyze "
        "relevance and calculate a matching score (0-100) between a startup's Vault data "
        "and a venture fund's investment thesis/portfolio."
    )
    
    prompt = f"""
    Analyze the fit between this founder's Vault and the target investor:
    
    --- FOUNDER VAULT CONTEXT ---
    {vault_context}
    
    --- TARGET INVESTOR MANDATE ---
    {listing_info}
    {portfolio_details}
    
    Provide your output in a clean JSON format containing exactly:
    1. "relevance_score": An integer between 0 and 100 representing sector/stage/thesis fit.
    2. "match_rationale": A concise, highly strategic markdown bulleted string (max 4 bullets) explaining:
       - Stage & Sector alignment
       - Geographic thesis fit
       - Comparable backed portfolio companies they have invested in
       - Potential landmines or questions they will raise
       
    Strictly output ONLY valid JSON without conversational wrapper text.
    """
    
    try:
        messages = [{"role": "user", "content": prompt}]
        # High reasoning Flash fallback chain
        raw = await llm_service.generate_with_fallback(messages, system_prompt=system_prompt)
        
        # Clean markdown formatting if returned
        clean_json = raw.strip()
        if "```json" in clean_json:
            clean_json = clean_json.split("```json")[1].split("```")[0].strip()
        elif "```" in clean_json:
            clean_json = clean_json.split("```")[1].split("```")[0].strip()
            
        parsed = json.loads(clean_json)
        score = int(parsed.get("relevance_score", 50))
        rationale = parsed.get("match_rationale", "No matching data found.")
        
        # 5. Persist to entry
        entry.relevance_score = score
        entry.match_rationale = rationale
        await db.commit()
        await db.refresh(entry)
        
        return {
            "id": str(entry.id),
            "relevanceScore": entry.relevance_score,
            "matchRationale": entry.match_rationale
        }
    except Exception as e:
        # AI match analysis failed — leave relevance_score/match_rationale untouched
        # (null on a fresh entry) rather than persisting a fabricated score that looks
        # identical to a real analysis. The frontend must be able to tell "not yet
        # analyzed" apart from "analyzed, here's the fit."
        logger.warning("CRM match analysis failed for entry %s: %s", entry.id, e)
        return {
            "id": str(entry.id),
            "relevanceScore": entry.relevance_score,
            "matchRationale": entry.match_rationale,
            "error": "Match analysis failed — try again in a moment.",
        }


# ── Rank 2: Bespoke Outreach Copywriter & Forwardable Blurb Generator ──
@router.post("/investors/{investor_id}/outreach")
async def generate_investor_outreach(
    investor_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    founder = await _get_founder(current_user["id"], db)
    inv_uuid = uuid.UUID(investor_id)
    
    result = await db.execute(
        select(CRMInvestorEntry).where(
            CRMInvestorEntry.id == inv_uuid,
            CRMInvestorEntry.founder_id == founder.id
        )
    )
    entry = result.scalars().first()
    if not entry:
        raise HTTPException(status_code=404, detail="CRM Investor not found")

    # Vault data
    vault_context = f"""
    Startup: {founder.startup_name or 'Our Company'}
    Sector: {founder.sector or 'Tech'}
    Raising: {founder.funding_target or 'Pre-seed'}
    Traction: {founder.traction_summary or 'Active growth'}
    Founder DNA & Deck Highlights: {json.dumps(founder.founder_dna)}
    """

    system_prompt = (
        "You are an expert fundraising coach who helps founders write highly personalized, "
        "extremely high-conversion venture outreach materials. You avoid cliches, excessive "
        "politeness, or generic spam copy."
    )

    prompt = f"""
    Draft a highly personalized fundraising sequence for {entry.name} at {entry.organization or 'their fund'}.
    
    Here is our Startup Vault context:
    {vault_context}
    
    Target Investor Profile:
    Firm: {entry.organization or 'Target Fund'}
    Sector Focus: {entry.notes or 'General Tech'}
    Website: {entry.website or 'N/A'}
    Portfolio Comparables: {json.dumps(entry.portfolio_benchmarks)}
    
    Provide the output in a clean JSON format containing:
    1. "linkedin_note": A copy-ready, high-conviction LinkedIn connection request note (<300 characters, no placeholders, extremely direct).
    2. "forwardable_blurb": A forwardable intro email format (max 150 words). This is what a warm connector will forward to the VC. It must cleanly state:
       - The big problem/solution
       - Crucial traction numbers
       - Why this specific VC firm aligns with the thesis
       - A low-friction call-to-action (e.g., "1-pager link" or "brief chat next week").
    3. "follow_up_email": A short 3-line follow-up email for Day 7 with a restated ask.
    
    Strictly output ONLY valid JSON without conversational wrapper text.
    """

    try:
        messages = [{"role": "user", "content": prompt}]
        raw = await llm_service.generate_with_fallback(messages, system_prompt=system_prompt)
        
        clean_json = raw.strip()
        if "```json" in clean_json:
            clean_json = clean_json.split("```json")[1].split("```")[0].strip()
        elif "```" in clean_json:
            clean_json = clean_json.split("```")[1].split("```")[0].strip()
            
        parsed = json.loads(clean_json)
        return parsed
    except Exception as e:
        print(f"[OUTREACH COPYWRITER FAILED] {e}")
        # Standard fallback high-value copy
        return {
            "linkedin_note": f"Hi {entry.name}, saw your focus on {founder.sector or 'early'} deals. We are building {founder.startup_name or 'our startup'}, hitting key growth. Would love to connect.",
            "forwardable_blurb": f"Hi there,\n\nI'm building {founder.startup_name or 'our startup'} ({founder.website or 'our site'}). We're raising our {founder.funding_target or 'round'} to scale our validation in {founder.sector or 'tech'}.\n\nHighlights:\n- Traction: {founder.traction_summary or 'Rapid customer growth'}\n- Thesis fit: I saw your fund backed portfolio comparables.\n\nWould you be open to reviewing our 1-pager?\n\nBest,\n{founder.full_name}",
            "follow_up_email": f"Hi {entry.name},\n\nJust wanted to bump this to the top of your inbox. We've recently hit another milestone and would love to share details if you have 5 minutes next week.\n\nBest,\n{founder.full_name}"
        }


# ── Rank 4: Deliverability Verification Gate ──
@router.post("/investors/{investor_id}/verify")
async def verify_investor_contact(
    investor_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    founder = await _get_founder(current_user["id"], db)
    inv_uuid = uuid.UUID(investor_id)
    
    result = await db.execute(
        select(CRMInvestorEntry).where(
            CRMInvestorEntry.id == inv_uuid,
            CRMInvestorEntry.founder_id == founder.id
        )
    )
    entry = result.scalars().first()
    if not entry:
        raise HTTPException(status_code=404, detail="CRM Investor not found")
        
    if not entry.email or "@" not in entry.email:
        entry.verification_status = "bounced"
        await db.commit()
        return {"id": str(entry.id), "verificationStatus": "bounced"}
        
    # Trigger verifier logic
    status = verify_email_deliverability(entry.email)
    entry.verification_status = status
    await db.commit()
    await db.refresh(entry)
    
    return {
        "id": str(entry.id),
        "verificationStatus": entry.verification_status
    }


# ── Rank 5: CRM RFC-Compliant CSV Exporter ──
@router.get("/export")
async def export_crm_pipeline(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    founder = await _get_founder(current_user["id"], db)
    result = await db.execute(
        select(CRMInvestorEntry)
        .where(CRMInvestorEntry.founder_id == founder.id)
        .order_by(CRMInvestorEntry.created_at)
    )
    investors = result.scalars().all()
    
    # Create CSV streaming buffer
    output = io.StringIO()
    writer = csv.writer(output)
    
    # Headers
    writer.writerow([
        "Investor Name", "Organization/Fund", "Stage", "Last Contact",
        "Target Amount", "Email", "Website", "Notes", "Relevance Score", "Verification Status"
    ])
    
    # Load stages map
    stages_res = await db.execute(
        select(CRMCustomStage).where(CRMCustomStage.founder_id == founder.id)
    )
    custom_stages = stages_res.scalars().all()
    stages_map = {s["id"]: s["name"] for s in DEFAULT_STAGES}
    for s in custom_stages:
        stages_map[s.stage_id] = s.name

    for inv in investors:
        writer.writerow([
            inv.name,
            inv.organization,
            stages_map.get(inv.stage_id, inv.stage_id),
            inv.last_contact or "N/A",
            inv.amount or "N/A",
            inv.email or "N/A",
            inv.website or "N/A",
            inv.notes or "",
            f"{inv.relevance_score}%" if inv.relevance_score else "N/A",
            inv.verification_status
        ])
        
    output.seek(0)
    
    response = StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv"
    )
    
    filename = f"VenturePrep_Fundraising_CRM_{datetime.now().strftime('%Y%m%d')}.csv"
    response.headers["Content-Disposition"] = f"attachment; filename={filename}"
    return response


# ── SECTION 3 ENDPOINTS ───────────────────────────────────────────────────────

@router.get("/connections/{investor_listing_id}")
async def get_investor_connections(
    investor_listing_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    try:
        inv_uuid = uuid.UUID(investor_listing_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid investor listing ID")

    # This is the heaviest CRM endpoint (investor + founder + connections +
    # advisor scan + cohort peers — 6+ round trips), and connection paths don't
    # need to be real-time, so the full response is cached briefly. Each round
    # trip costs ~1.7-1.8s in this environment (see app/database.py).
    from app.services.cache_service import cache
    resp_cache_key = f"crm_connections:{current_user['id']}:{investor_listing_id}"
    cached_response = await cache.get(resp_cache_key)
    if cached_response is not None:
        return cached_response

    investor = (await db.execute(select(InvestorListing).where(InvestorListing.id == inv_uuid))).scalars().first()
    if not investor:
        raise HTTPException(status_code=404, detail="Investor listing not found")

    founder = await _get_founder(current_user["id"], db)
    paths = []

    # 1. Explicit manually recorded connections
    explicit_conn = (await db.execute(
        select(InvestorConnection)
        .where(InvestorConnection.investor_listing_id == inv_uuid, InvestorConnection.founder_id == founder.id)
    )).scalars().all()
    for ec in explicit_conn:
        paths.append({
            "type": "explicit",
            "strength": ec.connection_strength,
            "path": [
                {"role": "founder", "name": founder.full_name, "company": founder.startup_name},
                {"role": "connection", "name": "Direct Link", "context": ec.context},
                {"role": "investor", "name": investor.contact_name or "Investor", "organization": investor.organization}
            ]
        })

    # 2. Match via Advisors (who is connected to founder and has a matching background)
    requests_res = await db.execute(
        select(AdvisorRequest).where(
            AdvisorRequest.founder_id == founder.id,
            AdvisorRequest.status.in_(["accepted", "in_progress", "delivered", "completed"])
        )
    )
    requests = requests_res.scalars().all()
    founder_advisor_ids = {r.advisor_id for r in requests}

    # Full advisor table scan — advisor profiles change rarely, so this is cached
    # for 5 minutes rather than re-fetched on every connections lookup. Each round
    # trip here costs ~1.7-1.8s in this environment (see app/database.py).
    from types import SimpleNamespace as _SNS
    cached_advisors = await cache.get("crm_all_advisors")
    if cached_advisors is not None:
        advisors = [_SNS(id=uuid.UUID(a["id"]), full_name=a["full_name"], notable_alumni=a["notable_alumni"]) for a in cached_advisors]
    else:
        advisor_rows = (await db.execute(select(AdvisorProfile))).scalars().all()
        advisors = list(advisor_rows)
        await cache.set(
            "crm_all_advisors",
            [
                {"id": str(a.id), "full_name": a.full_name, "notable_alumni": a.notable_alumni}
                for a in advisor_rows
            ],
            ttl=300,
        )
    org_target = (investor.organization or "").strip().lower()
    portcos = [p.get("name", "").strip().lower() for p in (investor.portfolio_companies or []) if p.get("name")]

    for adv in advisors:
        has_connection = False
        context = ""
        alumni_list = [a.strip().lower() for a in (adv.notable_alumni or [])]

        if org_target and org_target in alumni_list:
            has_connection = True
            context = f"Alumnus/Associate of {investor.organization}"
        else:
            for pc in portcos:
                if pc in alumni_list:
                    has_connection = True
                    context = f"Worked at/advised backed company: {pc.title()}"
                    break

        if has_connection:
            is_direct = adv.id in founder_advisor_ids
            paths.append({
                "type": "advisor_direct" if is_direct else "advisor_marketplace",
                "strength": "strong" if is_direct else "medium",
                "advisor_id": str(adv.id),
                "path": [
                    {"role": "founder", "name": founder.full_name, "company": founder.startup_name},
                    {"role": "advisor", "name": adv.full_name, "context": context, "is_direct": is_direct, "advisor_id": str(adv.id)},
                    {"role": "investor", "name": investor.contact_name or "Investor", "organization": investor.organization}
                ]
            })

    # 3. Peer Founder Path (same Cohort -> Investor portfolio)
    founder_members = (await db.execute(
        select(CohortMember).where(CohortMember.user_id == uuid.UUID(current_user["id"]))
    )).scalars().all()
    cohort_ids = {m.cohort_id for m in founder_members}

    if cohort_ids:
        # Peer cohort members + their founder profiles in one JOIN instead of two
        # sequential queries.
        peers = (await db.execute(
            select(FounderProfile)
            .join(CohortMember, CohortMember.user_id == FounderProfile.user_id)
            .where(
                CohortMember.cohort_id.in_(cohort_ids),
                CohortMember.user_id != uuid.UUID(current_user["id"]),
                CohortMember.role == "founder",
            )
        )).scalars().all()

        if peers:

            for peer in peers:
                peer_startup = (peer.startup_name or "").strip().lower()
                if peer_startup and peer_startup in portcos:
                    paths.append({
                        "type": "peer_founder",
                        "strength": "strong",
                        "path": [
                            {"role": "founder", "name": founder.full_name, "company": founder.startup_name},
                            {"role": "peer", "name": peer.full_name, "company": peer.startup_name, "context": "Cohort Peer backed by target VC"},
                            {"role": "investor", "name": investor.contact_name or "Investor", "organization": investor.organization}
                        ]
                    })

    # Deduplicate
    seen_paths = set()
    deduped_paths = []
    for p in paths:
        node_names = "-".join([n.get("name", "") for n in p["path"]])
        if node_names not in seen_paths:
            seen_paths.add(node_names)
            deduped_paths.append(p)

    strength_weight = {"strong": 3, "medium": 2, "weak": 1}
    deduped_paths.sort(key=lambda x: strength_weight.get(x["strength"], 0), reverse=True)

    response = {"paths": deduped_paths[:10]}
    await cache.set(resp_cache_key, response, ttl=120)
    return response


@router.post("/investors/{investor_id}/generate-outreach")
async def generate_customized_outreach(
    investor_id: str,
    data: OutreachRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    founder = await _get_founder(current_user["id"], db)
    try:
        inv_uuid = uuid.UUID(investor_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid investor ID")

    result = await db.execute(
        select(CRMInvestorEntry).where(
            CRMInvestorEntry.id == inv_uuid,
            CRMInvestorEntry.founder_id == founder.id
        )
    )
    entry = result.scalars().first()
    if not entry:
        raise HTTPException(status_code=404, detail="CRM Investor not found")

    vault_context = f"""
    Startup Name: {founder.startup_name or 'Our Startup'}
    Sector: {founder.sector or 'Tech'}
    Active Stage: {founder.stage or 'Pre-seed'}
    Traction Summary: {founder.traction_summary or 'In market, initial revenue'}
    Founder DNA & Deck Highlights: {json.dumps(founder.founder_dna)}
    """

    system_prompt = (
        "You are an expert fundraising coach who helps founders write highly personalized, "
        "extremely high-conversion venture outreach materials. You avoid cliches, excessive "
        "politeness, or generic spam copy."
    )

    prompt = f"""
    Draft a highly personalized fundraising outreach message for {entry.name} at {entry.organization or 'their fund'}.

    --- OUTREACH PREFERENCES ---
    Channel: {data.channel}
    Tone: {data.tone}
    Focus: {data.focus}

    --- STARTUP CONTEXT ---
    {vault_context}

    --- TARGET INVESTOR PROFILE ---
    Firm: {entry.organization or 'Target Fund'}
    Sector Focus: {entry.notes or 'General Tech'}
    Website: {entry.website or 'N/A'}
    Portfolio Comparables: {json.dumps(entry.portfolio_benchmarks)}

    Provide your output in a clean JSON format containing:
    1. "subject": A high-impact subject line (required if channel is 'email', null if 'linkedin').
    2. "body": The outreach message body.
       - If channel is 'linkedin', it must be <300 characters, no placeholders, extremely direct.
       - If channel is 'email', it should be a forwardable or direct intro format (max 150 words) highlighting the specific focus requested ({data.focus}) and align with tone ({data.tone}).
    3. "follow_up": A short 2-3 line follow-up message with a clear CTA.

    Strictly output ONLY valid JSON without conversational wrapper text.
    """

    try:
        messages = [{"role": "user", "content": prompt}]
        raw = await llm_service.generate_with_fallback(messages, system_prompt=system_prompt)

        clean_json = raw.strip()
        if "```json" in clean_json:
            clean_json = clean_json.split("```json")[1].split("```")[0].strip()
        elif "```" in clean_json:
            clean_json = clean_json.split("```")[1].split("```")[0].strip()

        parsed = json.loads(clean_json)
        return parsed
    except Exception as e:
        print(f"[CUSTOM OUTREACH FAILED] {e}")
        if data.channel == "linkedin":
            return {
                "subject": None,
                "body": f"Hi {entry.name}, saw your focus on {founder.sector or 'early'} deals. We're building {founder.startup_name or 'our startup'}, focusing on {data.focus}. Tone: {data.tone}. Let's connect.",
                "follow_up": f"Hi {entry.name}, saw you were busy. Hope to share our data room link when convenient."
            }
        else:
            return {
                "subject": f"Personalized pitch: {founder.startup_name or 'Our Startup'}",
                "body": f"Hi {entry.name},\n\nI'm building {founder.startup_name or 'our startup'}. Saw your interest in {entry.notes or 'this space'}. We focus on {data.focus}.\n\nTraction: {founder.traction_summary or 'Strong growth'}.\n\nWould you be open to a 10 min chat?\n\nBest,\n{founder.full_name}",
                "follow_up": f"Hi {entry.name},\n\nFollowing up to see if you have 5 minutes to review our traction deck this week.\n\nBest,\n{founder.full_name}"
            }


@router.post("/outreach-templates")
async def create_outreach_template(
    data: TemplateCreate,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    founder = await _get_founder(current_user["id"], db)
    template = CRMOutreachTemplate(
        founder_id=founder.id,
        name=data.name,
        channel=data.channel,
        subject=data.subject,
        body=data.body,
        variables=data.variables or {}
    )
    db.add(template)
    await db.commit()
    await db.refresh(template)
    return {
        "id": str(template.id),
        "name": template.name,
        "channel": template.channel,
        "subject": template.subject,
        "body": template.body,
        "variables": template.variables
    }


@router.get("/outreach-templates")
async def list_outreach_templates(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    founder = await _get_founder(current_user["id"], db)
    result = await db.execute(
        select(CRMOutreachTemplate)
        .where(CRMOutreachTemplate.founder_id == founder.id)
        .order_by(CRMOutreachTemplate.created_at.desc())
    )
    templates = result.scalars().all()
    return [
        {
            "id": str(t.id),
            "name": t.name,
            "channel": t.channel,
            "subject": t.subject,
            "body": t.body,
            "variables": t.variables,
            "createdAt": str(t.created_at)
        } for t in templates
    ]


@router.post("/generate-update")
async def generate_investor_update(
    data: UpdateGenerateRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    founder = await _get_founder(current_user["id"], db)
    progress_text = "\n".join([f"- {b}" for b in data.progress_bullets])

    system_prompt = (
        "You are an elite VC-in-residence. You write high-conviction, professional "
        "investor update emails for early-stage startups that project execution speed, "
        "operational maturity, and momentum. Keep formatting clean and skimmable."
    )

    prompt = f"""
    Write a monthly/quarterly investor update email based on the following startup details:

    Startup: {founder.startup_name or 'Our Startup'}
    Sector: {founder.sector or 'Tech'}
    Active Stage: {founder.stage or 'Pre-seed/Seed'}

    --- PROGRESS METRICS / BULLETS ---
    {progress_text}

    --- UPDATE PREFERENCES ---
    Tone: {data.tone}

    The email should follow this exact framework:
    1. **TL;DR / The Big Update**: 1-2 sentence highlight of the biggest win.
    2. **What We Executed (Metrics & Milestones)**: Bulleted list summarizing customer traction, product ship speed, and hiring.
    3. **Runway & Financial Health**: Simple state of play.
    4. **Asks / Help Needed**: A distinct section outlining 1-2 specific requests (introductions to partners, hires, or follow-on investors).
    5. **Next Month's Focus**: Core objectives for the upcoming month.

    Avoid fluffy introductory sentences or overly defensive language. Output only the subject line and email body.
    """

    try:
        messages = [{"role": "user", "content": prompt}]
        raw = await llm_service.generate_with_fallback(messages, system_prompt=system_prompt)

        lines = raw.strip().split("\n")
        subject = f"Investor Update: {founder.startup_name or 'Our Startup'} Progress"
        body = raw

        for line in lines[:5]:
            if line.lower().startswith("subject:"):
                subject = line.split(":", 1)[1].strip()
                body = "\n".join(lines[lines.index(line) + 1:]).strip()
                break

        return {
            "subject": subject,
            "body": body
        }
    except Exception as e:
        print(f"[UPDATE GENERATOR FAILED] {e}")
        return {
            "subject": f"Monthly Update: {founder.startup_name or 'Our Startup'}",
            "body": f"Hi team,\n\nHere's a quick update on our progress:\n\n{progress_text}\n\nThanks,\n{founder.full_name}"
        }


@router.post("/investors/{investor_id}/debrief")
async def log_post_call_debrief(
    investor_id: str,
    data: DebriefRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    founder = await _get_founder(current_user["id"], db)
    try:
        inv_uuid = uuid.UUID(investor_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid investor ID")

    result = await db.execute(
        select(CRMInvestorEntry).where(
            CRMInvestorEntry.id == inv_uuid,
            CRMInvestorEntry.founder_id == founder.id
        )
    )
    entry = result.scalars().first()
    if not entry:
        raise HTTPException(status_code=404, detail="CRM Investor not found")

    system_prompt = (
        "You are a sophisticated venture capitalist assistant. Analyze raw notes or transcripts "
        "of a meeting between a founder and a VC. Extract key insights in a clean JSON schema."
    )

    prompt = f"""
    Review these raw notes from a meeting with {entry.name} at {entry.organization or 'their fund'}:

    --- RAW NOTES / TRANSCRIPT ---
    {data.notes}

    Provide a structured JSON output with:
    1. "summary": A high-impact 2-sentence summary of the meeting.
    2. "sentiment": "positive" | "neutral" | "negative"
    3. "objections": A list of specific concerns/objections raised by the investor (e.g. market size, team, traction).
    4. "action_items": A list of clear next steps for the founder.
    5. "suggested_stage_id": Choose the most appropriate CRM stage slug from this list:
       ["lead", "outreach", "first-call", "due-diligence", "term-sheet", "closed"]
       Based on:
       - If they want a follow-up call/dd: "due-diligence" or "first-call"
       - If they are passing: "closed"
       - If they offered terms: "term-sheet"
    6. "suggested_follow_up_days": Integer representing days from now for follow-up (e.g. 3, 7, 14, 30).

    Strictly output ONLY valid JSON without conversational wrapper text.
    """

    summary_str = "Logged meeting."
    sentiment = "neutral"
    objections = []
    action_items = []
    suggested_stage = entry.stage_id
    follow_up_days = 7

    try:
        messages = [{"role": "user", "content": prompt}]
        raw = await llm_service.generate_with_fallback(messages, system_prompt=system_prompt)

        clean_json = raw.strip()
        if "```json" in clean_json:
            clean_json = clean_json.split("```json")[1].split("```")[0].strip()
        elif "```" in clean_json:
            clean_json = clean_json.split("```")[1].split("```")[0].strip()

        parsed = json.loads(clean_json)
        summary_str = parsed.get("summary", "Logged meeting.")
        sentiment = parsed.get("sentiment", "neutral")
        objections = parsed.get("objections", [])
        action_items = parsed.get("action_items", [])
        suggested_stage = parsed.get("suggested_stage_id", entry.stage_id)
        follow_up_days = int(parsed.get("suggested_follow_up_days", 7))
    except Exception as e:
        print(f"[DEBRIEF LLM FAILED] {e}")

    # Log interaction
    interaction = CRMInvestorInteraction(
        entry_id=entry.id,
        interaction_type="call",
        interaction_date=datetime.strptime(data.call_date, "%Y-%m-%d") if data.call_date else datetime.utcnow(),
        notes=f"Summary: {summary_str}\nSentiment: {sentiment.upper()}\nObjections: {', '.join(objections)}\nAction Items:\n" + "\n".join([f"- {a}" for a in action_items])
    )
    db.add(interaction)

    # Update investor CRM entry
    entry.last_contact = data.call_date or datetime.now().strftime("%Y-%m-%d")
    entry.notes = f"Last Call: {summary_str}\n{entry.notes or ''}"
    if data.suggested_stage_id:
        entry.stage_id = data.suggested_stage_id
    else:
        entry.stage_id = suggested_stage

    await db.commit()
    await db.refresh(entry)

    return {
        "summary": summary_str,
        "sentiment": sentiment,
        "objections": objections,
        "actionItems": action_items,
        "suggestedStageId": entry.stage_id,
        "followUpDays": follow_up_days,
        "investor": _serialize_investor(entry)
    }


@router.get("/investors/{investor_id}/interactions")
async def list_investor_interactions(
    investor_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    founder = await _get_founder(current_user["id"], db)
    try:
        inv_uuid = uuid.UUID(investor_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid investor ID")

    result = await db.execute(
        select(CRMInvestorEntry).where(
            CRMInvestorEntry.id == inv_uuid,
            CRMInvestorEntry.founder_id == founder.id
        )
    )
    entry = result.scalars().first()
    if not entry:
        raise HTTPException(status_code=404, detail="CRM Investor not found")

    int_res = await db.execute(
        select(CRMInvestorInteraction)
        .where(CRMInvestorInteraction.entry_id == entry.id)
        .order_by(CRMInvestorInteraction.interaction_date.desc())
    )
    interactions = int_res.scalars().all()
    return [
        {
            "id": str(i.id),
            "interactionType": i.interaction_type,
            "interactionDate": str(i.interaction_date.date()) if i.interaction_date else None,
            "notes": i.notes,
            "nextFollowUp": str(i.next_follow_up.date()) if i.next_follow_up else None,
            "createdAt": str(i.created_at)
        } for i in interactions
    ]


@router.post("/objection-handler")
async def handle_objection(
    data: ObjectionRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    founder = await _get_founder(current_user["id"], db)

    dna_context = f"""
    Startup Name: {founder.startup_name or 'Our Startup'}
    Sector: {founder.sector or 'Tech'}
    Stage: {founder.stage or 'Pre-seed'}
    Traction: {founder.traction_summary or 'Growing user base'}
    Founder DNA: {json.dumps(founder.founder_dna or {})}
    """

    system_prompt = (
        "You are an elite venture capital fundraising coach. Your goal is to guide founders "
        "to reframe investor pushback/objections with confidence, using clean frameworks. "
        "Never write defensive, apologetic, or overly long responses."
    )

    prompt = f"""
    Help the founder address this objection from an investor:
    "{data.objection}"

    Context of the founder's business:
    {dna_context}

    Provide 3 custom reframe strategies in a clean JSON format:
    1. "data_backed_reframe": Answer using hard metrics, validation numbers, or cohort performance.
    2. "visionary_reframe": Shift focus to the massive market shift, macro tailwinds, or long-term moat.
    3. "low_friction_reframe": De-risk the concern by offering a low-commitment next step.

    Strictly output ONLY valid JSON without conversational wrapper text.
    """

    try:
        messages = [{"role": "user", "content": prompt}]
        raw = await llm_service.generate_with_fallback(messages, system_prompt=system_prompt)

        clean_json = raw.strip()
        if "```json" in clean_json:
            clean_json = clean_json.split("```json")[1].split("```")[0].strip()
        elif "```" in clean_json:
            clean_json = clean_json.split("```")[1].split("```")[0].strip()

        parsed = json.loads(clean_json)
        return parsed
    except Exception as e:
        print(f"[OBJECTION HANDLER FAILED] {e}")
        return {
            "data_backed_reframe": f"We appreciate that concern. To date, we have achieved {founder.traction_summary or 'rapid development'} with minimal capital, demonstrating our execution efficiency.",
            "visionary_reframe": f"While {data.objection[:30]}... is a key factor, we see a massive transition in this sector where early movers will capture disproportionate share.",
            "low_friction_reframe": "We'd love to share our technical roadmap and cohorts to show how we address this specific technical challenge."
        }

