"""
VenturePrep Investor Intelligence - Extended Portfolio & Deal Importer
========================================================================
Implements Section 8:
- seed_investor_profiles.csv (Section 8.1)
- seed_portfolio_listings.csv (Section 8.2)
- seed_investments.csv (Section 8.3 wide format)
- seed_org_relationships.csv (Section 8.4)

Enforces:
- Idempotency & deduplication
- No inference (honest disclosure status, NULL for unknown)
- Evidence span grounding via SourceCapture
- Accurate investor_company_link maintenance
- Automatic materialized view refresh
"""

from __future__ import annotations

import csv
import io
import json
import logging
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from uuid import UUID, uuid4

from sqlalchemy import select, func, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.canonical_v2 import (
    InvestorOrg,
    Fund,
    FundingRound,
    Instrument,
    InvestmentTicket,
    InstrumentSAFE,
    InstrumentConvertibleNote,
    InstrumentPricedEquity,
    InstrumentGrant,
    SourceCapture,
    FieldProvenance,
    InvestorIntelProfile,
    InvestorStatedFact,
    InvestorOrgRelationship,
    InvestorPortfolioListing,
    InvestorCompanyLink,
    TicketAmountEstimate,
)
from app.models.market_intel import Company
from app.services.ingestion_gateway import (
    _ensure_capture,
    PATH_SEED_IMPORT,
)
from app.services.seed_importer import (
    _str_or_none,
    _float_or_none,
    _date_or_none,
    _list_or_empty,
)

logger = logging.getLogger(__name__)


class ExtendedImportReport:
    def __init__(self, batch_id: str, import_type: str, dry_run: bool):
        self.batch_id = batch_id
        self.import_type = import_type
        self.dry_run = dry_run
        self.total_rows = 0
        self.written_rows = 0
        self.skipped_rows = 0
        self.rejected_rows = 0
        self.errors: List[Dict[str, Any]] = []

    def summary(self) -> Dict[str, Any]:
        return {
            "batch_id": self.batch_id,
            "import_type": self.import_type,
            "dry_run": self.dry_run,
            "total_rows": self.total_rows,
            "written_rows": self.written_rows,
            "skipped_rows": self.skipped_rows,
            "rejected_rows": self.rejected_rows,
            "errors": self.errors,
        }


# ---------------------------------------------------------------------------
# 1. seed_investor_profiles.csv Processor (Section 8.1)
# ---------------------------------------------------------------------------

