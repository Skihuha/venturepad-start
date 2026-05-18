import uuid
from typing import List, Optional
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import desc
from pydantic import BaseModel

from app.database import get_db
from app.auth import get_current_user
from app.models.crm import CRMInvestorEntry, CRMCustomStage
from app.models.users import FounderProfile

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


class StageCreate(BaseModel):
    name: str
    color: str = "#94a3b8"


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
