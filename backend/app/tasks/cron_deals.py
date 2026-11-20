"""
Deals Ingestion Cron — Market Intelligence "Recent Investments" + "Market Reports" feeds.

Fetches funding-announcement RSS from free public African tech news sources
(paginating back through the current calendar year), structures each entry via
LLM extraction into one of:
  - a specific funding deal  -> Company + Deal + companion Article (category="funding")
  - a general fundraising-relevant report (roundups, trend pieces, analysis
    that isn't tied to one company's raise) -> Article only (category="funding",
    no deal_id), so it still surfaces in Market Reports / the Ecosystem Feed
  - neither -> skipped

Mirrors the existing cron_articles.py/cron_investors.py shape: fetch/generate ->
dedup -> direct insert. No admin-review queue (matches house convention — none
of the existing content crons use one either).
"""

import asyncio
import json
import logging
from datetime import datetime, date, timedelta
from email.utils import parsedate_to_datetime
from typing import Optional

import httpx
from bs4 import BeautifulSoup
from sqlalchemy.future import select

from app.database import AsyncSessionLocal
from app.models.market_intel import Company, Deal
from app.models.articles import Article
from app.models.listings import InvestorListing
from app.services.llm_service import llm_service

logger = logging.getLogger(__name__)

_UA_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36",
    "Accept": "application/rss+xml, application/xml, text/xml, */*",
}

# Free, no-auth RSS feeds covering African funding/tech news, VC-firm blogs, and
# free editorial (not paid database) coverage from global aggregators.
# `paginate`: whether to walk back through ?paged=N to backfill the current year
# (only worth it for feeds that actually have deep, funding-tagged history —
# verified by hand; disrupt-africa's archive has large gaps so it's single-page only).
# `always_extract`: skip the cheap keyword pre-filter — the feed is already
# editorially tagged "funding", so every entry is worth an LLM call.
# `africa_filter`: this source isn't Africa-specific (global/Nigeria-business-general),
# so also require an Africa/country-name match before spending an LLM call on it.
DEAL_NEWS_SOURCES = [
    {"base_url": "https://techcabal.com/tag/funding/feed/", "source_name": "techcabal.com", "paginate": True, "always_extract": True},
    {"base_url": "https://www.launchbaseafrica.com/feed/", "source_name": "launchbaseafrica.com", "paginate": True, "always_extract": False},
    {"base_url": "https://benjamindada.com/feed/", "source_name": "benjamindada.com", "paginate": True, "always_extract": False},
    {"base_url": "https://weetracker.com/feed/", "source_name": "weetracker.com", "paginate": True, "always_extract": False},
    # NOTE: ventureburn.com was tried and removed — it's a global tech-funding site,
    # not Africa-specific (100% of what it contributed, 42/42 companies, was
    # non-African: Commonwealth Fusion Systems, K2 Space, Xsight Labs, etc). Its
    # deals/companies were deleted from the DB. Re-add only with africa_filter=True
    # and re-verify actual yield before trusting it again.
    {"base_url": "https://disrupt-africa.com/feed/", "source_name": "disrupt-africa.com", "paginate": False, "always_extract": False},
    {"base_url": "https://techbuild.africa/feed/", "source_name": "techbuild.africa", "paginate": True, "always_extract": False},
    {"base_url": "https://www.itnewsafrica.com/feed/", "source_name": "itnewsafrica.com", "paginate": True, "always_extract": False},
    {"base_url": "https://nairametrics.com/feed/", "source_name": "nairametrics.com", "paginate": True, "always_extract": False, "africa_filter": True},
    {"base_url": "https://novastarventures.com/feed/", "source_name": "novastarventures.com", "paginate": False, "always_extract": True},
    # Free Crunchbase News editorial (crunchbase.com/news) — not the paid Crunchbase
    # database/API. Global coverage, so it needs the Africa filter.
    {"base_url": "https://news.crunchbase.com/feed/", "source_name": "news.crunchbase.com", "paginate": True, "always_extract": False, "africa_filter": True},
]

