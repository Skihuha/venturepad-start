import uuid
import csv
import io
import json
from typing import List, Optional
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import desc
from pydantic import BaseModel

from app.database import get_db
from app.auth import get_current_user
from app.models.crm import CRMInvestorEntry, CRMCustomStage, FounderICP
from app.models.users import FounderProfile
from app.models.listings import InvestorListing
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
        # Graceful fallback match
        print(f"[MATCH FAILED] {e}")
        entry.relevance_score = 65
        entry.match_rationale = "- Sector & Stage show potential overlap.\n- Manual review recommended.\n- Lacks deep VC profile highlights."
        await db.commit()
        return {
            "id": str(entry.id),
            "relevanceScore": entry.relevance_score,
            "matchRationale": entry.match_rationale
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
