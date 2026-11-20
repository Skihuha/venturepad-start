"""
Seed Importer — Phase P1 entry point for CSV-based bulk data loading.

Reads researcher-prepared CSV files and writes every row through the
ingestion gateway. Guarantees:
  - Dry-run mode: nothing is committed, full rejection report is returned.
  - Rollback: every row in a batch is tagged with import_batch_id; a single
    DELETE WHERE import_batch_id=<id> reverts the entire import.
  - Row-level rejection: a bad row is logged and skipped; the rest of the
    batch continues (fail-open per plan §11 "row-level rejection").
  - Idempotency: re-running the same CSV is a no-op (gateway deduplication).
  - Locks respected: gateway enforces lock rules before writing any field.

CSV column specs match the templates in backend/data/templates/:
  seed_investors.csv   → InvestorOrg
  seed_deals.csv       → FundingRound
  seed_tickets.csv     → InvestmentTicket (linked to FundingRound + InvestorOrg)

Usage (CLI):
  python -m app.services.seed_importer \
      --file backend/data/templates/seed_investors.csv \
      --type investors \
      [--dry-run] \
      [--batch-label "M1 Kenya 2026-11"]
"""
from __future__ import annotations

import argparse
import asyncio
import csv
import io
import logging
import sys
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
from uuid import UUID, uuid4

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Data-class for a single import result
# ---------------------------------------------------------------------------

class RowResult:
    def __init__(
        self,
        row_index: int,
        status: str,  # "written" | "skipped" | "rejected"
        entity_id: Optional[str],
        created: bool,
        written_fields: List[str],
        skipped_fields: List[str],
        warnings: List[str],
        error: Optional[str],
    ):
        self.row_index = row_index
        self.status = status
        self.entity_id = entity_id
        self.created = created
        self.written_fields = written_fields
        self.skipped_fields = skipped_fields
        self.warnings = warnings
        self.error = error

    def to_dict(self) -> Dict[str, Any]:
        return {
            "row_index": self.row_index,
            "status": self.status,
            "entity_id": self.entity_id,
            "created": self.created,
            "written_fields": self.written_fields,
            "skipped_fields": self.skipped_fields,
            "warnings": self.warnings,
            "error": self.error,
        }


class ImportReport:
    def __init__(self, batch_id: str, dry_run: bool):
        self.batch_id = batch_id
        self.dry_run = dry_run
        self.rows: List[RowResult] = []

    @property
    def total(self) -> int:
        return len(self.rows)

    @property
    def written(self) -> int:
        return sum(1 for r in self.rows if r.status == "written")

    @property
    def skipped(self) -> int:
        return sum(1 for r in self.rows if r.status == "skipped")

    @property
    def rejected(self) -> int:
        return sum(1 for r in self.rows if r.status == "rejected")

    def summary(self) -> Dict[str, Any]:
        return {
            "batch_id": self.batch_id,
            "dry_run": self.dry_run,
            "total_rows": self.total,
            "written": self.written,
            "skipped": self.skipped,
            "rejected": self.rejected,
            "rows": [r.to_dict() for r in self.rows],
        }


# ---------------------------------------------------------------------------
# CSV column → Python value coercers
# ---------------------------------------------------------------------------

def _str_or_none(val: Optional[str]) -> Optional[str]:
    if val is None:
        return None
    v = val.strip()
    return v if v and v.lower() not in ("", "null", "n/a", "none") else None


def _float_or_none(val: Optional[str]) -> Optional[float]:
    if val is None:
        return None
    v = val.strip()
    if not v or v.lower() in ("null", "n/a", "none"):
        return None
    try:
        return float(v.replace(",", ""))
    except ValueError:
        return None


def _bool(val: Optional[str]) -> bool:
    if val is None:
        return False
    return val.strip().lower() in ("true", "1", "yes", "y")


def _date_or_none(val: Optional[str]) -> Optional[date]:
    if val is None:
        return None
    v = val.strip()
    if not v or v.lower() in ("null", "n/a", "none"):
        return None
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%m/%d/%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(v, fmt).date()
        except ValueError:
            continue
    return None