FUNDING_KEYWORDS = [
    "raises", "raised", "funding", "seed round", "series a", "series b", "series c",
    "pre-seed", "investment", "secures", "closes round", "million", "grant",
]

EVENT_KEYWORDS = [
    "conference", "summit", "demo day", "pitch competition", "pitch night", "hackathon",
    "mixer", "meetup", "applications open", "registration", "call for applications",
    "accelerator cohort", "startup competition", "founders week",
]

AFRICA_KEYWORDS = [
    "africa", "african", "nigeria", "nigerian", "kenya", "kenyan", "ghana", "ghanaian",
    "egypt", "egyptian", "south africa", "rwanda", "rwandan", "uganda", "ugandan",
    "senegal", "ivory coast", "morocco", "moroccan", "tanzania", "tanzanian",
    "ethiopia", "ethiopian", "lagos", "nairobi", "cairo", "accra", "cape town",
    "francophone africa", "sub-saharan",
]


def _looks_africa_relevant(entry: dict) -> bool:
    text = f"{entry['title']} {entry['description']}".lower()
    return any(kw in text for kw in AFRICA_KEYWORDS)

MAX_PAGES_PER_SOURCE = 12  # hard cap so a misbehaving/dense feed can't loop forever
CLASSIFY_CONCURRENCY = 2   # concurrent LLM classification calls — kept conservative to prevent 429 quota exhaustion


def _format_amount(amount_usd: Optional[float]) -> str:
    if not amount_usd:
        return "Undisclosed"
    if amount_usd >= 1_000_000:
        return f"${amount_usd / 1_000_000:,.1f}M".replace(".0M", "M")
    if amount_usd >= 1_000:
        return f"${amount_usd / 1_000:,.0f}K"
    return f"${amount_usd:,.0f}"


EXTRACTION_PROMPT = """Classify and extract from this news article text. Return ONLY valid JSON, one of these four shapes:

1. If this is a SPECIFIC company's funding announcement (a named startup raising a round):
{{
    "kind": "deal",
    "company_name": "Exact company name",
    "company_description": "One sentence describing what the company does",
    "sectors": ["Fintech", "Agritech"],
    "operating_countries": ["Kenya", "Nigeria"],
    "business_model": "B2B" | "B2C" | "B2B2C" | null,
    "amount_usd": 5500000 or null (numeric, null if undisclosed),
    "stage": "Pre-Seed" | "Seed" | "Series A" | "Series B" | "Grant" | "Undisclosed",
    "instrument": "SAFE" | "Convertible Note" | "Priced Equity" | "Venture Debt" | "Grant" | "Undisclosed",
    "date_announced": "YYYY-MM-DD" (best guess from the article, use today if unclear),
    "investor_names": ["Accel", "Fireside Ventures"]
}}

2. If this is fundraising-relevant but NOT a single company's deal (a funding roundup, market/VC trend
   report, "state of African funding" analysis, investor survey, etc — still useful to founders tracking
   the funding market, just not a structured deal record):
{{"kind": "market_report", "headline": "...", "summary": "One-sentence summary of what this report covers"}}

3. If this article announces or previews an upcoming CONFERENCE, DEMO DAY, PITCH COMPETITION,
   HACKATHON, or FOUNDER/INVESTOR MIXER with an actual date and location (not a past recap):
{{
    "kind": "event",
    "title": "Event name",
    "date_time": "Best-guess human-readable date/time, e.g. 'September 12, 2026'",
    "location": "City, Country or venue if known",
    "category": "mixer" | "pitch" | "panel" | "demo-day",
    "key_investors": "Comma-separated notable investors/speakers mentioned, or null"
}}

4. If this article has nothing to do with startup funding/investment/events (personnel news, product
   reviews, unrelated tech stories, opinion pieces with no funding data, past-tense event recaps):
{{"kind": "irrelevant"}}

Article text:
{text}
"""


