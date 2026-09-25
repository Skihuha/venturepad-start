"""
Founder Events Enrichment — Phase B of the Firecrawl events overhaul.

Pulls pending event-type ListingQueue rows (queued by cron_event_discovery.py),
fetches each event's own detail page via Firecrawl, extracts full structured
details (real date, description, venue, speakers, etc.), and promotes only the
ones that are genuinely founder/fundraising-relevant into NetworkingEvent --
Luma and Mookh host all kinds of events, not just startup ones (verified directly:
Mookh's calendar is ~93 events, almost all social/entertainment, not founder-related).
"""
import asyncio
import logging
from datetime import date as _date, datetime

from sqlalchemy import or_
from sqlalchemy.future import select

from app.database import AsyncSessionLocal
from app.models.listings import ListingQueue, ScrapeJob
from app.models.networking_event import NetworkingEvent
from app.services.firecrawl_service import scrape_structured

logger = logging.getLogger(__name__)

EVENT_DETAIL_SCHEMA = {
    "type": "object",
    "properties": {
        "name": {"type": "string"},
        "is_founder_relevant": {
            "type": "boolean",
            "description": "true only if this event is genuinely about startups, fundraising, founders, investors, VC/angel networking, pitch/demo days, or the tech/venture ecosystem. false for general social, entertainment, sport, food, music, or hobby events -- even if hosted on the same platform.",
        },
        "category": {"type": "string", "enum": ["mixer", "pitch", "panel", "demo-day", "conference", "workshop"], "description": "Best-fit category for this event"},
        "event_date": {"type": "string", "description": "The event's start date in YYYY-MM-DD format, as stated on the page"},
        "event_end_date": {"type": "string", "description": "The event's end date in YYYY-MM-DD format, if it's a multi-day event, else omit"},
        "registration_deadline": {"type": "string", "description": "RSVP/application deadline in YYYY-MM-DD format, if stated and different from the event date itself"},
        "description": {"type": "string", "description": "A full, specific description of what this event is, who it's for, and what happens there -- 3-6 sentences, not a one-liner"},
        "location": {"type": "string", "description": "City/country, e.g. 'Nairobi, Kenya'"},
        "venue": {"type": "string", "description": "Specific venue name/address, if stated"},
        "is_virtual": {"type": "boolean"},
        "organizer": {"type": "string"},
        "speakers": {
            "type": "array",
            "items": {"type": "object", "properties": {"name": {"type": "string"}, "title": {"type": "string"}}},
            "description": "Named speakers/panelists/hosts, if listed on the page",
        },
        "key_investors": {"type": "string", "description": "Comma-separated investors/VCs explicitly named as attending or hosting, if any"},
        "price_display": {"type": "string", "description": "e.g. 'Free', '$25', 'Members only'"},
    },
    "required": ["name", "is_founder_relevant"],
}

def _build_event_detail_prompt() -> str:
    # Verified live this was necessary: a real Luma page whose displayed date had no
    # explicit year came back as event_date=2023-08-28 (three years stale) with no
    # "today" anchor to reason from -- silently vanishing from the ranked list since
    # GET /networking-events excludes anything before today.
    today_str = _date.today().isoformat()
    return (
        f"Today's date is {today_str}. Extract full details about this event from its "
        "page. Be strict about is_founder_relevant: only true for events genuinely about "
        "startups, fundraising, founders, investors, or the venture/tech ecosystem -- a "
        "concert, food event, sports meetup, or general social hosted on the same platform "
        "is false. Extract dates in YYYY-MM-DD format only when the page states a real "
        "calendar date; do not guess a date from relative text like 'next Tuesday'. If the "
        "page shows a date without an explicit year (e.g. 'Thursday, August 28'), assume "
        "the nearest occurrence of that month/day that is on or after today's date, not a "
        "past year. Extract only what the page actually states elsewhere too -- omit a "
        "field rather than fabricate a plausible-sounding value."
    )


def _parse_date(value) -> "_date | None":
    if not value or not isinstance(value, str):
        return None
    try:
        return datetime.strptime(value.strip(), "%Y-%m-%d").date()
    except ValueError:
        return None