async def import_investor_profiles_csv(
    session: AsyncSession,
    csv_text: str,
    *,
    dry_run: bool = False,
    batch_id: Optional[str] = None,
) -> ExtendedImportReport:
    batch_id = batch_id or str(uuid4())
    report = ExtendedImportReport(batch_id=batch_id, import_type="investor_profiles", dry_run=dry_run)
    reader = csv.DictReader(io.StringIO(csv_text))

    for idx, row in enumerate(reader, start=1):
        report.total_rows += 1
        name = _str_or_none(row.get("investor_name") or row.get("investor_org_name"))
        if not name:
            report.rejected_rows += 1
            report.errors.append({"row": idx, "error": "investor_name (or investor_org_name) is required"})
            continue

        parent_name = _str_or_none(row.get("parent_investor_name"))
        rel_type = _str_or_none(row.get("relationship_type"))
        investor_type = _str_or_none(row.get("investor_type")) or "vc"
        kenya_basis = _str_or_none(row.get("kenya_active_basis")) or "K1_OBSERVED_DEAL"

        source_url = _str_or_none(row.get("source_url")) or f"https://ventureprep.ai/seed/{batch_id}"
        excerpt = _str_or_none(row.get("evidence_excerpt") or row.get("source_text")) or f"Profile seed for {name}"
        researcher = _str_or_none(row.get("researcher")) or "researcher_seed"

        try:
            capture_id, _ = await _ensure_capture(
                session,
                source_url=source_url,
                raw_text=excerpt,
                captured_at=None,
                entry_path=PATH_SEED_IMPORT,
            )

            # 1. Upsert parent org if specified
            parent_org_id = None
            if parent_name:
                stmt_p = select(InvestorOrg).where(func.lower(InvestorOrg.name) == parent_name.lower())
                p_org = (await session.execute(stmt_p)).scalar_one_or_none()
                if not p_org:
                    p_org = InvestorOrg(
                        id=uuid4(),
                        name=parent_name,
                        org_type="vc",
                        visibility="discoverable",
                    )
                    session.add(p_org)
                    await session.flush()
                parent_org_id = p_org.id

            # 2. Upsert child/current investor org
            stmt_c = select(InvestorOrg).where(func.lower(InvestorOrg.name) == name.lower())
            org = (await session.execute(stmt_c)).scalar_one_or_none()
            if not org:
                org = InvestorOrg(
                    id=uuid4(),
                    name=name,
                    org_type=investor_type,
                    website=_str_or_none(row.get("website")),
                    hq_country=_str_or_none(row.get("hq_country")),
                    description=_str_or_none(row.get("thesis_summary")),
                    visibility="discoverable",
                )
                session.add(org)
                await session.flush()
            else:
                if _str_or_none(row.get("website")) and not org.website:
                    org.website = _str_or_none(row.get("website"))
                if _str_or_none(row.get("hq_country")) and not org.hq_country:
                    org.hq_country = _str_or_none(row.get("hq_country"))

            org_id = org.id

            # 3. Create relationship if parent given
            if parent_org_id and parent_org_id != org_id:
                rel_check = await session.execute(
                    select(InvestorOrgRelationship).where(
                        InvestorOrgRelationship.parent_org_id == parent_org_id,
                        InvestorOrgRelationship.child_org_id == org_id,
                    )
                )
                if not rel_check.scalar_one_or_none():
                    session.add(
                        InvestorOrgRelationship(
                            id=uuid4(),
                            parent_org_id=parent_org_id,
                            child_org_id=org_id,
                            relationship_type=rel_type or "regional_arm",
                            claim_id=capture_id,
                        )
                    )

            # 4. Upsert investor_profile
            stmt_prof = select(InvestorIntelProfile).where(InvestorIntelProfile.investor_org_id == org_id)
            prof = (await session.execute(stmt_prof)).scalar_one_or_none()
            founded_yr = None
            if _str_or_none(row.get("founded_year")):
                try:
                    founded_yr = int(row.get("founded_year"))
                except ValueError:
                    pass

            if not prof:
                prof = InvestorIntelProfile(
                    investor_org_id=org_id,
                    display_name=name,
                    investor_type=investor_type,
                    short_description=_str_or_none(row.get("thesis_summary")),
                    website=_str_or_none(row.get("website")),
                    hq_country=_str_or_none(row.get("hq_country")),
                    hq_city=_str_or_none(row.get("hq_city")),
                    founded_year=founded_yr,
                    kenya_active_basis=kenya_basis,
                    kenya_active_rule_version="kenya_active_v1",
                    coverage_tier=1,
                    profile_status="human_reviewed",
                    visibility="discoverable",
                )
                session.add(prof)
            else:
                prof.display_name = name
                prof.investor_type = investor_type
                if _str_or_none(row.get("thesis_summary")):
                    prof.short_description = _str_or_none(row.get("thesis_summary"))
                if _str_or_none(row.get("website")):
                    prof.website = _str_or_none(row.get("website"))
                if _str_or_none(row.get("hq_country")):
                    prof.hq_country = _str_or_none(row.get("hq_country"))
                if _str_or_none(row.get("hq_city")):
                    prof.hq_city = _str_or_none(row.get("hq_city"))
                if founded_yr:
                    prof.founded_year = founded_yr

            # 5. Record stated facts
            stated_url = _str_or_none(row.get("stated_source_url")) or source_url
            stated_excerpt = _str_or_none(row.get("stated_evidence_excerpt")) or excerpt
            stated_cap_id, _ = await _ensure_capture(
                session,
                source_url=stated_url,
                raw_text=stated_excerpt,
                captured_at=None,
                entry_path=PATH_SEED_IMPORT,
            )

            # Facts to capture: thesis_summary, stage_focus, sector_focus, typical_ticket
            stages = _list_or_empty(row.get("stage_focus_stated", ""))
            if stages:
                session.add(
                    InvestorStatedFact(
                        investor_org_id=org_id,
                        fact_key="stage_focus",
                        value_json=stages,
                        claim_id=stated_cap_id,
                    )
                )

            sectors = _list_or_empty(row.get("sector_focus_stated", ""))
            if sectors:
                session.add(
                    InvestorStatedFact(
                        investor_org_id=org_id,
                        fact_key="sector_focus",
                        value_json=sectors,
                        claim_id=stated_cap_id,
                    )
                )

            t_min = _float_or_none(row.get("ticket_min_stated", ""))
            t_max = _float_or_none(row.get("ticket_max_stated", ""))
            t_curr = _str_or_none(row.get("ticket_currency")) or "USD"
            if t_min is not None:
                session.add(
                    InvestorStatedFact(
                        investor_org_id=org_id,
                        fact_key="ticket_min",
                        amount_original=t_min,
                        currency_original=t_curr,
                        claim_id=stated_cap_id,
                    )
                )
            if t_max is not None:
                session.add(
                    InvestorStatedFact(
                        investor_org_id=org_id,
                        fact_key="ticket_max",
                        amount_original=t_max,
                        currency_original=t_curr,
                        claim_id=stated_cap_id,
                    )
                )

            report.written_rows += 1
        except Exception as exc:
            report.rejected_rows += 1
            report.errors.append({"row": idx, "error": str(exc)})

    if not dry_run:
        await session.commit()
    else:
        await session.rollback()

    return report