async def _fetch_feed_page(url: str) -> list:
    """Fetch and parse a single RSS page, returning [{title, link, description, pub_date}]."""
    entries = []
    try:
        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
            resp = await client.get(url, headers=_UA_HEADERS)
            resp.raise_for_status()
        soup = BeautifulSoup(resp.text, "xml")
        for item in soup.find_all("item"):
            title = item.find("title").get_text(strip=True) if item.find("title") else ""
            link = item.find("link").get_text(strip=True) if item.find("link") else ""
            desc_tag = item.find("description") or item.find("content:encoded")
            description = desc_tag.get_text(strip=True) if desc_tag else ""
            pub_tag = item.find("pubDate")
            pub_date = None
            if pub_tag:
                try:
                    pub_date = parsedate_to_datetime(pub_tag.get_text(strip=True))
                except (TypeError, ValueError):
                    pub_date = None
            entries.append({"title": title, "link": link, "description": description, "pub_date": pub_date})
    except Exception as e:
        logger.error(f"[cron_deals] Failed to fetch feed page {url}: {e}")
    return entries


async def fetch_year_entries(source: dict, year_cutoff: date) -> list:
    """Fetch a feed's entries, paginating back through ?paged=N until we cross year_cutoff
    (or hit MAX_PAGES_PER_SOURCE / an empty page). Non-paginating sources return page 1 only.
    """
    base_url = source["base_url"]
    all_entries = await _fetch_feed_page(base_url)

    if source.get("paginate"):
        page = 2
        while page <= MAX_PAGES_PER_SOURCE:
            page_entries = await _fetch_feed_page(f"{base_url}?paged={page}")
            if not page_entries:
                break
            all_entries.extend(page_entries)
            oldest = page_entries[-1].get("pub_date")
            if oldest and oldest.date() < year_cutoff:
                break
            page += 1

    # Drop anything older than the cutoff — applies to single-page sources too, since a
    # feed can serve stale/cached content outside the window we're backfilling.
    return [e for e in all_entries if not e.get("pub_date") or e["pub_date"].date() >= year_cutoff]


def _looks_like_funding_news(entry: dict) -> bool:
    text = f"{entry['title']} {entry['description']}".lower()
    return any(kw in text for kw in FUNDING_KEYWORDS)


def _looks_relevant(entry: dict) -> bool:
    """Funding OR event signal — the classifier decides which, this just gates the LLM call."""
    text = f"{entry['title']} {entry['description']}".lower()
    return any(kw in text for kw in FUNDING_KEYWORDS) or any(kw in text for kw in EVENT_KEYWORDS)


async def classify_entry(entry: dict) -> dict:
    """LLM-classify a news entry as a deal / market report / irrelevant."""
    raw_text = BeautifulSoup(entry["description"], "html.parser").get_text(separator=" ", strip=True)[:2500]
    prompt = EXTRACTION_PROMPT.format(text=f"{entry['title']}\n\n{raw_text}")

    # Use the fallback chain (Claude -> Haiku -> Gemini -> Groq -> DeepSeek) rather than
    # pinning to Gemini directly — extraction needs a provider that's actually
    # configured, and Claude is the primary/most reliably available provider here.
    response = await llm_service.generate_with_fallback(
        messages=[{"role": "user", "content": prompt}],
        temperature=0.1,
    )
    clean = response.strip()
    if "```json" in clean:
        clean = clean.split("```json")[1].split("```")[0].strip()
    elif "```" in clean:
        clean = clean.split("```")[1].strip()

    try:
        return json.loads(clean)
    except json.JSONDecodeError:
        # Model sometimes wraps the JSON in prose despite instructions — fall back to
        # extracting the outermost {...} block before giving up on this entry.
        start, end = clean.find("{"), clean.rfind("}")
        if start != -1 and end != -1 and end > start:
            try:
                return json.loads(clean[start:end + 1])
            except json.JSONDecodeError:
                pass
        logger.info(f"[cron_deals] Non-JSON classification for '{entry['title'][:60]}' — treating as irrelevant.")
        return {"kind": "irrelevant"}


async def _match_investor_listing_ids(db, investor_names: list) -> list:
    if not investor_names:
        return []
    result = await db.execute(select(InvestorListing.id, InvestorListing.name))
    all_investors = result.all()
    matched = []
    for name in investor_names:
        name_lower = name.lower().strip()
        for inv_id, inv_name in all_investors:
            if inv_name and (name_lower == inv_name.lower() or name_lower in inv_name.lower() or inv_name.lower() in name_lower):
                matched.append(str(inv_id))
                break
    return matched


