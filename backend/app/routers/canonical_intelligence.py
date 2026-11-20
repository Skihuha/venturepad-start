"""
Canonical Intelligence & Manual Research Router (Path C)
========================================================

Implements the Manual Research & Review Workflow from the Data Population Plan (§2, §12):
- Path C single-write-path entry for verified submissions
- Field locking / unlocking with reviewer justification (Section 5, 12.2)
- Real-time honest coverage ledger queries (Section 15, 19.3)
- Canonical network summary metrics
"""
from __future__ import annotations

import logging
from datetime import date, datetime
from typing import Any, Dict, List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.canonical_v2 import (
    FieldLock,
    FieldProvenance,
    FundingRound,
    Instrument,
    InvestmentTicket,
    InvestorCoverageLedger,
    InvestorOrg,
    SourceCapture,
)
from app.services.ingestion_gateway import (
    PATH_MANUAL_RESEARCH,
    lock_field,
    refresh_coverage_ledger,
    unlock_field,
    upsert_funding_round,
    upsert_instrument,
    upsert_investment_ticket,
    upsert_investor_org,
)

logger = logging.getLogger(__name__)

router = APIRouter()


# ---------------------------------------------------------------------------
# Request & Response Models
# ---------------------------------------------------------------------------

class ManualInvestorSubmitRequest(BaseModel):
    canonical_name: str = Field(..., description="Investor organization name")
    hq_country: Optional[str] = Field(None, description="ISO-2 country code")
    website: Optional[str] = Field(None, description="Official domain")
    org_type: Optional[str] = Field("vc", description="vc, accelerator, angel_network, dfi, impact")
    operating_markets: List[str] = Field(default_factory=list)
    kenya_active_basis: str = Field(..., description="K1_OBSERVED_DEAL, K2_STATED_MANDATE, K3_OFFICE_OR_TEAM, K4_PROGRAMME")
    source_url: str = Field(..., description="Public verifiable URL")
    evidence_excerpt: str = Field(..., description="Verbatim quote supporting facts")
    researcher: str = Field(..., description="Reviewer / researcher username or id")
    description: Optional[str] = None
    lock_fields: bool = Field(False, description="Whether to lock submitted fields immediately")


class ManualDealSubmitRequest(BaseModel):
    company_name: str
    round_label: str
    stage: Optional[str] = None
    event_date: Optional[date] = None
    amount_usd: Optional[float] = None
    currency_confirmed: bool = True
    disclosure_status: str = "disclosed"
    instrument_type: Optional[str] = "safe"
    source_url: str
    evidence_excerpt: str
    researcher: str


class FieldLockRequest(BaseModel):
    entity_table: str = Field(..., description="investor_orgs, funding_rounds, investment_tickets")
    entity_id: UUID
    field_name: str
    locked_by: str
    reason: str


class FieldUnlockRequest(BaseModel):
    entity_table: str
    entity_id: UUID
    field_name: str


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.post("/research/investor", status_code=status.HTTP_201_CREATED)
async def submit_manual_investor(
    payload: ManualInvestorSubmitRequest,
    db: AsyncSession = Depends(get_db),
):
    """
    Submit a researched investor through the ingestion gateway (Path C).
    Enforces evidence provenance and optional field locking.
    """
    res = await upsert_investor_org(
        db,
        canonical_name=payload.canonical_name,
        hq_country=payload.hq_country,
        website=payload.website,
        org_type=payload.org_type,
        operating_markets=payload.operating_markets,
        source_url=payload.source_url,
        raw_text=payload.evidence_excerpt,
        entry_path=PATH_MANUAL_RESEARCH,
        actor=payload.researcher,
        extra_fields={"description": payload.description} if payload.description else None,
        dry_run=False,
    )

    if payload.lock_fields and res.entity_id:
        for fld in res.written_fields:
            await lock_field(
                db,
                entity_table="investor_orgs",
                entity_id=res.entity_id,
                field_name=fld,
                locked_by=payload.researcher,
                reason=f"Researcher verified with quote: {payload.evidence_excerpt[:100]}",
            )

    await db.commit()
    return {
        "status": "success",
        "investor_id": str(res.entity_id),
        "created": res.created,
        "written_fields": res.written_fields,
        "warnings": res.warnings,
    }


