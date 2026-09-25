"""
Impact Investor Backfill — targeted re-enrichment for the Opportunities "Impact
Investors" tab.

Several already-enriched InvestorListing rows (Mastercard Foundation, Acumen, Shell
Foundation, Argidius Foundation, Catalyst Fund, etc.) are impact investors in
substance but were scraped before is_impact/application_url mattered. This finds
rows that LOOK impact-shaped but aren't confirmed yet, and re-scrapes each one's
existing website to confirm the tag and backfill a real application form link --
reuses the same schema/extraction discipline as cron_investor_scrape.py.
"""
import asyncio
import logging

from sqlalchemy import or_, and_
from sqlalchemy.future import select

from app.database import AsyncSessionLocal
from app.models.listings import InvestorListing
from app.services.firecrawl_service import scrape_structured
from app.tasks.cron_investor_scrape import LISTING_SCHEMA, EXTRACTION_PROMPT, FIELDS_TO_BACKFILL, _is_empty

logger = logging.getLogger(__name__)

IMPACT_KEYWORDS = ["impact", "foundation", "dfi", "non-dilutive", "social enterprise", "development finance"]


async def _find_candidates(db) -> list:
    result = await db.execute(
        select(InvestorListing).where(
            InvestorListing.status == "open",
            InvestorListing.website.isnot(None),
            InvestorListing.website != "",
            or_(InvestorListing.is_impact.is_(None), InvestorListing.is_impact == False),  # noqa: E712
            or_(
                InvestorListing.category == "grants",
                *[InvestorListing.description.ilike(f"%{kw}%") for kw in IMPACT_KEYWORDS],
                *[InvestorListing.name.ilike(f"%{kw}%") for kw in IMPACT_KEYWORDS],
            ),
        )
    )
    return result.scalars().all()


async def process_candidate(db, listing: InvestorListing) -> dict:
    extracted = await scrape_structured(listing.website, LISTING_SCHEMA, EXTRACTION_PROMPT)
    if not extracted:
        return {"name": listing.name, "status": "scrape_failed", "is_impact": False}

    updated = 0
    for field in FIELDS_TO_BACKFILL:
        current = getattr(listing, field, None)
        new_value = extracted.get(field)
        if _is_empty(current) and not _is_empty(new_value):
            setattr(listing, field, new_value)
            updated += 1

    became_impact = False
    if extracted.get("is_impact") and not listing.is_impact:
        listing.is_impact = True
        became_impact = True
        updated += 1
    if extracted.get("is_rolling") and not listing.is_rolling:
        listing.is_rolling = True
        updated += 1

    if updated:
        listing.ai_verified = True
        await db.commit()

    return {"name": listing.name, "status": "ok" if updated else "no_change", "is_impact": became_impact or listing.is_impact, "fields_updated": updated}


async def run_impact_backfill(batch_size: int = 50) -> dict:
    async with AsyncSessionLocal() as db:
        candidates = await _find_candidates(db)
        batch = candidates[:batch_size]

        results = []
        for listing in batch:
            try:
                result = await asyncio.wait_for(process_candidate(db, listing), timeout=90.0)
            except asyncio.TimeoutError:
                logger.error(f"[cron_investor_impact_backfill] {listing.name} timed out after 90s")
                result = {"name": listing.name, "status": "timeout", "is_impact": False}
                await db.rollback()
            except Exception as e:
                logger.error(f"[cron_investor_impact_backfill] {listing.name} failed: {e}", exc_info=True)
                result = {"name": listing.name, "status": "error", "is_impact": False}
                await db.rollback()
            results.append(result)

    confirmed_impact = sum(1 for r in results if r.get("is_impact"))
    logger.info(f"[cron_investor_impact_backfill] Done -- {confirmed_impact} confirmed impact / {len(results)} processed, {len(candidates)} total candidates")
    return {"candidates_total": len(candidates), "processed": len(results), "confirmed_impact": confirmed_impact, "results": results}
