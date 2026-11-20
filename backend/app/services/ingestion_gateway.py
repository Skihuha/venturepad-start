"""
Ingestion Gateway — single write path for all canonical data entry points.

All three entry paths (seed import, automated pipeline, manual research forms)
write through here. The gateway enforces:
  - Field locks (locked fields are NEVER overwritten by any job)
  - Idempotency (re-running the same source capture is a no-op)
  - Provenance (every write creates a FieldProvenance record)
  - Money group rules (Section 16.5 — amount NULL if currency ambiguous)
  - Disclosure status (Section 16.6)
  - Africa-relevance gate (OD-V2-2 — HQ in Africa OR ≥1 verified operating market)

Ground rules (verbatim, Data Population Plan §0):
  1. Facts are not guessed. Unknown is NULL.
  2. Every canonical value traces to a claim, every claim to a capture with an evidence span.
  3. Humans win. A locked field is never changed by a job.
  4. Idempotent everything.
  5. Public, lawful data only.
  6. Discovery is pan-African. Verification is Kenya-first.
  7. Cheap first.
  8. Interactive traffic is protected.

Column mapping (actual DB schema):
  InvestorOrg  : id, name, legal_name, org_type, website, hq_country,
                 description, legacy_listing_id, visibility, created_at, updated_at
  FundingRound : id, company_id, round_label, stage, event_date, date_precision,
                 published_at, captured_at, known_from, known_to,
                 amount_original, currency_original, amount_usd, amount_type,
                 fx_rate, fx_source, fx_rate_date, disclosure_status,
                 dedupe_key, status, created_at, updated_at
  FieldLock    : id, entity_table, entity_id, field_name, locked_by, locked_at, reason
  FieldProvenance: id, entity_table, entity_id, field_name, source_capture_id,
                   evidence_span, span_start, span_end, role, created_at
  SourceCapture: id, source_url, domain, content_hash, cluster_hash,
                 extracted_text_snippet, published_at, captured_at,
                 llm_provider, llm_model, prompt_version
"""
from __future__ import annotations

import hashlib
import json
import logging
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.canonical_v2 import (
    FieldLock,
    FieldProvenance,
    FundingRound,
    InvestorOrg,
    SourceCapture,
    Instrument,
    InstrumentSAFE,
    InstrumentConvertibleNote,
    InstrumentPricedEquity,
    InstrumentGrant,
    InstrumentVentureDebt,
    InvestmentTicket,
    InvestorCoverageLedger,
)

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

AFRICA_HQ_COUNTRIES = {
    "KE", "NG", "ZA", "GH", "RW", "ET", "TZ", "UG", "EG", "MA",
    "SN", "CI", "CM", "ZM", "ZW", "TN", "MZ", "AO", "MG", "BJ",
    "BF", "ML", "NE", "TD", "SO", "SD", "LY", "DZ", "MR", "MW",
    "ER", "SS", "DJ", "CF", "CG", "CD", "GQ", "GA", "ST", "CV",
    "GW", "GN", "SL", "LR", "GM", "TG", "BJ", "GH", "LS", "SZ",
    "NA", "BW",
}

# Entry path identifiers — used in provenance records
PATH_SEED_IMPORT = "seed_import"
PATH_AUTOMATED_PIPELINE = "automated_pipeline"
PATH_MANUAL_RESEARCH = "manual_research"
VALID_PATHS = {PATH_SEED_IMPORT, PATH_AUTOMATED_PIPELINE, PATH_MANUAL_RESEARCH}


# ---------------------------------------------------------------------------
# Public result type
# ---------------------------------------------------------------------------