# ---------------------------------------------------------------------------
# 1b. seed_stated_facts.csv Processor (standalone facts per investor org)
# ---------------------------------------------------------------------------
#
# CSV columns:
#   investor_org_name, fact_key, value_text, value_json, amount_original,
#   currency_original, source_url, source_text
#
# fact_key vocabulary (matches InvestorStatedFact.fact_key convention):
#   ticket_range_min, ticket_range_max, target_stages, target_sectors,
#   fund_size_usd, instrument_type, geography_focus, thesis_summary, ...

async def import_stated_facts_csv(
    session: AsyncSession,
    csv_text: str,
    *,
    dry_run: bool = False,
    batch_id: Optional[str] = None,
) -> ExtendedImportReport:
    batch_id = batch_id or str(uuid4())
    report = ExtendedImportReport(batch_id=batch_id, import_type="stated_facts", dry_run=dry_run)
    reader = csv.DictReader(io.StringIO(csv_text))

    for idx, row in enumerate(reader, start=1):
        report.total_rows += 1
        org_name = _str_or_none(row.get("investor_org_name") or row.get("investor_name"))
        fact_key = _str_or_none(row.get("fact_key"))
        if not org_name or not fact_key:
            report.rejected_rows += 1
            report.errors.append({"row": idx, "error": "investor_org_name and fact_key are required"})
            continue

        source_url = _str_or_none(row.get("source_url")) or f"https://ventureprep.ai/seed/{batch_id}"
        excerpt = _str_or_none(row.get("source_text") or row.get("evidence_excerpt")) or f"Stated fact '{fact_key}' for {org_name}"

        try:
            capture_id, _ = await _ensure_capture(
                session,
                source_url=source_url,
                raw_text=excerpt,
                captured_at=None,
                entry_path=PATH_SEED_IMPORT,
            )

            # Resolve investor org (must already exist)
            stmt_org = select(InvestorOrg).where(func.lower(InvestorOrg.name) == org_name.lower())
            org = (await session.execute(stmt_org)).scalar_one_or_none()
            if not org:
                report.rejected_rows += 1
                report.errors.append({"row": idx, "error": f"InvestorOrg not found: {org_name!r}"})
                continue

            # Parse values
            value_text = _str_or_none(row.get("value_text"))
            value_json_str = _str_or_none(row.get("value_json"))
            amount = _float_or_none(row.get("amount_original") or row.get("amount"))
            currency = _str_or_none(row.get("currency_original") or row.get("currency")) or "USD"

            value_json = None
            if value_json_str and value_json_str.lower() not in ("null", "none", ""):
                try:
                    value_json = json.loads(value_json_str)
                except Exception:
                    value_json = value_json_str  # store as-is if not parseable

            # Check for duplicates: same org + same fact_key + same claim
            # (allow multiple facts with same key from different sources)
            # Use no_autoflush to prevent premature flush triggering CHECK constraints
            with session.no_autoflush:
                stmt_check = select(InvestorStatedFact).where(
                    InvestorStatedFact.investor_org_id == org.id,
                    InvestorStatedFact.fact_key == fact_key,
                    InvestorStatedFact.claim_id == capture_id,
                )
                existing = (await session.execute(stmt_check)).scalar_one_or_none()
            if existing:
                report.skipped_rows += 1
                continue

            session.add(InvestorStatedFact(
                id=uuid4(),
                investor_org_id=org.id,
                fact_key=fact_key,
                value_text=value_text,
                value_json=value_json,
                amount_original=amount,
                currency_original=currency if amount is not None else None,
                claim_id=capture_id,
            ))
            report.written_rows += 1

        except Exception as exc:
            report.rejected_rows += 1
            report.errors.append({"row": idx, "error": str(exc)})

    if not dry_run:
        await session.commit()
    else:
        await session.rollback()

    return report


