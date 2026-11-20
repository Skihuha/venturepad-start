"""
Canonical Intelligence Network cron — Phase P2 automated discovery pipeline.

Runs on a schedule (registered in scheduler.py) to:
  1. Discover new investor org mentions from configured sources (news APIs, Crunchbase-compat feeds)
  2. Write every discovery through the ingestion gateway (automated_pipeline path)
  3. Enrich existing InvestorOrg rows with fresh data from web
  4. Update InvestorCoverageLedger freshness timestamps

Design constraints (Data Population Plan §0):
  - Facts are not guessed. Unknown is NULL.
  - Every write goes through ingestion_gateway.upsert_* only.
  - Locked fields are never touched.
  - Idempotent — re-running produces no duplicates.
  - Public, lawful data only.
  - Cheap first: does not fetch pages on every run; respects per-source cooldowns.
"""
from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Source registry (extend this list to add new discovery sources)
# ---------------------------------------------------------------------------

# Each entry: {id, name, url, min_interval_hours}
DISCOVERY_SOURCES: List[Dict[str, Any]] = [
    {
        "id": "africa_roundups_techcrunch",
        "name": "TechCrunch Africa tag",
        "url": "https://techcrunch.com/tag/africa/",
        "type": "html_scrape",
        "min_interval_hours": 24,
    },
    {
        "id": "africa_roundups_disrupt",
        "name": "Disrupt Africa news feed",
        "url": "https://disrupt-africa.com/feed/",
        "type": "rss",
        "min_interval_hours": 24,
    },
    {
        "id": "africa_roundups_weetracker",
        "name": "Weetracker deals feed",
        "url": "https://weetracker.com/feed/",
        "type": "rss",
        "min_interval_hours": 48,
    },
    {
        "id": "africa_roundups_briter",
        "name": "Briter Bridges reports",
        "url": "https://briterbridges.com/",
        "type": "html_scrape",
        "min_interval_hours": 168,  # weekly
    },
]


# ---------------------------------------------------------------------------
# Cooldown check
# ---------------------------------------------------------------------------

# In-memory cooldown registry (resets on restart — that's fine for now)
_last_run: Dict[str, datetime] = {}


def _should_run(source_id: str, min_interval_hours: float) -> bool:
    """Return True if the source hasn't been fetched within its cooldown window."""
    last = _last_run.get(source_id)
    if last is None:
        return True
    elapsed = (datetime.now(timezone.utc) - last).total_seconds() / 3600
    return elapsed >= min_interval_hours


def _mark_run(source_id: str) -> None:
    _last_run[source_id] = datetime.now(timezone.utc)


# ---------------------------------------------------------------------------
# Discovery stub (Phase P2 — real fetchers are Phase P3)
# ---------------------------------------------------------------------------

async def _fetch_source_items(source: Dict[str, Any]) -> List[Dict[str, Any]]:
    """
    Fetch raw items from a discovery source.

    Phase P2 stub: returns empty list.
    Phase P3: implement RSS parsing, HTML scraping, API calls here.
    Every item must have:
      {investor_name, source_url, raw_text, hq_country_iso2 (optional),
       website_url (optional), org_type (optional)}
    """
    logger.debug("[cron_canonical] Stub fetch for source: %s", source["id"])
    return []


# ---------------------------------------------------------------------------
# Enrichment
# ---------------------------------------------------------------------------

async def _enrich_investor_org(org_id: Any, session: Any) -> None:
    """
    Phase P3 stub: fetch fresh data for a known InvestorOrg from public web
    and push through the gateway.
    Currently a no-op placeholder.
    """
    pass


# ---------------------------------------------------------------------------
# Coverage ledger update
# ---------------------------------------------------------------------------

async def _update_coverage_ledger(session: Any) -> int:
    """
    Refresh the InvestorCoverageLedger.last_checked_at timestamps
    for any orgs that have been updated since the last run.

    Returns count of rows refreshed.
    Currently a stub — real implementation in Phase P3.
    """
    return 0


# ---------------------------------------------------------------------------
# Main cron entry point
# ---------------------------------------------------------------------------

async def run_canonical_discovery_cron() -> None:
    """
    Entry point for the canonical discovery pipeline.
    Registered in scheduler.py as 'canonical_discovery_daily'.
    """
    from app.database import AsyncSessionLocal
    from app.services.ingestion_gateway import PATH_AUTOMATED_PIPELINE, upsert_investor_org

    logger.info("[cron_canonical] Starting canonical discovery run")
    total_discovered = 0
    total_written = 0

    async with AsyncSessionLocal() as session:
        for source in DISCOVERY_SOURCES:
            source_id = source["id"]
            if not _should_run(source_id, source["min_interval_hours"]):
                logger.debug("[cron_canonical] Skipping %s (cooldown)", source_id)
                continue

            try:
                items = await _fetch_source_items(source)
                _mark_run(source_id)
                total_discovered += len(items)

                for item in items:
                    investor_name = item.get("investor_name", "").strip()
                    if not investor_name:
                        continue
                    result = await upsert_investor_org(
                        session,
                        canonical_name=investor_name,
                        hq_country=item.get("hq_country") or item.get("hq_country_iso2"),
                        website=item.get("website") or item.get("website_url"),
                        org_type=item.get("org_type"),
                        source_url=item["source_url"],
                        raw_text=item["raw_text"],
                        entry_path=PATH_AUTOMATED_PIPELINE,
                        actor="cron_canonical_discovery",
                    )
                    if result.written_fields or result.created:
                        total_written += 1

            except Exception as exc:
                logger.warning("[cron_canonical] Source %s failed: %s", source_id, exc)
                continue

        await _update_coverage_ledger(session)
        await session.commit()

    logger.info(
        "[cron_canonical] Discovery complete: %d items discovered, %d written",
        total_discovered,
        total_written,
    )