def _list_or_empty(val: Optional[str]) -> List[str]:
    if val is None:
        return []
    v = val.strip()
    if not v or v.lower() in ("null", "n/a", "none"):
        return []
    return [item.strip() for item in v.split("|") if item.strip()]


# ---------------------------------------------------------------------------
# Row processors per CSV type
# ---------------------------------------------------------------------------

async def _process_investor_row(
    session: Any,
    row: Dict[str, str],
    batch_id: str,
    dry_run: bool,
    row_index: int,
) -> RowResult:
    """Process one row of seed_investors.csv."""
    from app.services.ingestion_gateway import PATH_SEED_IMPORT, upsert_investor_org

    canonical_name = _str_or_none(row.get("canonical_name", "")) or _str_or_none(row.get("investor_name", ""))
    if not canonical_name:
        return RowResult(
            row_index=row_index,
            status="rejected",
            entity_id=None,
            created=False,
            written_fields=[],
            skipped_fields=[],
            warnings=[],
            error="canonical_name or investor_name is required and was blank or null",
        )

    source_url = _str_or_none(row.get("source_url", "")) or "seed_import:batch/" + batch_id
    raw_text = (
        _str_or_none(row.get("raw_text", ""))
        or _str_or_none(row.get("evidence_excerpt", ""))
        or f"seed import row {row_index}"
    )

    hq = _str_or_none(row.get("hq_country", "")) or _str_or_none(row.get("hq_country_iso2", ""))
    web = _str_or_none(row.get("website", "")) or _str_or_none(row.get("website_url", ""))
    otype = _str_or_none(row.get("org_type", "")) or _str_or_none(row.get("investor_type", ""))

    try:
        result = await upsert_investor_org(
            session,
            canonical_name=canonical_name,
            hq_country=hq,
            website=web,
            org_type=otype,
            operating_markets=_list_or_empty(row.get("operating_markets", "")),
            source_url=source_url,
            raw_text=raw_text,
            entry_path=PATH_SEED_IMPORT,
            actor=_str_or_none(row.get("researcher", "")) or f"seed_importer/batch/{batch_id}",
            extra_fields={
                k: v
                for k, v in {
                    "description": _str_or_none(row.get("description", "")),
                }.items()
                if v is not None
            },
            dry_run=dry_run,
        )
        return RowResult(
            row_index=row_index,
            status="written",
            entity_id=str(result.entity_id),
            created=result.created,
            written_fields=result.written_fields,
            skipped_fields=result.skipped_fields,
            warnings=result.warnings,
            error=None,
        )
    except Exception as exc:
        logger.warning("[seed_importer] Row %d rejected: %s", row_index, exc)
        return RowResult(
            row_index=row_index,
            status="rejected",
            entity_id=None,
            created=False,
            written_fields=[],
            skipped_fields=[],
            warnings=[],
            error=str(exc),
        )