class GatewayResult:
    """Returned by every gateway write call."""

    def __init__(
        self,
        *,
        entity_id: UUID,
        entity_type: str,
        created: bool,
        skipped_fields: List[str],
        written_fields: List[str],
        capture_id: Optional[UUID],
        warnings: List[str],
    ):
        self.entity_id = entity_id
        self.entity_type = entity_type
        self.created = created
        self.skipped_fields = skipped_fields
        self.written_fields = written_fields
        self.capture_id = capture_id
        self.warnings = warnings

    def to_dict(self) -> Dict[str, Any]:
        return {
            "entity_id": str(self.entity_id),
            "entity_type": self.entity_type,
            "created": self.created,
            "skipped_fields": self.skipped_fields,
            "written_fields": self.written_fields,
            "capture_id": str(self.capture_id) if self.capture_id else None,
            "warnings": self.warnings,
        }


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _cluster_hash(source_url: str, raw_text: str) -> str:
    """SHA-256 hex of (source_url + raw_text) — used for idempotency."""
    blob = f"{source_url}|||{raw_text}"
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()


async def _get_locked_fields(
    session: AsyncSession,
    entity_table: str,
    entity_id: UUID,
) -> Dict[str, datetime]:
    """Return {field_name: locked_at} for all locked fields on this entity."""
    stmt = select(FieldLock).where(
        FieldLock.entity_table == entity_table,
        FieldLock.entity_id == entity_id,
    )
    result = await session.execute(stmt)
    locks = result.scalars().all()
    return {lock.field_name: lock.locked_at for lock in locks}


async def _record_provenance(
    session: AsyncSession,
    *,
    entity_table: str,
    entity_id: UUID,
    field_name: str,
    capture_id: Optional[UUID],
    evidence_span: Optional[str] = None,
    role: str = "primary",
) -> None:
    """Write a FieldProvenance row for every field that changes."""
    prov = FieldProvenance(
        id=uuid4(),
        entity_table=entity_table,
        entity_id=entity_id,
        field_name=field_name,
        source_capture_id=capture_id,
        evidence_span=evidence_span,
        role=role,
        created_at=_now_utc(),
    )
    session.add(prov)


async def _ensure_capture(
    session: AsyncSession,
    *,
    source_url: str,
    raw_text: str,
    captured_at: Optional[datetime],
    entry_path: str,
) -> Tuple[UUID, bool]:
    """
    Find or create a SourceCapture for this (url, text) pair.
    Returns (capture_id, was_created).
    Idempotent: same (url, text) → same cluster_hash → same capture_id.
    """
    ch = _cluster_hash(source_url, raw_text)
    stmt = select(SourceCapture).where(SourceCapture.cluster_hash == ch)
    result = await session.execute(stmt)
    existing = result.scalar_one_or_none()
    if existing:
        return existing.id, False

    import urllib.parse
    domain = urllib.parse.urlparse(source_url).netloc or source_url[:64]
    content_hash = hashlib.sha256(raw_text.encode("utf-8")).hexdigest()

    cap = SourceCapture(
        id=uuid4(),
        source_url=source_url,
        domain=domain,
        content_hash=content_hash,
        cluster_hash=ch,
        extracted_text_snippet=raw_text[:2000],  # column limit
        captured_at=captured_at or _now_utc(),
    )
    session.add(cap)
    await session.flush()
    return cap.id, True


# ---------------------------------------------------------------------------
# Africa-relevance gate (OD-V2-2)
# ---------------------------------------------------------------------------

def check_africa_relevant(
    hq_country: Optional[str],
    operating_markets: Optional[List[str]],
) -> Tuple[bool, str]:
    """
    Returns (is_relevant, reason).
    Passes if: HQ country in Africa ISO-2 set, OR at least one operating market in that set.
    Unknown country → not relevant unless operating markets confirm.
    """
    if hq_country and hq_country.upper() in AFRICA_HQ_COUNTRIES:
        return True, f"HQ country {hq_country} is in Africa"
    if operating_markets:
        africa_markets = [m for m in operating_markets if m.upper() in AFRICA_HQ_COUNTRIES]
        if africa_markets:
            return True, f"Operating in Africa: {africa_markets}"
    return False, "No Africa HQ or operating market found"


# ---------------------------------------------------------------------------
# Core write functions
# ---------------------------------------------------------------------------

