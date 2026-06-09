"""
fundraising.py — Router for fundraising-round management and playbook progress tracking.

Endpoints:
  GET  /fundraising/round           — Get founder's current round (or 404)
  PUT  /fundraising/round           — Upsert the current round definition
  GET  /fundraising/playbook        — Get all playbook step progress for founder
  POST /fundraising/playbook/{step_id}/complete  — Mark a step complete
  POST /fundraising/outreach-log    — Log an outreach send event
  PUT  /fundraising/outreach-log/{id} — Update outreach outcome (opened, replied)
"""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from typing import Optional, List
from datetime import datetime
import uuid

from app.database import get_db
from app.models.fundraising import FundraisingRound, PlaybookProgress, OutreachPerformance
from app.models.users import FounderProfile
from app.routers.auth import get_current_user
from pydantic import BaseModel, Field

router = APIRouter(prefix="/fundraising", tags=["fundraising"])


# ─── Pydantic Schemas ────────────────────────────────────────────────────────

class UseOfFundsItem(BaseModel):
    category: str
    percent: float


class FundraisingRoundSchema(BaseModel):
    round_name: str = "Seed"
    target_amount_usd: Optional[float] = None
    min_check_size_usd: Optional[float] = None
    max_check_size_usd: Optional[float] = None
    pre_money_valuation_usd: Optional[float] = None
    instrument: Optional[str] = None
    discount_rate: Optional[float] = None
    valuation_cap_usd: Optional[float] = None
    target_close_date: Optional[str] = None
    round_status: str = "planning"
    use_of_funds: List[UseOfFundsItem] = Field(default_factory=list)
    arr_usd: Optional[float] = None
    mrr_usd: Optional[float] = None
    active_customers: Optional[int] = None
    monthly_burn_usd: Optional[float] = None
    runway_months: Optional[int] = None
    soft_circled_usd: float = 0.0
    hard_committed_usd: float = 0.0
    notes: Optional[str] = None

    class Config:
        from_attributes = True


class PlaybookStepSchema(BaseModel):
    step_id: str
    phase: int
    completed: bool
    completed_at: Optional[datetime] = None
    reference_type: Optional[str] = None
    reference_id: Optional[str] = None
    notes: Optional[str] = None

    class Config:
        from_attributes = True


class OutreachLogSchema(BaseModel):
    investor_entry_id: Optional[str] = None
    template_id: Optional[str] = None
    channel: str
    subject_line: Optional[str] = None
    body_preview: Optional[str] = None
    sent_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class OutreachOutcomeSchema(BaseModel):
    opened_at: Optional[datetime] = None
    replied_at: Optional[datetime] = None
    outcome: Optional[str] = None   # meeting_booked | pass | no_response | follow_up


# ─── Helpers ──────────────────────────────────────────────────────────────────

async def _get_founder(user, db: AsyncSession) -> FounderProfile:
    result = await db.execute(
        select(FounderProfile).where(FounderProfile.user_id == user.id)
    )
    founder = result.scalars().first()
    if not founder:
        raise HTTPException(status_code=404, detail="Founder profile not found")
    return founder


# ─── Fundraising Round ────────────────────────────────────────────────────────

