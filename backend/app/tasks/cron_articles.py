"""
News & AI hacks cron.
- Runs every 48 hours at 08:00 UTC
- Fetches startup/AI/funding news via Hacker News Algolia API (free, no key)
- Supplements with Claude-generated Africa startup news digest
- Deactivates articles older than 30 days (keeps featured ones)
"""
import logging
import json
from datetime import datetime, timedelta

import httpx
from anthropic import AsyncAnthropic

from app.database import AsyncSessionLocal
from app.models.articles import Article
from sqlalchemy.future import select
from sqlalchemy import func

logger = logging.getLogger(__name__)

HN_SEARCH_URL = "https://hn.algolia.com/api/v1/search"

RELEVANT_QUERIES = [
    "africa startup funding 2025",
    "AI tools founders startup",
    "african vc investment",
    "fintech africa series",
]


def _get_anthropic():
    from app.config import settings
    return AsyncAnthropic(api_key=settings.ANTHROPIC_API_KEY)


async def fetch_hn_stories(query: str, hours_back: int = 72) -> list:
    """Fetch recent relevant stories from Hacker News via Algolia API."""
    try:
        cutoff_ts = int((datetime.utcnow() - timedelta(hours=hours_back)).timestamp())
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.get(HN_SEARCH_URL, params={
                "query": query,
                "tags": "story",
                "hitsPerPage": 5,
                "numericFilters": f"created_at_i>{cutoff_ts}",
            })
            resp.raise_for_status()
            return resp.json().get("hits", [])
    except Exception as e:
        logger.warning(f"[articles_cron] HN fetch failed for '{query}': {e}")
        return []


def _hn_hit_to_article(hit: dict) -> dict | None:
    """Convert a HN hit to an article dict."""
    title = hit.get("title", "").strip()
    url = hit.get("url") or f"https://news.ycombinator.com/item?id={hit.get('objectID', '')}"
    if not title or len(title) < 10:
        return None
    return {
        "title": title,
        "url": url,
        "excerpt": f"Trending on Hacker News: {title}. {hit.get('story_text', '')[:200]}".strip(),
        "source_name": "Hacker News",
        "author_name": hit.get("author", ""),
        "tags": "startup,tech,ai",
        "is_featured": False,
    }


async def generate_africa_digest() -> list:
    """Use Claude to generate a fresh Africa startup + AI news digest."""
    from app.services.llm_service import llm_service
    today = datetime.utcnow().strftime("%B %d, %Y")

    prompt = f"""You are a startup news curator for African founders. Today is {today}.

Generate 6 realistic, currently-relevant news items founders should know about.
Mix: African startup funding, global AI tool releases, VC market trends, regulatory news.

Return a JSON array of 6 objects:
- title: string (punchy headline, < 90 chars)
- excerpt: string (2-3 sentences — key takeaway for a startup founder)
- source_name: string (pick from: "TechCabal", "Disrupt Africa", "TechCrunch", "Sifted", "Ventureburn", "The Information", "Rest of World")
- url: string (realistic URL to that source, e.g. "https://techcabal.com/2025/03/article-slug")
- author_name: string
- tags: string (comma-separated, 3-5 tags from: ai,fundraising,africa,fintech,healthtech,vc,regulation,product)
- is_featured: boolean (exactly 2 should be true)

Focus on: AI tools that help founders, new funding rounds, investor market shifts, regulatory opportunities.
Respond with ONLY the JSON array."""

    try:
        raw_text = await llm_service.generate_chat_response(
            messages=[{"role": "user", "content": prompt}],
            model="claude-3-5-sonnet-20240620",
            max_tokens=2000,
        )
        raw = raw_text.strip()
        if raw.startswith("```"):
            raw = raw.split("```")[1]
            if raw.startswith("json"):
                raw = raw[4:]
        return json.loads(raw)
    except Exception as e:
        logger.error(f"[articles_cron] AI digest generation failed: {e}")
        return []


async def deactivate_old_articles(days: int = 30) -> int:
    """Deactivate non-featured articles older than N days."""
    async with AsyncSessionLocal() as db:
        cutoff = datetime.utcnow() - timedelta(days=days)
        old = (await db.execute(
            select(Article).where(
                Article.created_at < cutoff,
                Article.is_active == True,
                Article.is_featured == False,
            )
        )).scalars().all()
        for a in old:
            a.is_active = False
        if old:
            await db.commit()
            logger.info(f"[articles_cron] Deactivated {len(old)} old articles")
        return len(old)


async def add_articles(articles: list) -> int:
    """Add new articles, skipping exact title duplicates."""
    if not articles:
        return 0
    async with AsyncSessionLocal() as db:
        added = 0
        for a in articles:
            title = (a.get("title") or "").strip()
            if not title:
                continue
            exists = (await db.execute(
                select(Article).where(Article.title == title)
            )).scalars().first()
            if exists:
                continue
            db.add(Article(
                title=title,
                url=a.get("url", "#"),
                excerpt=a.get("excerpt", ""),
                source_name=a.get("source_name", ""),
                author_name=a.get("author_name", ""),
                tags=a.get("tags", ""),
                is_featured=bool(a.get("is_featured", False)),
                is_active=True,
                posted_by_name="VenturePrep AI",
                posted_by_role="admin",
            ))
            added += 1
        if added:
            await db.commit()
        logger.info(f"[articles_cron] Added {added} articles")
        return added


async def run_articles_cron():
    """Main articles cron entry point."""
    logger.info("[articles_cron] Starting news refresh...")
    try:
        # 1. Deactivate stale articles
        deactivated = await deactivate_old_articles(days=30)

        # 2. Check if we already have fresh content
        async with AsyncSessionLocal() as db:
            cutoff = datetime.utcnow() - timedelta(hours=48)
            recent = (await db.execute(
                select(func.count(Article.id)).where(
                    Article.created_at >= cutoff,
                    Article.is_active == True,
                )
            )).scalar() or 0

        if recent >= 4:
            logger.info(f"[articles_cron] Already have {recent} recent articles — skipping")
            return

        # 3. Fetch from Hacker News
        hn_articles = []
        for q in RELEVANT_QUERIES[:2]:  # Limit to 2 queries to avoid rate limits
            hits = await fetch_hn_stories(q, hours_back=72)
            for hit in hits:
                art = _hn_hit_to_article(hit)
                if art:
                    hn_articles.append(art)

        hn_added = await add_articles(hn_articles)

        # 4. AI-generated digest (always run for Africa-specific content)
        ai_articles = await generate_africa_digest()
        ai_added = await add_articles(ai_articles)

        logger.info(f"[articles_cron] Done. deactivated={deactivated}, hn={hn_added}, ai={ai_added}")
    except Exception as e:
        logger.error(f"[articles_cron] Cron failed: {e}", exc_info=True)
