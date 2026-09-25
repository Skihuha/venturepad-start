"""
Investor Enrichment — Phase B of the ~1,000-investor scale-up (Firecrawl scrape+extract).

Pulls pending ListingQueue rows (queued by cron_investor_discovery.py), fetches each
URL via Firecrawl, extracts structured investor data, and promotes qualifying results
into InvestorListing. Unlike cron_investor_scrape.py (which backfills KNOWN funds by
name), this is creating brand-new rows from discovered URLs -- so `name` and
`geography_focus` are extracted fields here, not known inputs, and the user's explicit
requirement ("always cite their region") is enforced with an "Unspecified" fallback
rather than left blank.

Designed to run as a background task (not block the triggering HTTP request) --
see admin.py's /admin/triggers/investor-enrichment.
"""
import asyncio
import logging

from sqlalchemy import or_
from sqlalchemy.future import select

from app.database import AsyncSessionLocal
from app.models.listings import InvestorListing, ListingQueue, ScrapeJob
from app.services.firecrawl_service import scrape_structured

logger = logging.getLogger(__name__)

# name + geography_focus are always populated (see EXTRACTION_PROMPT's fallback
# instruction) -- everything else is best-effort, matching cron_investor_scrape.py's
# optional field set.
DISCOVERY_SCHEMA = {
    "type": "object",
    "properties": {
        "name": {"type": "string", "description": "The investor/fund/accelerator/program's real name, as stated on the page"},
        "geography_focus": {"type": "array", "items": {"type": "string"}, "description": "Countries or regions this investor focuses on. If the page does not state one, use ['Unspecified'] rather than guessing."},
        "description": {"type": "string", "description": "A specific 2-4 sentence description of what this investor funds and how it works"},
        "category": {"type": "string", "enum": ["vcs", "accelerators", "angels", "grants"], "description": "vcs = VC/PE firms and funds-of-funds; accelerators = accelerator/incubator programs; angels = individual angels or angel networks/syndicates; grants = grants, DFIs, foundations, and other non-dilutive funders"},
        "amount_display": {"type": "string", "description": "Check size or funding amount range as stated, e.g. '$100K - $500K'"},
        "stage_focus": {"type": "array", "items": {"type": "string"}, "description": "Investment stages this investor targets, e.g. ['Seed', 'Series A']"},
        "sector_focus_json": {"type": "array", "items": {"type": "string"}, "description": "Sectors/industries this investor focuses on"},
        "contact_email": {"type": "string"},
        "linkedin_url": {"type": "string"},
        "application_url": {"type": "string", "description": "The direct application/apply/contact page URL"},
        "is_rolling": {"type": "boolean", "description": "true if the page states applications are accepted on a rolling/continuous basis with no fixed deadline"},
        "is_impact": {"type": "boolean", "description": "true if this investor explicitly describes itself as impact-focused, a DFI, a foundation, or otherwise prioritizes social/environmental returns alongside financial ones"},
    },
    "required": ["name", "geography_focus"],
}

EXTRACTION_PROMPT = (
    "Extract information about this investor, fund, accelerator, or investment program from "
    "the page. ALWAYS populate geography_focus with the best region/countries you can determine "
    "from the page (e.g. specific countries, 'Pan-Africa', 'Global') -- if the page genuinely "
    "does not state a geographic focus, use ['Unspecified'] rather than leaving it empty or "
    "guessing. Also state whether applications are accepted on a rolling basis, and whether this "
    "is an impact-oriented investor (DFI, foundation, or explicitly impact-focused). For every "
    "other field, extract only what the page actually states; omit a field rather than fabricate "
    "a plausible-sounding value. If this page is not actually about an investor/fund/program "
    "(e.g. it's a blog post, login page, or unrelated content), return name as an empty string."
)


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


async def _find_existing_by_name(db, name: str):
    return (await db.execute(
        select(InvestorListing).where(
            or_(InvestorListing.name.ilike(name), InvestorListing.organization.ilike(name))
        )
    )).scalars().first()


async def process_queue_item(db, item: ListingQueue) -> dict:
    url = item.raw_data.get("url", "")
    extracted = await scrape_structured(url, DISCOVERY_SCHEMA, EXTRACTION_PROMPT)

    if not extracted or _is_empty(extracted.get("name")):
        item.status = "pending"  # leave for manual review -- not a real investor page
        return {"url": url, "status": "unusable", "promoted": False}

    name = extracted["name"].strip()
    existing = await _find_existing_by_name(db, name)
    if existing:
        item.status = "approved"  # already have this one; queue entry is done either way
        item.raw_data = {**item.raw_data, "resolved_existing_id": str(existing.id)}
        return {"url": url, "status": "duplicate", "promoted": False}

    geography = extracted.get("geography_focus") or ["Unspecified"]
    listing = InvestorListing(
        name=name,
        organization=name,
        website=url,
        category=extracted.get("category") or "vcs",
        description=extracted.get("description") or "",
        amount_display=extracted.get("amount_display") or "",
        stage_focus=extracted.get("stage_focus") or [],
        sector_focus_json=extracted.get("sector_focus_json") or [],
        geography_focus=geography,
        founder_type_focus=["for_profit"],
        contact_email=extracted.get("contact_email") or "",
        linkedin_url=extracted.get("linkedin_url") or "",
        application_url=extracted.get("application_url") or None,
        is_rolling=bool(extracted.get("is_rolling")),
        is_impact=bool(extracted.get("is_impact")),
        ai_verified=True,
        status="open",
    )
    db.add(listing)
    item.status = "approved"
    return {"url": url, "status": "ok", "promoted": True, "name": name}


async def run_investor_enrichment(batch_size: int = 50) -> dict:
    async with AsyncSessionLocal() as db:
        job = ScrapeJob(source="investor_enrichment", status="running")
        db.add(job)
        await db.flush()
        await db.commit()

        pending = (await db.execute(
            select(ListingQueue).where(
                ListingQueue.status == "pending",
                # ListingQueue is shared with cron_event_discovery.py -- exclude event
                # rows (explicitly tagged) while still picking up legacy untagged rows,
                # which predate this field and are all investor candidates.
                or_(
                    ListingQueue.raw_data["queue_type"].astext != "event",
                    ListingQueue.raw_data["queue_type"].astext.is_(None),
                ),
            ).limit(batch_size)
        )).scalars().all()

        results = []
        for item in pending:
            try:
                # scrape_structured has its own 60s httpx timeout, but a hung DB
                # await (no statement_timeout on this connection) has no such
                # ceiling on its own -- wrap the whole per-item unit of work so one
                # bad item can't silently freeze the entire batch forever.
                result = await asyncio.wait_for(process_queue_item(db, item), timeout=90.0)
            except asyncio.TimeoutError:
                logger.error(f"[cron_investor_enrichment] {item.raw_data.get('url')} timed out after 90s")
                result = {"url": item.raw_data.get("url", ""), "status": "timeout", "promoted": False}
                await db.rollback()
            except Exception as e:
                logger.error(f"[cron_investor_enrichment] {item.raw_data.get('url')} failed: {e}", exc_info=True)
                result = {"url": item.raw_data.get("url", ""), "status": "error", "promoted": False}
                await db.rollback()
            results.append(result)
            await db.commit()
            job.items_found = sum(1 for r in results if r.get("promoted"))
            await db.commit()

        job.status = "completed"
        await db.commit()

    promoted = sum(1 for r in results if r.get("promoted"))
    logger.info(f"[cron_investor_enrichment] Done -- {promoted} promoted / {len(results)} processed")
    return {"job_id": str(job.id), "processed": len(results), "promoted": promoted, "results": results}