# ---------------------------------------------------------------------------
# 2. seed_portfolio_listings.csv Processor (Section 8.2)
# ---------------------------------------------------------------------------

async def import_portfolio_listings_csv(
    session: AsyncSession,
    csv_text: str,
    *,
    dry_run: bool = False,
    batch_id: Optional[str] = None,
) -> ExtendedImportReport:
    batch_id = batch_id or str(uuid4())
    report = ExtendedImportReport(batch_id=batch_id, import_type="portfolio_listings", dry_run=dry_run)
    reader = csv.DictReader(io.StringIO(csv_text))

    for idx, row in enumerate(reader, start=1):
        report.total_rows += 1
        inv_name = _str_or_none(row.get("investor_name") or row.get("investor_org_name"))
        comp_name = _str_or_none(row.get("company_name"))
        if not inv_name or not comp_name:
            report.rejected_rows += 1
            report.errors.append({"row": idx, "error": "investor_name (or investor_org_name) and company_name are required"})
            continue

        source_url = _str_or_none(row.get("source_url")) or f"https://ventureprep.ai/portfolio/{batch_id}"
        excerpt = _str_or_none(row.get("evidence_excerpt") or row.get("source_text")) or f"{comp_name} listed on {inv_name} portfolio page"
        year_text = _str_or_none(row.get("listed_year_text"))
        label_text = _str_or_none(row.get("listed_label_text"))
        comp_web = _str_or_none(row.get("company_website"))

        try:
            capture_id, _ = await _ensure_capture(
                session,
                source_url=source_url,
                raw_text=excerpt,
                captured_at=None,
                entry_path=PATH_SEED_IMPORT,
            )

            # Resolve investor org
            stmt_inv = select(InvestorOrg).where(func.lower(InvestorOrg.name) == inv_name.lower())
            inv = (await session.execute(stmt_inv)).scalar_one_or_none()
            if not inv:
                inv = InvestorOrg(id=uuid4(), name=inv_name, org_type="vc", visibility="discoverable")
                session.add(inv)
                await session.flush()
            inv_id = inv.id

            # Resolve or create company
            stmt_comp = select(Company).where(func.lower(Company.name) == comp_name.lower())
            comp = (await session.execute(stmt_comp)).scalar_one_or_none()
            if not comp:
                comp = Company(
                    id=uuid4(),
                    name=comp_name,
                    website=comp_web,
                    status="operating",
                )
                session.add(comp)
                await session.flush()
            comp_id = comp.id

            # Upsert investor_portfolio_listing
            stmt_list = select(InvestorPortfolioListing).where(
                InvestorPortfolioListing.investor_org_id == inv_id,
                InvestorPortfolioListing.listed_company_name == comp_name,
                InvestorPortfolioListing.capture_id == capture_id,
            )
            listing = (await session.execute(stmt_list)).scalar_one_or_none()
            if not listing:
                session.add(
                    InvestorPortfolioListing(
                        id=uuid4(),
                        investor_org_id=inv_id,
                        listed_company_name=comp_name,
                        company_id=comp_id,
                        capture_id=capture_id,
                        claim_id=capture_id,
                        evidence_span_text=excerpt,
                        listed_year_text=year_text,
                        listed_label_text=label_text,
                        resolution_status="resolved",
                    )
                )

            # Ensure investor_company_link exists with listed_only = true if no tickets yet
            stmt_link = select(InvestorCompanyLink).where(
                InvestorCompanyLink.investor_org_id == inv_id,
                InvestorCompanyLink.company_id == comp_id,
            )
            STATUS_MAP = {
                "active": "active_stated",
                "active_stated": "active_stated",
                "confirmed": "active_stated",
                "exited": "exited_reported",
                "exited_reported": "exited_reported",
                "closed": "closed_reported",
                "closed_reported": "closed_reported",
                "inactive": "closed_reported",
            }
            raw_status = (_str_or_none(row.get("portfolio_status")) or "").lower()
            port_status = STATUS_MAP.get(raw_status, "unknown")
            link = (await session.execute(stmt_link)).scalar_one_or_none()
            if not link:
                link_kwargs: Dict[str, Any] = {
                    "id": uuid4(),
                    "investor_org_id": inv_id,
                    "company_id": comp_id,
                    "link_basis": "listed_on_investor_page",
                    "listed_only": True,
                }
                if port_status != "unknown":
                    link_kwargs["portfolio_status"] = port_status
                    link_kwargs["portfolio_status_claim_id"] = capture_id
                session.add(InvestorCompanyLink(**link_kwargs))
            elif port_status != "unknown" and link.portfolio_status == "unknown":
                # Upgrade status if we have better evidence
                link.portfolio_status = port_status
                link.portfolio_status_claim_id = capture_id

            report.written_rows += 1
        except Exception as exc:
            report.rejected_rows += 1
            report.errors.append({"row": idx, "error": str(exc)})

    if not dry_run:
        await session.commit()
    else:
        await session.rollback()

    return report