async def upsert_investor_org(
    session: AsyncSession,
    *,
    # Identity — 'name' is the canonical_name in the DB
    canonical_name: str,
    hq_country: Optional[str] = None,
    website: Optional[str] = None,
    org_type: Optional[str] = None,
    operating_markets: Optional[List[str]] = None,
    # Provenance
    source_url: str,
    raw_text: str,
    entry_path: str,
    actor: str = "system",
    captured_at: Optional[datetime] = None,
    # Extra fields to set (field_name → value, must match actual DB columns)
    extra_fields: Optional[Dict[str, Any]] = None,
    # Dry-run mode
    dry_run: bool = False,
) -> GatewayResult:
    """
    Find-or-create an InvestorOrg and update provided fields, respecting locks.
    Africa-relevance check is applied — non-relevant orgs are stored with a warning
    but NOT blocked (discovery is pan-African; verification is Kenya-first).
    """
    if entry_path not in VALID_PATHS:
        raise ValueError(f"entry_path must be one of {VALID_PATHS}, got {entry_path!r}")

    africa_ok, africa_reason = check_africa_relevant(hq_country, operating_markets)
    warnings: List[str] = []
    if not africa_ok:
        warnings.append(f"Africa-relevance check failed: {africa_reason}. Stored but flagged.")

    # --- Find or create by canonical name ---
    stmt = select(InvestorOrg).where(InvestorOrg.name == canonical_name)
    result = await session.execute(stmt)
    org = result.scalar_one_or_none()
    created = org is None

    if created:
        org = InvestorOrg(
            id=uuid4(),
            name=canonical_name,
            org_type=org_type or "vc",
            hq_country=hq_country,
            website=website,
            created_at=_now_utc(),
        )
        if not dry_run:
            session.add(org)
            await session.flush()

    # Ensure capture record
    capture_id: Optional[UUID] = None
    if not dry_run:
        capture_id, _ = await _ensure_capture(
            session,
            source_url=source_url,
            raw_text=raw_text,
            captured_at=captured_at,
            entry_path=entry_path,
        )

    # Locks (use actual table name)
    locked = await _get_locked_fields(session, "investor_orgs", org.id) if not created else {}

    # Build update map using actual column names
    field_updates: Dict[str, Any] = {}
    if hq_country is not None:
        field_updates["hq_country"] = hq_country
    if website is not None:
        field_updates["website"] = website
    if org_type is not None:
        field_updates["org_type"] = org_type
    if extra_fields:
        field_updates.update(extra_fields)

    written_fields: List[str] = []
    skipped_fields: List[str] = []

    for field, new_val in field_updates.items():
        if field in locked and entry_path != PATH_MANUAL_RESEARCH:
            skipped_fields.append(field)
            logger.debug("[gateway] SKIP locked field %s on investor_orgs/%s", field, org.id)
            continue

        old_val = getattr(org, field, None)
        if old_val == new_val:
            continue  # no change — idempotent

        if not dry_run:
            setattr(org, field, new_val)
            await _record_provenance(
                session,
                entity_table="investor_orgs",
                entity_id=org.id,
                field_name=field,
                capture_id=capture_id,
                evidence_span=raw_text[:500],
                role=entry_path,
            )
        written_fields.append(field)

    if not dry_run:
        session.add(org)

    return GatewayResult(
        entity_id=org.id,
        entity_type="investor_orgs",
        created=created,
        skipped_fields=skipped_fields,
        written_fields=written_fields,
        capture_id=capture_id,
        warnings=warnings,
    )