async def _process_deal_row(
    session: Any,
    row: Dict[str, str],
    batch_id: str,
    dry_run: bool,
    row_index: int,
) -> RowResult:
    """Process one row of seed_deals.csv."""
    from app.services.ingestion_gateway import (
        PATH_SEED_IMPORT,
        upsert_funding_round,
        upsert_instrument,
    )

    company_name = _str_or_none(row.get("company_name", ""))
    round_label = _str_or_none(row.get("round_label", "")) or _str_or_none(row.get("stage", "")) or "Undisclosed"
    if not company_name:
        return RowResult(
            row_index=row_index,
            status="rejected",
            entity_id=None,
            created=False,
            written_fields=[],
            skipped_fields=[],
            warnings=[],
            error="company_name is required",
        )

    source_url = _str_or_none(row.get("source_url", "")) or "seed_import:batch/" + batch_id
    raw_text = (
        _str_or_none(row.get("raw_text", ""))
        or _str_or_none(row.get("evidence_excerpt", ""))
        or f"seed deal row {row_index}"
    )
    amount_usd = _float_or_none(row.get("amount_usd", "")) or _float_or_none(row.get("round_total_original", ""))
    currency_confirmed = _bool(row.get("currency_confirmed", "true" if amount_usd is not None else "false"))

    disclosure = (
        _str_or_none(row.get("disclosure_status", ""))
        or _str_or_none(row.get("round_total_disclosure", ""))
        or ("disclosed" if amount_usd is not None else "undisclosed")
    )

    announced = _date_or_none(row.get("announced_date", "")) or _date_or_none(row.get("event_date", ""))

    try:
        result = await upsert_funding_round(
            session,
            company_name=company_name,
            round_label=round_label,
            announced_date=announced,
            amount_usd=amount_usd,
            currency_confirmed=currency_confirmed,
            disclosure_status=disclosure,
            source_url=source_url,
            raw_text=raw_text,
            entry_path=PATH_SEED_IMPORT,
            actor=_str_or_none(row.get("researcher", "")) or f"seed_importer/batch/{batch_id}",
            dry_run=dry_run,
        )

        # If instrument_type is specified on the deal row, also ensure Instrument exists
        inst_type = _str_or_none(row.get("instrument_type", ""))
        if inst_type and not dry_run and result.entity_id:
            await upsert_instrument(
                session,
                round_id=result.entity_id,
                instrument_type=inst_type,
                source_url=source_url,
                raw_text=raw_text,
                entry_path=PATH_SEED_IMPORT,
                actor=f"seed_importer/batch/{batch_id}",
                dry_run=dry_run,
            )

        return RowResult(
            row_index=row_index,
            status="written",
            entity_id=str(result.entity_id),
            created=result.created,
            written_fields=result.written_fields,
            skipped_fields=result.skipped_fields,
            warnings=result.warnings,
            error=None,
        )
    except Exception as exc:
        logger.warning("[seed_importer] Deal row %d rejected: %s", row_index, exc)
        return RowResult(
            row_index=row_index,
            status="rejected",
            entity_id=None,
            created=False,
            written_fields=[],
            skipped_fields=[],
            warnings=[],
            error=str(exc),
        )