RECONCILIATION_WINDOW_DAYS = 14  # a second outlet covering the same raise usually publishes within ~2 weeks


async def add_deal(db, data: dict, entry: dict, source_url: str, source_name: str) -> str:
    """Lookup-or-create Company, insert Deal, insert companion Article.

    Cross-source reconciliation: if another source already covered this same company's
    raise within RECONCILIATION_WINDOW_DAYS, merge into that deal instead of creating a
    duplicate — preferring whichever source discloses an amount, and recording every
    corroborating source. This is the "second opinion on undisclosed funding" mechanism.

    Returns "created" | "merged" | "skipped" (no company name / true duplicate).
    """
    company_name = (data.get("company_name") or "").strip()
    if not company_name:
        return "skipped"

    company_result = await db.execute(
        select(Company).where(Company.name.ilike(company_name))
    )
    company = company_result.scalars().first()

    llm_date = None
    try:
        llm_date = datetime.strptime(data.get("date_announced", ""), "%Y-%m-%d").date()
    except (ValueError, TypeError):
        pass

    pub_date = entry.get("pub_date")
    pub_date_only = pub_date.date() if pub_date else None

    # The LLM sometimes latches onto an unrelated date mentioned in the article body
    # (e.g. "since its 2024 seed round") instead of the actual announcement date. The
    # RSS pub_date is verified ground truth and deal articles publish within days of
    # the event, so treat a large gap as a sign the LLM's date is wrong, not real news
    # from that far back.
    if llm_date and pub_date_only and abs((llm_date - pub_date_only).days) > 45:
        date_announced = pub_date_only
    elif llm_date:
        date_announced = llm_date
    elif pub_date_only:
        date_announced = pub_date_only
    else:
        date_announced = date.today()

    amount_usd = data.get("amount_usd")
    investor_names = data.get("investor_names", []) or []

    if company:
        # Cross-source reconciliation: same company, raise announced within the window —
        # treat as the same deal covered by a second outlet, not a new one.
        window_start = date_announced - timedelta(days=RECONCILIATION_WINDOW_DAYS)
        window_end = date_announced + timedelta(days=RECONCILIATION_WINDOW_DAYS)
        existing_deal = (await db.execute(
            select(Deal).where(
                Deal.company_id == company.id,
                Deal.date_announced >= window_start,
                Deal.date_announced <= window_end,
            )
        )).scalars().first()

        if existing_deal:
            # Already have this same URL as a source? Nothing new to merge.
            already_sourced = source_url == existing_deal.source_url or any(
                s.get("source_url") == source_url for s in (existing_deal.corroborating_sources or [])
            )
            if already_sourced:
                return "skipped"

            corroborating = list(existing_deal.corroborating_sources or [])
            corroborating.append({
                "source_url": source_url,
                "source_name": source_name,
                "amount_usd": amount_usd,
                "found_at": datetime.utcnow().isoformat(),
            })
            existing_deal.corroborating_sources = corroborating

            # Prefer a disclosed amount over "Undisclosed" if this source has one we didn't.
            if existing_deal.amount_usd is None and amount_usd:
                if company.total_funding_usd:
                    company.total_funding_usd = company.total_funding_usd + amount_usd
                existing_deal.amount_usd = amount_usd
                existing_deal.amount_display = _format_amount(amount_usd)
            if (existing_deal.instrument in (None, "Undisclosed")) and data.get("instrument") not in (None, "Undisclosed"):
                existing_deal.instrument = data["instrument"]
            if (existing_deal.stage in (None, "Undisclosed")) and data.get("stage") not in (None, "Undisclosed"):
                existing_deal.stage = data["stage"]
            # Union investor names across sources
            merged_investors = list(existing_deal.investor_names or [])
            for name in investor_names:
                if name not in merged_investors:
                    merged_investors.append(name)
            existing_deal.investor_names = merged_investors

            # A second article for the corroborating source, so it still surfaces in
            # Market Reports/Ecosystem Feed and this deal's citation count is visible.
            investors_str = ", ".join(merged_investors) if merged_investors else "undisclosed investors"
            article = Article(
                title=f"{company_name} raises {existing_deal.amount_display} from {investors_str}",
                excerpt=data.get("company_description", "") or company.description,
                url=source_url,
                source_name=source_name,
                category="funding",
                tags=data.get("sectors", []) or company.sectors,
                is_native=False,
                posted_by_name="VenturePrep AI",
                posted_by_role="admin",
                deal_id=existing_deal.id,
                amount_usd=existing_deal.amount_usd,
                created_at=datetime.combine(date_announced, datetime.min.time()),
            )
            db.add(article)
            await db.commit()
            logger.info(f"[cron_deals] Reconciled deal: {company_name} — now {existing_deal.amount_display} via {len(corroborating) + 1} sources")
            return "merged"

        if amount_usd:
            company.total_funding_usd = (company.total_funding_usd or 0.0) + amount_usd
            company.latest_stage = data.get("stage") or company.latest_stage
    else:
        company = Company(
            name=company_name,
            description=data.get("company_description", ""),
            sectors=data.get("sectors", []),
            operating_countries=data.get("operating_countries", []),
            business_model=data.get("business_model"),
            latest_stage=data.get("stage"),
            total_funding_usd=amount_usd or 0.0,
            source_url=source_url,
        )
        db.add(company)
        await db.flush()

    matched_ids = await _match_investor_listing_ids(db, investor_names)

    # Cheap automated outlier check (V2 verification layer) — future-dated, thin
    # extraction (no sector/country at all), or an amount so far outside sane bounds
    # it's likely a parsing error. Routed into the same pending_review queue founder
    # self-reports use, rather than being a second, separate worklist.
    is_outlier = (
        date_announced > date.today()
        or not (data.get("sectors") or company.sectors)
        or not (data.get("operating_countries") or company.operating_countries)
        or (amount_usd is not None and not (1_000 <= amount_usd <= 500_000_000))
    )

    deal = Deal(
        company_id=company.id,
        amount_usd=amount_usd,
        amount_display=_format_amount(amount_usd),
        stage=data.get("stage"),
        instrument=data.get("instrument", "Undisclosed"),
        date_announced=date_announced,
        investor_names=investor_names,
        matched_investor_listing_ids=matched_ids,
        source_url=source_url,
        source_name=source_name,
        corroborating_sources=[],
        needs_review=is_outlier,
        submission_status="pending_review" if is_outlier else "scraped",
    )
    db.add(deal)
    await db.flush()

    investors_str = ", ".join(investor_names) if investor_names else "undisclosed investors"
    article = Article(
        title=f"{company_name} raises {deal.amount_display} from {investors_str}",
        excerpt=data.get("company_description", ""),
        url=source_url,
        source_name=source_name,
        category="funding",
        tags=data.get("sectors", []),
        is_native=False,
        posted_by_name="VenturePrep AI",
        posted_by_role="admin",
        deal_id=deal.id,
        amount_usd=amount_usd,
        created_at=datetime.combine(date_announced, datetime.min.time()),
    )
    db.add(article)

    await db.commit()
    logger.info(f"[cron_deals] Added deal: {company_name} — {deal.amount_display} ({date_announced})")
    return "created"