async def upsert_funding_round(
    session: AsyncSession,
    *,
    # Identity — FundingRound links to a company via company_id
    # For seed import where we have a name, we use dedupe_key = company_name + ":" + round_label
    company_name: str,
    round_label: str,
    announced_date: Optional[date] = None,
    stage: Optional[str] = None,
    # Money group (Section 16.5) — amount NULL if currency ambiguous
    amount_usd: Optional[float] = None,
    currency_confirmed: bool = False,
    # Disclosure
    disclosure_status: str = "public",
    # Provenance
    source_url: str,
    raw_text: str,
    entry_path: str,
    actor: str = "system",
    captured_at: Optional[datetime] = None,
    extra_fields: Optional[Dict[str, Any]] = None,
    dry_run: bool = False,
) -> GatewayResult:
    """
    Find-or-create a FundingRound. If amount_usd is supplied but currency_confirmed
    is False the gateway sets amount_usd=None and records a warning (money group rule).
    Uses dedupe_key = company_name + ":" + round_label for idempotent lookup.
    """
    if entry_path not in VALID_PATHS:
        raise ValueError(f"entry_path must be one of {VALID_PATHS}, got {entry_path!r}")

    warnings: List[str] = []

    # Money group rule (Section 16.5)
    if amount_usd is not None and not currency_confirmed:
        warnings.append(
            f"amount_usd {amount_usd} supplied but currency_confirmed=False — stored as NULL per money group rule."
        )
        amount_usd = None

    # Disclosure status validation (Section 16.6)
    valid_disclosures = {
        "disclosed", "undisclosed", "public", "restricted", "private",
        "embargoed", "estimated", "derived", "unknown",
    }
    if disclosure_status not in valid_disclosures:
        warnings.append(f"Unknown disclosure_status {disclosure_status!r} — defaulting to 'disclosed'.")
        disclosure_status = "disclosed"

    # dedupe_key is the stable idempotency key
    dedupe_key = f"{company_name}:{round_label}"

    # Resolve company_id by finding or creating Company
    from app.models.market_intel import Company
    c_stmt = select(Company).where(Company.name == company_name)
    c_res = await session.execute(c_stmt)
    comp = c_res.scalar_one_or_none()
    if comp is None:
        comp = Company(
            id=uuid4(),
            name=company_name,
            operating_countries=["KE"],
            source_url=source_url,
        )
        if not dry_run:
            session.add(comp)
            await session.flush()
    company_id = comp.id

    stmt = select(FundingRound).where(FundingRound.dedupe_key == dedupe_key)
    result = await session.execute(stmt)
    rnd = result.scalar_one_or_none()
    created = rnd is None

    norm_stage = stage or round_label.lower().replace(" ", "_")

    if created:
        rnd = FundingRound(
            id=uuid4(),
            company_id=company_id,
            round_label=round_label,
            stage=norm_stage,
            event_date=announced_date,
            amount_usd=amount_usd,
            amount_original=amount_usd,
            disclosure_status=disclosure_status,
            dedupe_key=dedupe_key,
            created_at=_now_utc(),
        )
        if not dry_run:
            session.add(rnd)
            await session.flush()

    capture_id: Optional[UUID] = None
    if not dry_run:
        capture_id, _ = await _ensure_capture(
            session,
            source_url=source_url,
            raw_text=raw_text,
            captured_at=captured_at,
            entry_path=entry_path,
        )

    locked = await _get_locked_fields(session, "funding_rounds", rnd.id) if not created else {}

    field_updates: Dict[str, Any] = {}
    if announced_date is not None:
        field_updates["event_date"] = announced_date  # actual column name
    if amount_usd is not None:
        field_updates["amount_usd"] = amount_usd
    if extra_fields:
        field_updates.update(extra_fields)

    written_fields: List[str] = []
    skipped_fields: List[str] = []

    for field, new_val in field_updates.items():
        if field in locked and entry_path != PATH_MANUAL_RESEARCH:
            skipped_fields.append(field)
            continue
        old_val = getattr(rnd, field, None)
        if old_val == new_val:
            continue
        if not dry_run:
            setattr(rnd, field, new_val)
            await _record_provenance(
                session,
                entity_table="funding_rounds",
                entity_id=rnd.id,
                field_name=field,
                capture_id=capture_id,
                evidence_span=raw_text[:500],
                role=entry_path,
            )
        written_fields.append(field)

    if not dry_run:
        session.add(rnd)

    return GatewayResult(
        entity_id=rnd.id,
        entity_type="funding_rounds",
        created=created,
        skipped_fields=skipped_fields,
        written_fields=written_fields,
        capture_id=capture_id,
        warnings=warnings,
    )


