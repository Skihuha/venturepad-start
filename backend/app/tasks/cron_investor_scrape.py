"""
Investor Listing Real-Data Scrape — Firecrawl.

Unlike cron_investors.py's generate_fresh_investor_calls() (LLM recall, fabricated,
is_ai_generated=True) and investors.py's enrich_investor() (LLM recall against a
fund's name, no page fetch), this cron actually fetches each fund/accelerator/grant's
real website via Firecrawl and extracts structured data from the real page content.

Mirrors cron_investor_portfolios.py's shape: source list -> fetch+extract -> find-or-
create -> conservative backfill -> commit. Additive to the existing InvestorListing
table, not a replacement for the other two paths.
"""
import logging
from urllib.parse import urlparse

from sqlalchemy import or_
from sqlalchemy.future import select

from app.database import AsyncSessionLocal
from app.models.listings import InvestorListing
from app.services.firecrawl_service import scrape_structured

logger = logging.getLogger(__name__)


def _build_scrape_sources() -> list:
    """Reuse STATIC_INVESTORS' own name/website pairs -- every entry already has a
    real, verified website, so this is free, broad coverage with no new curation."""
    from app.routers.investors import STATIC_INVESTORS

    seen_domains = set()
    sources = []
    for inv in STATIC_INVESTORS:
        website = (inv.get("website") or "").strip()
        name = (inv.get("name") or "").strip()
        if not website or not name:
            continue
        domain = urlparse(website).netloc.lower()
        if not domain or domain in seen_domains:
            continue
        seen_domains.add(domain)
        sources.append({"name": name, "url": website})
    return sources


INVESTOR_SCRAPE_SOURCES = _build_scrape_sources()

# Fields we'll backfill on InvestorListing -- same set investors.py's enrich_investor
# already persists, so downstream consumers (frontend, matching) see no shape change.
FIELDS_TO_BACKFILL = [
    "description", "amount_display", "stage_focus", "sector_focus_json",
    "geography_focus", "contact_name", "contact_email", "contact_title",
    "linkedin_url", "application_url", "eligibility_criteria",
]

LISTING_SCHEMA = {
    "type": "object",
    "properties": {
        "description": {"type": "string", "description": "A specific 3-5 sentence description of what this program funds and how it works"},
        "amount_display": {"type": "string", "description": "Check size or funding amount range as stated, e.g. '$100K - $500K'"},
        "stage_focus": {"type": "array", "items": {"type": "string"}, "description": "Investment stages this program targets, e.g. ['Seed', 'Series A']"},
        "sector_focus_json": {"type": "array", "items": {"type": "string"}, "description": "Sectors/industries this program focuses on"},
        "geography_focus": {"type": "array", "items": {"type": "string"}, "description": "Countries or regions this program invests in"},
        "contact_name": {"type": "string", "description": "Name of a contact for deal sourcing/applications, if named on the page"},
        "contact_email": {"type": "string"},
        "contact_title": {"type": "string"},
        "linkedin_url": {"type": "string"},
        "application_url": {"type": "string", "description": "The direct application/apply-now page URL, not just the homepage"},
        "eligibility_criteria": {"type": "string", "description": "The literal eligibility requirements as stated on the page"},
        "is_rolling": {"type": "boolean", "description": "true if the page states applications are accepted on a rolling/continuous basis with no fixed deadline"},
        "is_impact": {"type": "boolean", "description": "true if this investor explicitly describes itself as impact-focused, a DFI, a foundation, or otherwise prioritizes social/environmental returns alongside financial ones"},
    },
}

EXTRACTION_PROMPT = (
    "Extract only information this page actually states about this venture capital fund, "
    "accelerator, or grant program: funding amounts, target investment stages, target sectors, "
    "target geographies, application process, eligibility requirements, contact/apply "
    "information, whether applications are accepted on a rolling basis, and whether this is an "
    "impact-oriented investor (DFI, foundation, or explicitly impact-focused). Do NOT guess or "
    "infer a value that is not present on the page -- omit a field entirely rather than "
    "fabricate a plausible-sounding value; for the two boolean fields, only return true when the "
    "page actually supports it."
)


# LLM extractors sometimes emit a placeholder phrase instead of actually omitting
# a field despite instructions not to -- treat these as empty too, not real data.
_PLACEHOLDER_STRINGS = {
    "not specified", "n/a", "na", "none", "unknown", "not available",
    "not stated", "unspecified", "not provided", "not mentioned",
}


def _is_empty(value) -> bool:
    if value is None or value == "" or value == []:
        return True
    if isinstance(value, str) and value.strip().lower() in _PLACEHOLDER_STRINGS:
        return True
    return False


async def _find_or_create_investor_listing(db, name: str, website: str) -> InvestorListing:
    existing = (await db.execute(
        select(InvestorListing).where(
            or_(InvestorListing.name.ilike(name), InvestorListing.organization.ilike(name))
        )
    )).scalars().first()
    if existing:
        return existing
    listing = InvestorListing(name=name, organization=name, website=website, category="vcs")
    db.add(listing)
    await db.flush()
    return listing


async def process_source(db, source: dict) -> dict:
    name, url = source["name"], source["url"]
    extracted = await scrape_structured(url, LISTING_SCHEMA, EXTRACTION_PROMPT)
    if not extracted:
        return {"name": name, "status": "scrape_failed", "fields_updated": 0}

    listing = await _find_or_create_investor_listing(db, name, url)
    updated = 0
    for field in FIELDS_TO_BACKFILL:
        current = getattr(listing, field, None)
        new_value = extracted.get(field)
        if _is_empty(current) and not _is_empty(new_value):
            setattr(listing, field, new_value)
            updated += 1

    # Booleans handled separately -- _is_empty(False) is False (a default False
    # reads as "already set"), so the backfill-loop above would never let a
    # confirmed True through. Only ever set True on a confirmed positive; never
    # flip an existing True back to False just because this page didn't mention it.
    if extracted.get("is_rolling") and not listing.is_rolling:
        listing.is_rolling = True
        updated += 1
    if extracted.get("is_impact") and not listing.is_impact:
        listing.is_impact = True
        updated += 1

    if updated:
        listing.ai_verified = True
        await db.commit()

    logger.info(f"[cron_investor_scrape] {name}: +{updated} fields backfilled")
    return {"name": name, "status": "ok" if updated else "no_new_fields", "fields_updated": updated}


async def run_investor_scrape_cron() -> list:
    """Main entry point -- sequential to avoid hammering Firecrawl concurrently,
    matching cron_investor_portfolios.py's convention."""
    results = []
    async with AsyncSessionLocal() as db:
        for source in INVESTOR_SCRAPE_SOURCES:
            try:
                result = await process_source(db, source)
            except Exception as e:
                logger.error(f"[cron_investor_scrape] {source['name']} failed: {e}", exc_info=True)
                result = {"name": source["name"], "status": "error", "fields_updated": 0}
            results.append(result)
    total_updated = sum(r["fields_updated"] for r in results)
    logger.info(f"[cron_investor_scrape] Done -- {total_updated} fields backfilled across {len(results)} sources")
    return results