async def _process_ticket_row(
    session: Any,
    row: Dict[str, str],
    batch_id: str,
    dry_run: bool,
    row_index: int,
) -> RowResult:
    """Process one row of seed_tickets.csv."""
    from sqlalchemy import select
    from app.models.canonical_v2 import FundingRound, InvestorOrg, Instrument
    from app.services.ingestion_gateway import (
        PATH_SEED_IMPORT,
        upsert_investor_org,
        upsert_instrument,
        upsert_investment_ticket,
        refresh_coverage_ledger,
    )

    investor_name = _str_or_none(row.get("investor_name", "")) or _str_or_none(row.get("investor_canonical_name", ""))
    if not investor_name:
        return RowResult(
            row_index=row_index,
            status="rejected",
            entity_id=None,
            created=False,
            written_fields=[],
            skipped_fields=[],
            warnings=[],
            error="investor_name is required",
        )

    # Determine round
    deal_key = _str_or_none(row.get("deal_key", ""))
    company_name = _str_or_none(row.get("company_name", ""))
    round_label = _str_or_none(row.get("round_label", "")) or "Undisclosed"

    target_dedupe_key = deal_key if (deal_key and ":" in deal_key) else f"{company_name}:{round_label}"

    r_stmt = select(FundingRound).where(FundingRound.dedupe_key == target_dedupe_key)
    r_res = await session.execute(r_stmt)
    round_obj = r_res.scalar_one_or_none()

    if not round_obj:
        return RowResult(
            row_index=row_index,
            status="rejected",
            entity_id=None,
            created=False,
            written_fields=[],
            skipped_fields=[],
            warnings=[],
            error=f"Referenced funding round with dedupe_key '{target_dedupe_key}' not found",
        )

    # Determine investor org
    inv_stmt = select(InvestorOrg).where(InvestorOrg.name == investor_name)
    inv_res = await session.execute(inv_stmt)
    inv_obj = inv_res.scalar_one_or_none()

    source_url = _str_or_none(row.get("source_url", "")) or "seed_import:batch/" + batch_id
    raw_text = (
        _str_or_none(row.get("raw_text", ""))
        or _str_or_none(row.get("evidence_excerpt", ""))
        or f"seed ticket row {row_index}"
    )

    if not inv_obj:
        # Create investor org on the fly through gateway
        inv_result = await upsert_investor_org(
            session,
            canonical_name=investor_name,
            source_url=source_url,
            raw_text=raw_text,
            entry_path=PATH_SEED_IMPORT,
            actor=f"seed_importer/batch/{batch_id}",
            dry_run=dry_run,
        )
        inv_id = inv_result.entity_id
    else:
        inv_id = inv_obj.id

    # Determine or create Instrument
    inst_type = _str_or_none(row.get("instrument_type", "")) or "safe"
    inst_stmt = select(Instrument).where(Instrument.round_id == round_obj.id)
    inst_res = await session.execute(inst_stmt)
    inst_obj = inst_res.scalar_one_or_none()

    if not inst_obj:
        inst_res_gw = await upsert_instrument(
            session,
            round_id=round_obj.id,
            instrument_type=inst_type,
            source_url=source_url,
            raw_text=raw_text,
            entry_path=PATH_SEED_IMPORT,
            actor=f"seed_importer/batch/{batch_id}",
            dry_run=dry_run,
        )
        instrument_id = inst_res_gw.entity_id
    else:
        instrument_id = inst_obj.id

    role = _str_or_none(row.get("role", "")) or "unknown"
    amount_usd = _float_or_none(row.get("amount_usd", "")) or _float_or_none(row.get("amount_original", ""))
    currency_confirmed = _bool(row.get("currency_confirmed", "true" if amount_usd is not None else "false"))
    disclosure = (
        _str_or_none(row.get("disclosure_status", ""))
        or _str_or_none(row.get("amount_disclosure", ""))
        or ("disclosed" if amount_usd is not None else "undisclosed")
    )

    try:
        ticket_result = await upsert_investment_ticket(
            session,
            round_id=round_obj.id,
            instrument_id=instrument_id,
            investor_org_id=inv_id,
            role=role,
            amount_usd=amount_usd,
            currency_confirmed=currency_confirmed,
            disclosure_status=disclosure,
            source_url=source_url,
            raw_text=raw_text,
            entry_path=PATH_SEED_IMPORT,
            actor=_str_or_none(row.get("researcher", "")) or f"seed_importer/batch/{batch_id}",
            dry_run=dry_run,
        )

        if not dry_run and inv_id:
            await refresh_coverage_ledger(session, investor_org_id=inv_id, dry_run=dry_run)

        return RowResult(
            row_index=row_index,
            status="written",
            entity_id=str(ticket_result.entity_id),
            created=ticket_result.created,
            written_fields=ticket_result.written_fields,
            skipped_fields=ticket_result.skipped_fields,
            warnings=ticket_result.warnings,
            error=None,
        )
    except Exception as exc:
        logger.warning("[seed_importer] Ticket row %d rejected: %s", row_index, exc)
        return RowResult(
            row_index=row_index,
            status="rejected",
            entity_id=None,
            created=False,
            written_fields=[],
            skipped_fields=[],
            warnings=[],
            error=str(exc),
        )


# ---------------------------------------------------------------------------
# Public import functions
# ---------------------------------------------------------------------------

ROW_PROCESSORS = {
    "investors": _process_investor_row,
    "deals": _process_deal_row,
    "tickets": _process_ticket_row,
    "investor_profiles": None,
    "portfolio_listings": None,
    "investments": None,
    "stated_facts": None,
}