# ---------------------------------------------------------------------------
# Instrument and Subtypes Write Path
# ---------------------------------------------------------------------------

async def upsert_instrument(
    session: AsyncSession,
    *,
    round_id: UUID,
    instrument_type: str,
    instrument_sequence: int = 1,
    instrument_status: str = "issued",
    terms_data: Optional[Dict[str, Any]] = None,
    source_url: str,
    raw_text: str,
    entry_path: str,
    actor: str = "system",
    captured_at: Optional[datetime] = None,
    dry_run: bool = False,
) -> GatewayResult:
    """
    Find-or-create an Instrument and its corresponding subtype row
    (SAFE, ConvertibleNote, PricedEquity, Grant, VentureDebt),
    recording provenance and enforcing ground rules (e.g. grant equity_claim).
    """
    if entry_path not in VALID_PATHS:
        raise ValueError(f"entry_path must be one of {VALID_PATHS}, got {entry_path!r}")

    warnings: List[str] = []
    norm_type = instrument_type.lower().strip()

    # Find or create Instrument
    stmt = select(Instrument).where(
        Instrument.round_id == round_id,
        Instrument.instrument_sequence == instrument_sequence,
    )
    result = await session.execute(stmt)
    inst = result.scalar_one_or_none()
    created = inst is None

    if created:
        inst = Instrument(
            id=uuid4(),
            round_id=round_id,
            instrument_type=norm_type,
            instrument_status=instrument_status,
            instrument_sequence=instrument_sequence,
        )
        if not dry_run:
            session.add(inst)
            await session.flush()

    capture_id: Optional[UUID] = None
    if not dry_run:
        capture_id, _ = await _ensure_capture(
            session,
            source_url=source_url,
            raw_text=raw_text,
            captured_at=captured_at,
            entry_path=entry_path,
        )

    # Subtype processing
    terms_data = terms_data or {}
    subtype_written = []

    if norm_type == "safe":
        sub_stmt = select(InstrumentSAFE).where(InstrumentSAFE.instrument_id == inst.id)
        sub_res = await session.execute(sub_stmt)
        sub = sub_res.scalar_one_or_none()
        if sub is None:
            sub = InstrumentSAFE(
                instrument_id=inst.id,
                safe_form=terms_data.get("safe_form", "post_money"),
                valuation_cap_usd=terms_data.get("valuation_cap_usd"),
                valuation_cap_original=terms_data.get("valuation_cap_original"),
                discount_pct=terms_data.get("discount_pct"),
                mfn_flag=terms_data.get("mfn_flag", False),
                pro_rata_right_flag=terms_data.get("pro_rata_right_flag", False),
            )
            if not dry_run:
                session.add(sub)
            subtype_written.append("safe_terms")

    elif norm_type in ("convertible_note", "note"):
        sub_stmt = select(InstrumentConvertibleNote).where(InstrumentConvertibleNote.instrument_id == inst.id)
        sub_res = await session.execute(sub_stmt)
        sub = sub_res.scalar_one_or_none()
        if sub is None:
            sub = InstrumentConvertibleNote(
                instrument_id=inst.id,
                principal_usd=terms_data.get("principal_usd"),
                principal_original=terms_data.get("principal_original"),
                interest_rate_pct=terms_data.get("interest_rate_pct"),
                maturity_date=terms_data.get("maturity_date"),
                discount_pct=terms_data.get("discount_pct"),
                valuation_cap_usd=terms_data.get("valuation_cap_usd"),
                secured_flag=terms_data.get("secured_flag", False),
            )
            if not dry_run:
                session.add(sub)
            subtype_written.append("convertible_note_terms")

    elif norm_type in ("priced_equity", "equity"):
        sub_stmt = select(InstrumentPricedEquity).where(InstrumentPricedEquity.instrument_id == inst.id)
        sub_res = await session.execute(sub_stmt)
        sub = sub_res.scalar_one_or_none()
        if sub is None:
            sub = InstrumentPricedEquity(
                instrument_id=inst.id,
                series_label=terms_data.get("series_label"),
                pre_money_usd=terms_data.get("pre_money_usd"),
                post_money_usd=terms_data.get("post_money_usd"),
                price_per_share=terms_data.get("price_per_share"),
                shares_issued=terms_data.get("shares_issued"),
            )
            if not dry_run:
                session.add(sub)
            subtype_written.append("priced_equity_terms")

    elif norm_type == "grant":
        # Rule (Section 16.7 Example 3): equity_claim defaults to 'unknown' unless stated
        equity_claim = terms_data.get("equity_claim", "unknown")
        sub_stmt = select(InstrumentGrant).where(InstrumentGrant.instrument_id == inst.id)
        sub_res = await session.execute(sub_stmt)
        sub = sub_res.scalar_one_or_none()
        if sub is None:
            sub = InstrumentGrant(
                instrument_id=inst.id,
                grant_programme_name=terms_data.get("grant_programme_name"),
                purpose=terms_data.get("purpose"),
                repayment_condition=terms_data.get("repayment_condition", "non_repayable"),
                equity_claim=equity_claim,
            )
            if not dry_run:
                session.add(sub)
            subtype_written.append("grant_terms")

    if not dry_run:
        await _record_provenance(
            session,
            entity_table="instruments",
            entity_id=inst.id,
            field_name="instrument_type",
            capture_id=capture_id,
            evidence_span=raw_text[:500],
            role=entry_path,
        )

    return GatewayResult(
        entity_id=inst.id,
        entity_type="instruments",
        created=created,
        skipped_fields=[],
        written_fields=["instrument_type"] + subtype_written,
        capture_id=capture_id,
        warnings=warnings,
    )


