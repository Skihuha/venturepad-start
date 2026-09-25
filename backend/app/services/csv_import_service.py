"""
CSV/XLSX importer for investor listings -- for when the user has a paid export
(Briter, InvestorList, or anything else) they downloaded themselves. This never
logs in or scrapes behind a paywall; it only processes a file the user already has.

Flexible header matching so exports from different providers don't need to be
reshaped by hand first.
"""
import csv
import io
import logging
from typing import Optional

from sqlalchemy import or_
from sqlalchemy.future import select

from app.models.listings import InvestorListing

logger = logging.getLogger(__name__)

# Maps our field name -> accepted header aliases (case-insensitive, whitespace-trimmed).
FIELD_ALIASES = {
    "name": ["name", "fund name", "investor name", "organization name", "company", "firm name"],
    "organization": ["organization", "org", "firm"],
    "description": ["description", "about", "bio", "summary"],
    "category": ["category", "type", "investor type"],
    "website": ["website", "url", "site", "web"],
    "amount_display": ["check size", "amount", "investment size", "ticket size", "amount_display"],
    "stage_focus": ["stage", "stages", "investment stage", "stage focus"],
    "sector_focus_json": ["sector", "sectors", "industry", "industries", "sector focus"],
    "geography_focus": ["geography", "region", "regions", "location", "countries", "geo", "geography focus"],
    "contact_name": ["contact", "contact name"],
    "contact_email": ["email", "contact email"],
    "linkedin_url": ["linkedin", "linkedin url"],
    "application_url": ["application url", "apply url", "apply link", "application_url"],
    "eligibility_criteria": ["eligibility", "eligibility criteria"],
}

ARRAY_FIELDS = {"stage_focus", "sector_focus_json", "geography_focus"}


def _split_list(value: str) -> list:
    for delim in (";", "|", ","):
        if delim in value:
            return [v.strip() for v in value.split(delim) if v.strip()]
    return [value.strip()] if value.strip() else []


def _build_header_map(fieldnames: list) -> dict:
    """Map our field name -> the actual CSV column name present in this file."""
    normalized = {fn.strip().lower(): fn for fn in fieldnames if fn}
    header_map = {}
    for field, aliases in FIELD_ALIASES.items():
        for alias in aliases:
            if alias in normalized:
                header_map[field] = normalized[alias]
                break
    return header_map


def _is_empty(value) -> bool:
    return value is None or value == "" or value == []


async def _find_existing(db, name: str) -> Optional[InvestorListing]:
    return (await db.execute(
        select(InvestorListing).where(
            or_(InvestorListing.name.ilike(name), InvestorListing.organization.ilike(name))
        )
    )).scalars().first()


async def import_investor_csv(db, file_bytes: bytes) -> dict:
    text = file_bytes.decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        return {"rows_processed": 0, "created": 0, "updated": 0, "skipped": 0, "error": "No header row found"}

    header_map = _build_header_map(reader.fieldnames)
    if "name" not in header_map:
        return {"rows_processed": 0, "created": 0, "updated": 0, "skipped": 0, "error": "No recognizable name/fund-name column found"}

    created = updated = skipped = 0
    processed = 0

    for row in reader:
        processed += 1
        name = (row.get(header_map["name"]) or "").strip()
        if not name:
            skipped += 1
            continue

        values = {}
        for field, csv_col in header_map.items():
            if field == "name":
                continue
            raw = (row.get(csv_col) or "").strip()
            if not raw:
                continue
            values[field] = _split_list(raw) if field in ARRAY_FIELDS else raw

        existing = await _find_existing(db, name)
        if existing:
            changed = False
            for field, value in values.items():
                if _is_empty(getattr(existing, field, None)):
                    setattr(existing, field, value)
                    changed = True
            if changed:
                existing.ai_verified = True
                updated += 1
        else:
            listing = InvestorListing(
                name=name,
                organization=values.get("organization", name),
                category=values.get("category", "vcs"),
                geography_focus=values.get("geography_focus") or ["Unspecified"],
                founder_type_focus=["for_profit"],
                ai_verified=True,
                status="open",
                **{k: v for k, v in values.items() if k not in ("organization", "category", "geography_focus")},
            )
            db.add(listing)
            created += 1

    await db.commit()
    logger.info(f"[csv_import_service] Processed {processed} rows -- created={created}, updated={updated}, skipped={skipped}")
    return {"rows_processed": processed, "created": created, "updated": updated, "skipped": skipped}