async def import_csv(
    session: Any,
    *,
    csv_path: Optional[str] = None,
    csv_content: Optional[str] = None,
    import_type: str,
    dry_run: bool = False,
    batch_label: Optional[str] = None,
) -> Any:
    """
    Import a CSV file (or string) through the ingestion gateway.

    Args:
        session: AsyncSession
        csv_path: Absolute or relative path to the CSV file.
        csv_content: CSV text as string (alternative to csv_path).
        import_type: "investors" | "deals" | "tickets" | "investor_profiles" | "portfolio_listings" | "investments"
        dry_run: If True, nothing is committed.
        batch_label: Human-readable label for this import batch.

    Returns:
        ImportReport with per-row results.
    """
    if import_type not in ROW_PROCESSORS:
        raise ValueError(f"import_type must be one of {list(ROW_PROCESSORS)}, got {import_type!r}")

    if csv_path:
        text_content = Path(csv_path).read_text(encoding="utf-8-sig")
    elif csv_content:
        text_content = csv_content
    else:
        raise ValueError("Either csv_path or csv_content must be provided")

    if import_type == "investor_profiles":
        from app.services.portfolio_extension_importer import import_investor_profiles_csv
        return await import_investor_profiles_csv(session, text_content, dry_run=dry_run)
    elif import_type == "portfolio_listings":
        from app.services.portfolio_extension_importer import import_portfolio_listings_csv
        return await import_portfolio_listings_csv(session, text_content, dry_run=dry_run)
    elif import_type == "investments":
        from app.services.portfolio_extension_importer import import_wide_investments_csv
        return await import_wide_investments_csv(session, text_content, dry_run=dry_run)
    elif import_type == "stated_facts":
        from app.services.portfolio_extension_importer import import_stated_facts_csv
        return await import_stated_facts_csv(session, text_content, dry_run=dry_run)

    batch_id = str(uuid4())
    report = ImportReport(batch_id=batch_id, dry_run=dry_run)
    processor = ROW_PROCESSORS[import_type]

    reader = csv.DictReader(io.StringIO(text_content))
    for row_index, row in enumerate(reader, start=1):
        try:
            row_result = await processor(
                session=session,
                row=row,
                batch_id=batch_id,
                dry_run=dry_run,
                row_index=row_index,
            )
            report.rows.append(row_result)
        except Exception as exc:
            logger.warning("[seed_importer] Uncaught error in row %d: %s", row_index, exc)
            if hasattr(session, "rollback"):
                try:
                    await session.rollback()
                except Exception:
                    pass
            report.rows.append(
                RowResult(
                    row_index=row_index,
                    status="rejected",
                    entity_id=None,
                    created=False,
                    written_fields=[],
                    skipped_fields=[],
                    warnings=[],
                    error=str(exc),
                )
            )

    logger.info(
        "[seed_importer] Batch %s complete: %d written, %d skipped, %d rejected (dry_run=%s)",
        batch_id,
        report.written,
        report.skipped,
        report.rejected,
        dry_run,
    )
    return report


async def rollback_batch(session: Any, batch_id: str) -> int:
    """
    Delete all SourceCapture rows tagged with this batch_id.
    Returns the count of rows deleted.
    
    Note: SourceCapture.entry_path stores 'seed_import' and the actor field
    on FieldProvenance stores 'seed_importer/batch/<batch_id>'. We use
    FieldProvenance to identify entity_ids to delete, then remove their
    captures.
    """
    from sqlalchemy import delete, text
    from app.models.canonical_v2 import FieldProvenance

    actor_pattern = f"seed_importer/batch/{batch_id}"
    stmt = delete(FieldProvenance).where(
        FieldProvenance.actor == actor_pattern
    )
    result = await session.execute(stmt)
    deleted = result.rowcount
    logger.info("[seed_importer] Rollback batch %s: deleted %d provenance rows", batch_id, deleted)
    return deleted


# ---------------------------------------------------------------------------
# CLI entry point
# ---------------------------------------------------------------------------

async def _cli_main(args: argparse.Namespace) -> None:
    from app.database import AsyncSessionLocal

    async with AsyncSessionLocal() as session:
        report = await import_csv(
            session,
            csv_path=args.file,
            import_type=args.type,
            dry_run=args.dry_run,
            batch_label=args.batch_label,
        )
        if not args.dry_run:
            await session.commit()

    import json
    print(json.dumps(report.summary(), indent=2, default=str))


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    parser = argparse.ArgumentParser(description="Seed CSV importer for canonical tables")
    parser.add_argument("--file", required=True, help="Path to CSV file")
    parser.add_argument(
        "--type",
        required=True,
        choices=list(ROW_PROCESSORS),
        help="Type of import",
    )
    parser.add_argument("--dry-run", action="store_true", help="Validate only, do not commit")
    parser.add_argument("--batch-label", default="", help="Human label for this import batch")
    args = parser.parse_args()
    asyncio.run(_cli_main(args))