async def add_market_report(db, data: dict, entry: dict, source_url: str, source_name: str) -> bool:
    """Insert a standalone market-report Article (no linked deal)."""
    headline = (data.get("headline") or entry.get("title") or "").strip()
    if not headline:
        return False

    pub_date = entry.get("pub_date")
    created_at = datetime.combine(pub_date.date(), datetime.min.time()) if pub_date else None

    article = Article(
        title=headline,
        excerpt=data.get("summary", ""),
        url=source_url,
        source_name=source_name,
        category="funding",
        tags=[],
        is_native=False,
        posted_by_name="VenturePrep AI",
        posted_by_role="admin",
        **({"created_at": created_at} if created_at else {}),
    )
    db.add(article)
    await db.commit()
    logger.info(f"[cron_deals] Added market report: {headline[:60]}")
    return True


async def add_event(db, data: dict, entry: dict, source_url: str) -> bool:
    """Insert a NetworkingEvent from a conference/demo-day/mixer announcement."""
    from app.models.networking_event import NetworkingEvent

    title = (data.get("title") or entry.get("title") or "").strip()
    if not title:
        return False

    existing = await db.execute(select(NetworkingEvent).where(NetworkingEvent.link == source_url))
    if existing.scalars().first():
        return False

    event = NetworkingEvent(
        title=title,
        date_time=data.get("date_time") or "TBD",
        location=data.get("location") or "Africa",
        link=source_url,
        category=data.get("category") or "mixer",
        key_investors=data.get("key_investors"),
        is_active=True,
    )
    db.add(event)
    await db.commit()
    logger.info(f"[cron_deals] Added event: {title[:60]}")
    return True