# ---------------------------------------------------------------------------
# Investment Ticket Write Path
# ---------------------------------------------------------------------------

async def upsert_investment_ticket(
    session: AsyncSession,
    *,
    round_id: UUID,
    instrument_id: UUID,
    investor_org_id: UUID,
    fund_id: Optional[UUID] = None,
    investor_person_id: Optional[UUID] = None,
    role: str = "unknown",
    is_follow_on: bool = False,
    ticket_sequence: int = 1,
    amount_usd: Optional[float] = None,
    currency_confirmed: bool = False,
    amount_original: Optional[float] = None,
    currency_original: str = "USD",
    amount_type: str = "committed",
    disclosure_status: str = "disclosed",
    source_url: str,
    raw_text: str,
    entry_path: str,
    actor: str = "system",
    captured_at: Optional[datetime] = None,
    dry_run: bool = False,
) -> GatewayResult:
    """
    Find-or-create an InvestmentTicket, enforcing money group rules,
    locks, and the Section 9.7 round totals check.
    """
    if entry_path not in VALID_PATHS:
        raise ValueError(f"entry_path must be one of {VALID_PATHS}, got {entry_path!r}")

    warnings: List[str] = []

    # Money group rule
    if amount_usd is not None and not currency_confirmed:
        warnings.append(
            f"Ticket amount_usd {amount_usd} supplied but currency_confirmed=False — stored as NULL per money group rule."
        )
        amount_usd = None

    valid_roles = {"lead", "co-lead", "follow-on", "participant", "unknown"}
    if role not in valid_roles:
        warnings.append(f"Unknown ticket role {role!r} — defaulting to 'unknown'.")
        role = "unknown"

    # Find or create ticket by unique constraint (round_id, instrument_id, investor_org_id, ticket_sequence)
    stmt = select(InvestmentTicket).where(
        InvestmentTicket.round_id == round_id,
        InvestmentTicket.instrument_id == instrument_id,
        InvestmentTicket.investor_org_id == investor_org_id,
        InvestmentTicket.ticket_sequence == ticket_sequence,
    )
    result = await session.execute(stmt)
    ticket = result.scalar_one_or_none()
    created = ticket is None

    if created:
        ticket = InvestmentTicket(
            id=uuid4(),
            round_id=round_id,
            instrument_id=instrument_id,
            investor_org_id=investor_org_id,
            fund_id=fund_id,
            investor_person_id=investor_person_id,
            role=role,
            is_follow_on=is_follow_on,
            ticket_sequence=ticket_sequence,
            amount_original=amount_original,
            currency_original=currency_original,
            amount_usd=amount_usd,
            amount_type=amount_type,
            disclosure_status=disclosure_status,
        )
        if not dry_run:
            session.add(ticket)
            await session.flush()

    capture_id: Optional[UUID] = None
    if not dry_run:
        capture_id, _ = await _ensure_capture(
            session,
            source_url=source_url,
            raw_text=raw_text,
            captured_at=captured_at,
            entry_path=entry_path,
        )

    locked = await _get_locked_fields(session, "investment_tickets", ticket.id) if not created else {}

    field_updates: Dict[str, Any] = {
        "role": role,
        "is_follow_on": is_follow_on,
        "amount_usd": amount_usd,
        "disclosure_status": disclosure_status,
    }

    written_fields: List[str] = []
    skipped_fields: List[str] = []

    for field, new_val in field_updates.items():
        if field in locked and entry_path != PATH_MANUAL_RESEARCH:
            skipped_fields.append(field)
            continue
        old_val = getattr(ticket, field, None)
        if old_val == new_val:
            continue
        if not dry_run:
            setattr(ticket, field, new_val)
            await _record_provenance(
                session,
                entity_table="investment_tickets",
                entity_id=ticket.id,
                field_name=field,
                capture_id=capture_id,
                evidence_span=raw_text[:500],
                role=entry_path,
            )
        written_fields.append(field)

    if not created and not dry_run:
        session.add(ticket)

    # Section 9.7 Round totals check:
    # If all ticket amounts in this round are disclosed, sum must not exceed round total
    if not dry_run:
        t_stmt = select(InvestmentTicket).where(InvestmentTicket.round_id == round_id)
        t_res = await session.execute(t_stmt)
        all_tickets = t_res.scalars().all()
        if all_tickets and all(t.disclosure_status == "disclosed" and t.amount_usd is not None for t in all_tickets):
            r_stmt = select(FundingRound).where(FundingRound.id == round_id)
            r_res = await session.execute(r_stmt)
            parent_round = r_res.scalar_one_or_none()
            if parent_round and parent_round.amount_usd is not None:
                total_tickets_usd = sum(t.amount_usd for t in all_tickets)
                if total_tickets_usd > parent_round.amount_usd:
                    warnings.append(
                        f"Round totals check violation: sum of disclosed tickets (${total_tickets_usd:,.0f}) "
                        f"exceeds round total (${parent_round.amount_usd:,.0f}). Flagged for review."
                    )

    return GatewayResult(
        entity_id=ticket.id,
        entity_type="investment_tickets",
        created=created,
        skipped_fields=skipped_fields,
        written_fields=written_fields,
        capture_id=capture_id,
        warnings=warnings,
    )