async def process_queue_item(db, item: ListingQueue) -> dict:
    url = item.raw_data.get("url", "")
    extracted = await scrape_structured(url, EVENT_DETAIL_SCHEMA, _build_event_detail_prompt())

    if not extracted or not extracted.get("name"):
        # Genuinely broken (404, malformed URL, non-event content) -- verified live
        # that a real fraction of Mookh's list-extraction picks up placeholder/asset
        # URLs (even a raw .jpg once). Reject outright rather than leaving "pending":
        # a static broken page won't resolve differently on a future retry, and
        # leaving it pending would mean re-billing Firecrawl for it on every run.
        item.status = "rejected"
        return {"url": url, "status": "unusable", "promoted": False}

    if not extracted.get("is_founder_relevant"):
        item.status = "rejected"  # real event, just not founder-relevant -- not junk, just out of scope
        return {"url": url, "name": extracted.get("name"), "status": "not_relevant", "promoted": False}

    event_date = _parse_date(extracted.get("event_date"))
    if not event_date:
        item.status = "pending"  # relevant but no resolvable date -- leave for manual review, don't guess
        return {"url": url, "name": extracted.get("name"), "status": "no_date", "promoted": False}

    existing = (await db.execute(select(NetworkingEvent).where(NetworkingEvent.link == url))).scalars().first()
    if existing:
        item.status = "approved"
        return {"url": url, "name": extracted.get("name"), "status": "duplicate", "promoted": False}

    event = NetworkingEvent(
        title=extracted["name"].strip(),
        date_time=extracted.get("event_date") or "TBD",
        location=extracted.get("location") or "Unspecified",
        key_investors=extracted.get("key_investors") or None,
        link=url,
        tips=None,
        category=extracted.get("category") or "mixer",
        confirmed_attendees=None,
        is_active=True,
        event_date=event_date,
        event_end_date=_parse_date(extracted.get("event_end_date")),
        registration_deadline=_parse_date(extracted.get("registration_deadline")),
        description=extracted.get("description") or None,
        venue=extracted.get("venue") or None,
        is_virtual=bool(extracted.get("is_virtual")),
        organizer=extracted.get("organizer") or None,
        speakers=extracted.get("speakers") or [],
        price_display=extracted.get("price_display") or None,
        source_platform=item.raw_data.get("source_platform"),
    )
    db.add(event)
    item.status = "approved"
    return {"url": url, "name": extracted["name"], "status": "ok", "promoted": True}


async def run_event_enrichment(batch_size: int = 50) -> dict:
    async with AsyncSessionLocal() as db:
        job = ScrapeJob(source="event_enrichment", status="running")
        db.add(job)
        await db.flush()
        await db.commit()

        pending = (await db.execute(
            select(ListingQueue).where(
                ListingQueue.status == "pending",
                ListingQueue.raw_data["queue_type"].astext == "event",
            ).limit(batch_size)
        )).scalars().all()

        results = []
        for item in pending:
            try:
                result = await asyncio.wait_for(process_queue_item(db, item), timeout=90.0)
            except asyncio.TimeoutError:
                logger.error(f"[cron_event_enrichment] {item.raw_data.get('url')} timed out after 90s")
                result = {"url": item.raw_data.get("url", ""), "status": "timeout", "promoted": False}
                await db.rollback()
            except Exception as e:
                logger.error(f"[cron_event_enrichment] {item.raw_data.get('url')} failed: {e}", exc_info=True)
                result = {"url": item.raw_data.get("url", ""), "status": "error", "promoted": False}
                await db.rollback()
            results.append(result)
            await db.commit()
            job.items_found = sum(1 for r in results if r.get("promoted"))
            await db.commit()

        job.status = "completed"
        await db.commit()

    promoted = sum(1 for r in results if r.get("promoted"))
    logger.info(f"[cron_event_enrichment] Done -- {promoted} promoted / {len(results)} processed")
    return {"job_id": str(job.id), "processed": len(results), "promoted": promoted, "results": results}