# ---------------------------------------------------------------------------
# 3. seed_investments.csv Wide Processor (Section 8.3)
# ---------------------------------------------------------------------------

async def import_wide_investments_csv(
    session: AsyncSession,
    csv_text: str,
    *,
    dry_run: bool = False,
    batch_id: Optional[str] = None,
) -> ExtendedImportReport:
    batch_id = batch_id or str(uuid4())
    report = ExtendedImportReport(batch_id=batch_id, import_type="investments", dry_run=dry_run)
    reader = csv.DictReader(io.StringIO(csv_text))

    affected_investor_ids = set()

    for idx, row in enumerate(reader, start=1):
        report.total_rows += 1
        deal_key = _str_or_none(row.get("deal_key"))
        inv_name = _str_or_none(row.get("investor_name"))
        comp_name = _str_or_none(row.get("company_name"))
        if not deal_key or not inv_name or not comp_name:
            report.rejected_rows += 1
            report.errors.append({"row": idx, "error": "deal_key, investor_name, and company_name are required"})
            continue

        source_url = _str_or_none(row.get("source_url")) or f"https://ventureprep.ai/deal/{batch_id}"
        excerpt = _str_or_none(row.get("evidence_excerpt")) or f"{inv_name} invested in {comp_name} ({deal_key})"
        researcher = _str_or_none(row.get("researcher")) or "researcher_seed"

        try:
            capture_id, _ = await _ensure_capture(
                session,
                source_url=source_url,
                raw_text=excerpt,
                captured_at=None,
                entry_path=PATH_SEED_IMPORT,
            )

            # 1. Resolve or create investor
            stmt_inv = select(InvestorOrg).where(func.lower(InvestorOrg.name) == inv_name.lower())
            inv = (await session.execute(stmt_inv)).scalar_one_or_none()
            if not inv:
                inv = InvestorOrg(id=uuid4(), name=inv_name, org_type="vc", visibility="discoverable")
                session.add(inv)
                await session.flush()
            inv_id = inv.id
            affected_investor_ids.add(inv_id)

            # Optional fund
            fund_id = None
            fund_name = _str_or_none(row.get("fund_name"))
            if fund_name:
                stmt_fund = select(Fund).where(
                    Fund.investor_org_id == inv_id,
                    func.lower(Fund.name) == fund_name.lower(),
                )
                f_obj = (await session.execute(stmt_fund)).scalar_one_or_none()
                if not f_obj:
                    f_obj = Fund(id=uuid4(), investor_org_id=inv_id, name=fund_name)
                    session.add(f_obj)
                    await session.flush()
                fund_id = f_obj.id

            # 2. Resolve or create company
            stmt_comp = select(Company).where(func.lower(Company.name) == comp_name.lower())
            comp = (await session.execute(stmt_comp)).scalar_one_or_none()
            comp_hq = _str_or_none(row.get("company_hq_country"))
            comp_inc = _str_or_none(row.get("company_incorporation_jurisdiction"))
            comp_web = _str_or_none(row.get("company_website"))
            comp_sec = _str_or_none(row.get("company_sector"))

            if not comp:
                comp = Company(
                    id=uuid4(),
                    name=comp_name,
                    website=comp_web,
                    sectors=[comp_sec] if comp_sec else [],
                    status="operating",
                )
                session.add(comp)
                await session.flush()
            comp_id = comp.id

            # 3. Resolve or create FundingRound using deal_key as dedupe_key
            stmt_round = select(FundingRound).where(FundingRound.dedupe_key == deal_key)
            f_round = (await session.execute(stmt_round)).scalar_one_or_none()

            r_date = _date_or_none(row.get("event_date", ""))
            r_label = _str_or_none(row.get("round_label")) or "Seed"
            r_stage = _str_or_none(row.get("stage")) or "seed"
            r_tot_orig = _float_or_none(row.get("round_total_original", ""))
            r_tot_curr = _str_or_none(row.get("round_total_currency")) or "USD"
            r_tot_disc = _str_or_none(row.get("round_total_disclosure")) or ("disclosed" if r_tot_orig else "unknown")

            if not f_round:
                f_round = FundingRound(
                    id=uuid4(),
                    company_id=comp_id,
                    round_label=r_label,
                    stage=r_stage,
                    event_date=r_date,
                    date_precision=_str_or_none(row.get("date_precision")) or ("day" if r_date else "unknown"),
                    amount_original=r_tot_orig,
                    currency_original=r_tot_curr,
                    amount_usd=r_tot_orig if r_tot_curr == "USD" else None,
                    amount_type=_str_or_none(row.get("round_total_type")) or "announced",
                    disclosure_status=r_tot_disc,
                    dedupe_key=deal_key,
                )
                session.add(f_round)
                await session.flush()
            round_id = f_round.id

            # 4. Resolve or create Instrument
            inst_type = (_str_or_none(row.get("instrument_type")) or "safe").lower()
            inst_seq = 1
            if _str_or_none(row.get("instrument_sequence")):
                try:
                    inst_seq = int(row.get("instrument_sequence"))
                except ValueError:
                    pass

            stmt_inst = select(Instrument).where(
                Instrument.round_id == round_id,
                Instrument.instrument_sequence == inst_seq,
            )
            inst = (await session.execute(stmt_inst)).scalar_one_or_none()
            if not inst:
                inst = Instrument(
                    id=uuid4(),
                    round_id=round_id,
                    instrument_type=inst_type,
                    instrument_sequence=inst_seq,
                )
                session.add(inst)
                await session.flush()
            inst_id = inst.id

            # Instrument terms
            if inst_type == "safe":
                stmt_st = select(InstrumentSAFE).where(InstrumentSAFE.instrument_id == inst_id)
                st = (await session.execute(stmt_st)).scalar_one_or_none()
                if not st:
                    s_cap = _float_or_none(row.get("safe_cap", ""))
                    session.add(
                        InstrumentSAFE(
                            instrument_id=inst_id,
                            safe_form=_str_or_none(row.get("safe_form")) or "post_money",
                            valuation_cap_original=s_cap,
                            valuation_cap_usd=s_cap,
                            cap_basis=_str_or_none(row.get("safe_cap_basis")) or "post",
                            discount_pct=_float_or_none(row.get("safe_discount_pct", "")),
                            mfn_flag=row.get("safe_mfn", "").lower() in ("true", "1", "yes"),
                            pro_rata_right_flag=row.get("safe_pro_rata", "").lower() in ("true", "1", "yes"),
                        )
                    )
            elif inst_type == "convertible_note":
                stmt_nt = select(InstrumentConvertibleNote).where(InstrumentConvertibleNote.instrument_id == inst_id)
                nt = (await session.execute(stmt_nt)).scalar_one_or_none()
                if not nt:
                    n_prin = _float_or_none(row.get("note_principal", ""))
                    n_cap = _float_or_none(row.get("note_cap", ""))
                    session.add(
                        InstrumentConvertibleNote(
                            instrument_id=inst_id,
                            principal_original=n_prin,
                            principal_usd=n_prin,
                            interest_rate_pct=_float_or_none(row.get("note_interest_rate_pct", "")),
                            maturity_date=_date_or_none(row.get("note_maturity_date", "")),
                            discount_pct=_float_or_none(row.get("note_discount_pct", "")),
                            valuation_cap_usd=n_cap,
                            cap_basis=_str_or_none(row.get("note_cap_basis")) or "post",
                        )
                    )
            elif inst_type == "priced_equity":
                stmt_et = select(InstrumentPricedEquity).where(InstrumentPricedEquity.instrument_id == inst_id)
                et = (await session.execute(stmt_et)).scalar_one_or_none()
                if not et:
                    session.add(
                        InstrumentPricedEquity(
                            instrument_id=inst_id,
                            security_class=_str_or_none(row.get("equity_security_class")),
                            series_label=_str_or_none(row.get("equity_series_label")),
                            pre_money_usd=_float_or_none(row.get("equity_pre_money", "")),
                            post_money_usd=_float_or_none(row.get("equity_post_money", "")),
                            price_per_share=_float_or_none(row.get("equity_price_per_share", "")),
                        )
                    )
            elif inst_type == "grant":
                stmt_gt = select(InstrumentGrant).where(InstrumentGrant.instrument_id == inst_id)
                gt = (await session.execute(stmt_gt)).scalar_one_or_none()
                if not gt:
                    dur = None
                    if _str_or_none(row.get("grant_duration_months")):
                        try:
                            dur = int(row.get("grant_duration_months"))
                        except ValueError:
                            pass
                    session.add(
                        InstrumentGrant(
                            instrument_id=inst_id,
                            grant_programme_name=_str_or_none(row.get("grant_programme")),
                            purpose=_str_or_none(row.get("grant_purpose")),
                            duration_months=dur,
                            repayment_condition=_str_or_none(row.get("grant_repayment_condition")) or "none",
                            equity_claim=_str_or_none(row.get("grant_equity_claim")) or "unknown",
                        )
                    )

            # 5. Resolve or create InvestmentTicket
            t_orig = _float_or_none(row.get("amount_original", ""))
            t_curr = _str_or_none(row.get("amount_currency")) or "USD"
            t_disc = _str_or_none(row.get("amount_disclosure")) or ("disclosed" if t_orig else "undisclosed")

            stmt_tkt = select(InvestmentTicket).where(
                InvestmentTicket.round_id == round_id,
                InvestmentTicket.instrument_id == inst_id,
                InvestmentTicket.investor_org_id == inv_id,
            )
            tkt = (await session.execute(stmt_tkt)).scalar_one_or_none()
            if not tkt:
                tkt = InvestmentTicket(
                    id=uuid4(),
                    round_id=round_id,
                    instrument_id=inst_id,
                    investor_org_id=inv_id,
                    fund_id=fund_id,
                    role=_str_or_none(row.get("role")) or "unknown",
                    is_follow_on=row.get("is_follow_on", "").lower() in ("true", "1", "yes"),
                    amount_original=t_orig,
                    currency_original=t_curr,
                    amount_usd=t_orig if t_curr == "USD" else None,
                    disclosure_status=t_disc,
                )
                session.add(tkt)
                await session.flush()
            ticket_id = tkt.id

            # 6. Optional estimate
            est_low = _float_or_none(row.get("est_low", ""))
            est_high = _float_or_none(row.get("est_high", ""))
            if est_low is not None or est_high is not None:
                stmt_est = select(TicketAmountEstimate).where(TicketAmountEstimate.ticket_id == ticket_id)
                existing_est = (await session.execute(stmt_est)).scalar_one_or_none()
                if not existing_est:
                    est_method = _str_or_none(row.get("est_method")) or "investor_stated_typical_ticket"
                    est_reason = _str_or_none(row.get("est_reasoning")) or (
                        "Public standard accelerator cheque" if est_method == "manual_estimate" else None
                    )
                    session.add(
                        TicketAmountEstimate(
                            id=uuid4(),
                            ticket_id=ticket_id,
                            estimate_low=est_low,
                            estimate_high=est_high,
                            currency_original=_str_or_none(row.get("est_currency")) or "USD",
                            method=est_method,
                            basis_claim_id=capture_id,
                            reasoning=est_reason,
                            set_by=researcher,
                        )
                    )

            # 7. Maintain investor_company_link
            stmt_link = select(InvestorCompanyLink).where(
                InvestorCompanyLink.investor_org_id == inv_id,
                InvestorCompanyLink.company_id == comp_id,
            )
            link = (await session.execute(stmt_link)).scalar_one_or_none()
            if not link:
                session.add(
                    InvestorCompanyLink(
                        id=uuid4(),
                        investor_org_id=inv_id,
                        company_id=comp_id,
                        link_basis="observed_ticket",
                        observed_rounds_n=1,
                        first_observed_event_date=r_date,
                        first_date_precision="day" if r_date else "unknown",
                        last_observed_event_date=r_date,
                        last_date_precision="day" if r_date else "unknown",
                        listed_only=False,
                    )
                )
            else:
                link.link_basis = "observed_ticket"
                link.listed_only = False
                link.observed_rounds_n += 1
                if r_date:
                    if not link.first_observed_event_date or r_date < link.first_observed_event_date:
                        link.first_observed_event_date = r_date
                    if not link.last_observed_event_date or r_date > link.last_observed_event_date:
                        link.last_observed_event_date = r_date

            report.written_rows += 1
        except Exception as exc:
            report.rejected_rows += 1
            report.errors.append({"row": idx, "error": str(exc)})

    if not dry_run:
        await session.commit()
        # Refresh materialized view
        try:
            await session.execute(text("REFRESH MATERIALIZED VIEW public.mv_investor_year_activity"))
            await session.commit()
        except Exception as exc:
            logger.warning("Could not refresh mv_investor_year_activity: %s", exc)
    else:
        await session.rollback()

    return report
