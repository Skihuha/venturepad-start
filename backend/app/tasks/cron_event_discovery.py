"""
Founder Events Discovery — Phase A of the Firecrawl events overhaul.

Unlike investor discovery (Firecrawl /map over a domain's sitemap), Luma and Mookh's
real event listings are JS-rendered and barely visible to /map (verified directly
before writing this: /map on luma.com/nairobi and mookh.com/calendar returned almost
nothing useful). Instead this does a rendered LIST scrape of each city/calendar page
with a schema asking for the array of events shown -- Firecrawl's scrape renders the
page fully, so the live listing comes back correctly.

Does NOT write to NetworkingEvent directly -- queues candidates into ListingQueue for
cron_event_enrichment.py (Phase B) to fetch full details from each event's own page
and apply the founder-relevance filter (Luma/Mookh host all kinds of events, not just
startup ones).
"""
import logging

from sqlalchemy.future import select

from app.database import AsyncSessionLocal
from app.models.listings import ListingQueue, ScrapeJob
from app.models.networking_event import NetworkingEvent
from app.services.firecrawl_service import scrape_structured

logger = logging.getLogger(__name__)

# Verified individually (scrape_structured against each URL) before being trusted,
# same discipline as the investor source list -- more get added the same way.
EVENT_SOURCES = [
    {"name": "LumaNairobi", "url": "https://luma.com/nairobi", "platform": "luma"},
    {"name": "MookhCalendar", "url": "https://mookh.com/calendar", "platform": "mookh"},
]

EVENT_LIST_SCHEMA = {
    "type": "object",
    "properties": {
        "events": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "name": {"type": "string"},
                    "url": {"type": "string", "description": "The event's own detail-page URL"},
                    "date_text": {"type": "string", "description": "Whatever date/time text is displayed for this event on the listing"},
                },
            },
        },
    },
}

EVENT_LIST_PROMPT = (
    "Extract every individual event listed on this page -- each event's name, its own "
    "detail-page URL (not the listing page itself), and whatever date/time text is shown "
    "for it. Include all events shown, not just the first few."
)


async def _existing_urls(db) -> set:
    listing_urls = (await db.execute(select(NetworkingEvent.link))).scalars().all()
    queue_urls = (await db.execute(select(ListingQueue.raw_data["url"].astext))).scalars().all()
    return {u for u in listing_urls if u} | {u for u in queue_urls if u}


async def run_event_discovery() -> list:
    results = []
    async with AsyncSessionLocal() as db:
        known_urls = await _existing_urls(db)

        for source in EVENT_SOURCES:
            job = ScrapeJob(source=source["name"], status="running")
            db.add(job)
            await db.flush()

            try:
                extracted = await scrape_structured(source["url"], EVENT_LIST_SCHEMA, EVENT_LIST_PROMPT)
                events = (extracted or {}).get("events", [])

                queued = 0
                for ev in events:
                    url = (ev.get("url") or "").strip()
                    name = (ev.get("name") or "").strip()
                    if not url or not name or url in known_urls:
                        continue
                    db.add(ListingQueue(
                        raw_data={
                            "queue_type": "event",
                            "url": url,
                            "name_guess": name,
                            "date_text_guess": ev.get("date_text") or "",
                            "source_platform": source["platform"],
                        },
                        status="pending",
                    ))
                    known_urls.add(url)
                    queued += 1

                job.status = "completed"
                job.items_found = queued
                await db.commit()
                logger.info(f"[cron_event_discovery] {source['name']}: +{queued} queued ({len(events)} total on page)")
                results.append({"source": source["name"], "status": "ok", "queued": queued, "on_page": len(events)})
            except Exception as e:
                job.status = "failed"
                await db.commit()
                logger.error(f"[cron_event_discovery] {source['name']} failed: {e}", exc_info=True)
                results.append({"source": source["name"], "status": "error", "queued": 0, "on_page": 0})

    total_queued = sum(r["queued"] for r in results)
    logger.info(f"[cron_event_discovery] Done -- {total_queued} new candidates queued across {len(results)} sources")
    return results