@router.post("/research/deal", status_code=status.HTTP_201_CREATED)
async def submit_manual_deal(
    payload: ManualDealSubmitRequest,
    db: AsyncSession = Depends(get_db),
):
    """
    Submit a verified funding round through the ingestion gateway (Path C).
    """
    round_res = await upsert_funding_round(
        db,
        company_name=payload.company_name,
        round_label=payload.round_label,
        stage=payload.stage,
        announced_date=payload.event_date,
        amount_usd=payload.amount_usd,
        currency_confirmed=payload.currency_confirmed,
        disclosure_status=payload.disclosure_status,
        source_url=payload.source_url,
        raw_text=payload.evidence_excerpt,
        entry_path=PATH_MANUAL_RESEARCH,
        actor=payload.researcher,
        dry_run=False,
    )

    inst_id = None
    if payload.instrument_type and round_res.entity_id:
        inst_res = await upsert_instrument(
            db,
            round_id=round_res.entity_id,
            instrument_type=payload.instrument_type,
            source_url=payload.source_url,
            raw_text=payload.evidence_excerpt,
            entry_path=PATH_MANUAL_RESEARCH,
            actor=payload.researcher,
            dry_run=False,
        )
        inst_id = str(inst_res.entity_id)

    await db.commit()
    return {
        "status": "success",
        "round_id": str(round_res.entity_id),
        "instrument_id": inst_id,
        "created": round_res.created,
        "warnings": round_res.warnings,
    }


@router.post("/locks")
async def lock_canonical_field(
    payload: FieldLockRequest,
    db: AsyncSession = Depends(get_db),
):
    """
    Lock an entity field so automated pipeline jobs can never overwrite it.
    """
    success = await lock_field(
        db,
        entity_table=payload.entity_table,
        entity_id=payload.entity_id,
        field_name=payload.field_name,
        locked_by=payload.locked_by,
        reason=payload.reason,
        dry_run=False,
    )
    await db.commit()
    return {"status": "locked", "success": success}


@router.delete("/locks")
async def unlock_canonical_field(
    payload: FieldUnlockRequest,
    db: AsyncSession = Depends(get_db),
):
    """
    Unlock a previously locked entity field.
    """
    success = await unlock_field(
        db,
        entity_table=payload.entity_table,
        entity_id=payload.entity_id,
        field_name=payload.field_name,
        dry_run=False,
    )
    await db.commit()
    return {"status": "unlocked", "success": success}


@router.get("/investors/{investor_id}/ledger")
async def get_investor_coverage_ledger(
    investor_id: UUID,
    db: AsyncSession = Depends(get_db),
):
    """
    Get honest coverage ledger and summary metrics for an investor organization.
    """
    stmt = (
        select(InvestorCoverageLedger)
        .where(InvestorCoverageLedger.investor_org_id == investor_id)
        .order_by(InvestorCoverageLedger.as_of_date.desc())
    )
    result = await db.execute(stmt)
    ledger = result.scalar_one_or_none()

    if not ledger:
        # Attempt to compute dynamically
        ledger = await refresh_coverage_ledger(db, investor_org_id=investor_id)
        if ledger:
            await db.commit()

    if not ledger:
        raise HTTPException(status_code=404, detail="No coverage ledger found for investor")

    return {
        "investor_id": str(investor_id),
        "as_of_date": ledger.as_of_date.isoformat() if ledger.as_of_date else None,
        "observed_transactions_n": ledger.observed_transactions_n,
        "with_amount_n": ledger.with_amount_n,
        "with_instrument_n": ledger.with_instrument_n,
        "with_role_n": ledger.with_role_n,
        "first_observed_date": ledger.first_observed_date.isoformat() if ledger.first_observed_date else None,
        "last_observed_deployment_date": ledger.last_observed_deployment_date.isoformat() if ledger.last_observed_deployment_date else None,
        "completeness_assessment": ledger.completeness_assessment,
        "assessment_method": ledger.assessment_method,
    }


@router.get("/summary")
async def get_canonical_intelligence_summary(
    db: AsyncSession = Depends(get_db),
):
    """
    Live count of canonical entities and data health metrics across the network.
    """
    inv_count = await db.scalar(select(func.count(InvestorOrg.id)))
    round_count = await db.scalar(select(func.count(FundingRound.id)))
    ticket_count = await db.scalar(select(func.count(InvestmentTicket.id)))
    inst_count = await db.scalar(select(func.count(Instrument.id)))
    capture_count = await db.scalar(select(func.count(SourceCapture.id)))
    provenance_count = await db.scalar(select(func.count(FieldProvenance.id)))
    lock_count = await db.scalar(select(func.count(FieldLock.id)))

    return {
        "investor_orgs": inv_count or 0,
        "funding_rounds": round_count or 0,
        "investment_tickets": ticket_count or 0,
        "instruments": inst_count or 0,
        "source_captures": capture_count or 0,
        "field_provenances": provenance_count or 0,
        "active_locks": lock_count or 0,
        "kenya_preseed_m1_active": True,
        "network_status": "healthy",
    }