# ---------------------------------------------------------------------------
# Coverage Ledger Refresh (Honest Labels & Metrics)
# ---------------------------------------------------------------------------

async def refresh_coverage_ledger(
    session: AsyncSession,
    *,
    investor_org_id: UUID,
    as_of_date: Optional[date] = None,
    dry_run: bool = False,
) -> Optional[InvestorCoverageLedger]:
    """
    Recompute metrics for an investor from observed tickets and funding rounds:
      - observed_transactions_n
      - with_amount_n
      - with_instrument_n
      - with_role_n
      - first_observed_date
      - last_observed_deployment_date (never 'last deployment')
      - completeness_assessment = 'unknown' (honest label)
      - assessment_method = 'public_evidenced'
    """
    target_date = as_of_date or datetime.now(timezone.utc).date()

    # Query all tickets for this investor org
    stmt = (
        select(InvestmentTicket, FundingRound.event_date)
        .outerjoin(FundingRound, InvestmentTicket.round_id == FundingRound.id)
        .where(InvestmentTicket.investor_org_id == investor_org_id)
    )
    result = await session.execute(stmt)
    rows = result.all()

    if not rows:
        return None

    observed_rounds = set()
    with_amount = 0
    with_instrument = 0
    with_role = 0
    event_dates = []

    for ticket, r_date in rows:
        observed_rounds.add(ticket.round_id)
        if ticket.amount_usd is not None:
            with_amount += 1
        if ticket.instrument_id is not None:
            with_instrument += 1
        if ticket.role and ticket.role != "unknown":
            with_role += 1
        if r_date is not None:
            event_dates.append(r_date)

    first_date = min(event_dates) if event_dates else None
    last_date = max(event_dates) if event_dates else None

    # Find existing ledger row for this date
    l_stmt = select(InvestorCoverageLedger).where(
        InvestorCoverageLedger.investor_org_id == investor_org_id,
        InvestorCoverageLedger.as_of_date == target_date,
    )
    l_res = await session.execute(l_stmt)
    ledger = l_res.scalar_one_or_none()

    if ledger is None:
        ledger = InvestorCoverageLedger(
            id=uuid4(),
            investor_org_id=investor_org_id,
            as_of_date=target_date,
            observed_transactions_n=len(observed_rounds),
            with_amount_n=with_amount,
            with_instrument_n=with_instrument,
            with_role_n=with_role,
            first_observed_date=first_date,
            last_observed_deployment_date=last_date,
            completeness_assessment="unknown",
            assessment_method="public_evidenced",
        )
        if not dry_run:
            session.add(ledger)
    else:
        ledger.observed_transactions_n = len(observed_rounds)
        ledger.with_amount_n = with_amount
        ledger.with_instrument_n = with_instrument
        ledger.with_role_n = with_role
        ledger.first_observed_date = first_date
        ledger.last_observed_deployment_date = last_date
        ledger.completeness_assessment = "unknown"
        ledger.assessment_method = "public_evidenced"
        if not dry_run:
            session.add(ledger)

    return ledger