@router.get("/round")
async def get_round(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    founder = await _get_founder(user, db)
    result = await db.execute(
        select(FundraisingRound).where(FundraisingRound.founder_id == founder.id)
    )
    row = result.scalars().first()
    if not row:
        raise HTTPException(status_code=404, detail="No fundraising round defined yet")
    return row


@router.put("/round")
async def upsert_round(
    payload: FundraisingRoundSchema,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    founder = await _get_founder(user, db)

    # Check for existing record
    result = await db.execute(
        select(FundraisingRound).where(FundraisingRound.founder_id == founder.id)
    )
    row = result.scalars().first()

    data = payload.model_dump()
    data["use_of_funds"] = [item.model_dump() for item in payload.use_of_funds]

    if row:
        for k, v in data.items():
            setattr(row, k, v)
        row.updated_at = datetime.utcnow()
    else:
        row = FundraisingRound(founder_id=founder.id, **data)
        db.add(row)

    await db.commit()
    await db.refresh(row)
    return row


# ─── Playbook Progress ────────────────────────────────────────────────────────

@router.get("/playbook")
async def get_playbook(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    founder = await _get_founder(user, db)
    result = await db.execute(
        select(PlaybookProgress).where(PlaybookProgress.founder_id == founder.id)
    )
    return result.scalars().all()


@router.post("/playbook/{step_id}/complete")
async def complete_step(
    step_id: str,
    phase: int = 1,
    reference_type: Optional[str] = None,
    reference_id: Optional[str] = None,
    notes: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    founder = await _get_founder(user, db)

    # Check if step already exists
    result = await db.execute(
        select(PlaybookProgress).where(
            PlaybookProgress.founder_id == founder.id,
            PlaybookProgress.step_id == step_id,
        )
    )
    row = result.scalars().first()

    now = datetime.utcnow()
    ref_id = uuid.UUID(reference_id) if reference_id else None

    if row:
        row.completed = True
        row.completed_at = now
        if reference_type:
            row.reference_type = reference_type
        if ref_id:
            row.reference_id = ref_id
        if notes:
            row.notes = notes
    else:
        row = PlaybookProgress(
            founder_id=founder.id,
            step_id=step_id,
            phase=phase,
            completed=True,
            completed_at=now,
            reference_type=reference_type,
            reference_id=ref_id,
            notes=notes,
        )
        db.add(row)

    await db.commit()
    await db.refresh(row)
    return {"status": "ok", "step_id": step_id, "completed_at": now.isoformat()}


@router.post("/playbook/{step_id}/reset")
async def reset_step(
    step_id: str,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    founder = await _get_founder(user, db)
    result = await db.execute(
        select(PlaybookProgress).where(
            PlaybookProgress.founder_id == founder.id,
            PlaybookProgress.step_id == step_id,
        )
    )
    row = result.scalars().first()
    if row:
        row.completed = False
        row.completed_at = None
        await db.commit()
    return {"status": "ok", "step_id": step_id, "completed": False}


# ─── Outreach Performance Logging ─────────────────────────────────────────────

@router.post("/outreach-log")
async def log_outreach(
    payload: OutreachLogSchema,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    founder = await _get_founder(user, db)
    entry_id = uuid.UUID(payload.investor_entry_id) if payload.investor_entry_id else None
    tmpl_id = uuid.UUID(payload.template_id) if payload.template_id else None

    row = OutreachPerformance(
        founder_id=founder.id,
        investor_entry_id=entry_id,
        template_id=tmpl_id,
        channel=payload.channel,
        subject_line=payload.subject_line,
        body_preview=payload.body_preview[:500] if payload.body_preview else None,
        sent_at=payload.sent_at or datetime.utcnow(),
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return row


@router.put("/outreach-log/{log_id}")
async def update_outreach_outcome(
    log_id: str,
    payload: OutreachOutcomeSchema,
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    founder = await _get_founder(user, db)
    result = await db.execute(
        select(OutreachPerformance).where(
            OutreachPerformance.id == uuid.UUID(log_id),
            OutreachPerformance.founder_id == founder.id,
        )
    )
    row = result.scalars().first()
    if not row:
        raise HTTPException(status_code=404, detail="Outreach log not found")

    if payload.opened_at:
        row.opened_at = payload.opened_at
    if payload.replied_at:
        row.replied_at = payload.replied_at
    if payload.outcome:
        row.outcome = payload.outcome

    await db.commit()
    await db.refresh(row)
    return row


@router.get("/outreach-log")
async def get_outreach_logs(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    founder = await _get_founder(user, db)
    result = await db.execute(
        select(OutreachPerformance)
        .where(OutreachPerformance.founder_id == founder.id)
        .order_by(OutreachPerformance.sent_at.desc())
    )
    return result.scalars().all()