async def _classify_with_limit(sem: asyncio.Semaphore, entry: dict, source_name: str) -> tuple:
    async with sem:
        try:
            data = await classify_entry(entry)
            await asyncio.sleep(0.5)
        except Exception as e:
            logger.error(f"[cron_deals] Classification failed for {entry.get('link')}: {e}")
            data = {"kind": "irrelevant"}
        return entry, source_name, data


async def run_deals_cron() -> dict:
    """Main deals cron entry point — backfills the current calendar year across all sources.

    Phase 1: fetch + keyword-prefilter + dedup-by-URL across every source (cheap, sequential HTTP).
    Phase 2: classify the resulting work list concurrently (LLM calls are the slow part).
    Phase 3: insert results sequentially through the single DB session.
    """
    logger.info("[cron_deals] Starting deals ingestion...")
    year_cutoff = date(date.today().year, 1, 1)
    work_items = []  # [(entry, source_name)]

    async with AsyncSessionLocal() as db:
        existing_urls = set((await db.execute(select(Article.url))).scalars().all())

        for source in DEAL_NEWS_SOURCES:
            entries = await fetch_year_entries(source, year_cutoff)
            source_name = source["source_name"]
            always_extract = source.get("always_extract", False)
            africa_filter = source.get("africa_filter", False)
            logger.info(f"[cron_deals] {source_name}: fetched {len(entries)} entries for {year_cutoff.year}")

            for entry in entries:
                link = entry.get("link")
                if not link or link in existing_urls:
                    continue
                if africa_filter and not _looks_africa_relevant(entry):
                    continue
                if not always_extract and not _looks_relevant(entry):
                    continue
                work_items.append((entry, source_name))

        logger.info(f"[cron_deals] {len(work_items)} entries to classify across {len(DEAL_NEWS_SOURCES)} sources")

        sem = asyncio.Semaphore(CLASSIFY_CONCURRENCY)
        results = await asyncio.gather(*[
            _classify_with_limit(sem, entry, source_name) for entry, source_name in work_items
        ])

        deals_added = 0
        deals_reconciled = 0
        reports_added = 0
        events_added = 0
        for entry, source_name, data in results:
            kind = data.get("kind")
            try:
                if kind == "deal":
                    outcome = await add_deal(db, data, entry, source_url=entry["link"], source_name=source_name)
                    if outcome == "created":
                        deals_added += 1
                    elif outcome == "merged":
                        deals_reconciled += 1
                elif kind == "market_report":
                    if await add_market_report(db, data, entry, source_url=entry["link"], source_name=source_name):
                        reports_added += 1
                elif kind == "event":
                    if await add_event(db, data, entry, source_url=entry["link"]):
                        events_added += 1
            except Exception as e:
                logger.error(f"[cron_deals] Insert failed for {entry.get('link')}: {e}")

    scanned = len(work_items)
    logger.info(
        f"[cron_deals] Finished. scanned={scanned}, deals_added={deals_added}, "
        f"deals_reconciled={deals_reconciled}, reports_added={reports_added}, events_added={events_added}"
    )
    return {
        "scanned": scanned,
        "deals_added": deals_added,
        "deals_reconciled": deals_reconciled,
        "reports_added": reports_added,
        "events_added": events_added,
    }