# ---------------------------------------------------------------------------
# Lock management (manual-research path only)
# ---------------------------------------------------------------------------

async def lock_field(
    session: AsyncSession,
    *,
    entity_table: str,
    entity_id: UUID,
    field_name: str,
    locked_by: str,
    reason: str = "",
    dry_run: bool = False,
) -> bool:
    """
    Lock a field so automated jobs can never overwrite it.
    Returns True if locked (or already locked), False on error.
    Only the manual-research path / humans should call this.
    """
    existing = await _get_locked_fields(session, entity_table, entity_id)
    if field_name in existing:
        return True  # already locked

    if not dry_run:
        import uuid as _uuid
        if isinstance(locked_by, _uuid.UUID):
            locked_by_uuid = locked_by
        else:
            try:
                locked_by_uuid = _uuid.UUID(str(locked_by))
            except (ValueError, AttributeError):
                locked_by_uuid = _uuid.uuid5(_uuid.NAMESPACE_DNS, str(locked_by))

        lock = FieldLock(
            id=uuid4(),
            entity_table=entity_table,
            entity_id=entity_id,
            field_name=field_name,
            locked_by=locked_by_uuid,
            reason=reason,
            locked_at=_now_utc(),
        )
        session.add(lock)
    return True


async def unlock_field(
    session: AsyncSession,
    *,
    entity_table: str,
    entity_id: UUID,
    field_name: str,
    dry_run: bool = False,
) -> bool:
    """Remove a field lock. Only humans / admin path should call this."""
    if dry_run:
        return True
    stmt = select(FieldLock).where(
        FieldLock.entity_table == entity_table,
        FieldLock.entity_id == entity_id,
        FieldLock.field_name == field_name,
    )
    result = await session.execute(stmt)
    lock = result.scalar_one_or_none()
    if lock:
        await session.delete(lock)
    return True
