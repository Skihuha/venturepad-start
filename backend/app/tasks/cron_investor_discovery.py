"""
Investor Discovery — Phase A of the ~1,000-investor scale-up (Firecrawl /map).

Cheap URL discovery across free, non-paywalled directory sites. Does NOT write to
InvestorListing directly -- queues candidate URLs into ListingQueue (pending) for
cron_investor_enrichment.py (Phase B) to fetch and structure. Uses ScrapeJob to
track each source's run.

Sources are deliberately conservative: briter.co and investorlist.com's bulk "lists"
are paid products (verified directly before writing this, not assumed) and are NOT
scraped here. Only genuinely free, publicly reachable pages are included.
"""
import logging
from urllib.parse import urlparse

from sqlalchemy.future import select

from app.database import AsyncSessionLocal
from app.models.listings import InvestorListing, ListingQueue, ScrapeJob
from app.services.firecrawl_service import map_urls

logger = logging.getLogger(__name__)


def _investorlist_filter(link: dict) -> bool:
    return "/investor/" in link["url"]


def _vc4a_filter(link: dict) -> bool:
    url = link["url"]
    path = urlparse(url).path.strip("/")
    if not path or "/" in path:
        # Root-level org slugs only (e.g. vc4a.com/greenhouse-capital) --
        # excludes /ventures/*, /investors, /venture-finance-in-africa/*, etc.
        return False
    if path in ("investors", "ventures", "about", "blog", "login", "signup"):
        return False
    return True


DIRECTORY_SOURCES = [
    {"name": "InvestorList", "map_url": "https://investorlist.com", "filter": _investorlist_filter},
    {"name": "VC4A", "map_url": "https://vc4a.com", "filter": _vc4a_filter},
]


async def _existing_urls(db) -> set:
    listing_urls = (await db.execute(select(InvestorListing.website))).scalars().all()
    queue_urls = (await db.execute(
        select(ListingQueue.raw_data["url"].astext)
    )).scalars().all()
    return {u for u in listing_urls if u} | {u for u in queue_urls if u}


async def run_investor_discovery() -> list:
    results = []
    async with AsyncSessionLocal() as db:
        known_urls = await _existing_urls(db)

        for source in DIRECTORY_SOURCES:
            job = ScrapeJob(source=source["name"], status="running")
            db.add(job)
            await db.flush()

            try:
                links = await map_urls(source["map_url"], limit=5000)
                candidates = [l for l in links if source["filter"](l)]

                queued = 0
                for link in candidates:
                    url = link["url"]
                    if url in known_urls:
                        continue
                    db.add(ListingQueue(
                        raw_data={
                            "queue_type": "investor",
                            "url": url,
                            "name_guess": link.get("title") or "",
                            "description_guess": link.get("description") or "",
                            "source": source["name"],
                        },
                        status="pending",
                    ))
                    known_urls.add(url)
                    queued += 1

                job.status = "completed"
                job.items_found = queued
                await db.commit()
                logger.info(f"[cron_investor_discovery] {source['name']}: +{queued} queued ({len(candidates)} candidates, {len(links)} total mapped)")
                results.append({"source": source["name"], "status": "ok", "queued": queued, "candidates": len(candidates)})
            except Exception as e:
                job.status = "failed"
                await db.commit()
                logger.error(f"[cron_investor_discovery] {source['name']} failed: {e}", exc_info=True)
                results.append({"source": source["name"], "status": "error", "queued": 0, "candidates": 0})

    total_queued = sum(r["queued"] for r in results)
    logger.info(f"[cron_investor_discovery] Done -- {total_queued} new candidates queued across {len(results)} sources")
    return results
