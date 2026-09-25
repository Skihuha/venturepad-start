"""
Firecrawl client — real-page fetch + schema-based structured extraction in one call.

Unlike the httpx+BeautifulSoup+LLM pattern used elsewhere in app/tasks/, Firecrawl's
"json" scrape format renders the page (handles JS-heavy sites plain httpx can't) and
runs the structured extraction server-side, returning data.json directly.
"""
import logging
from typing import List, Optional

import httpx

logger = logging.getLogger(__name__)

FIRECRAWL_BASE_URL = "https://api.firecrawl.dev/v2"


async def map_urls(url: str, search: str = "", limit: int = 5000) -> List[dict]:
    """
    Fast URL discovery for a domain via Firecrawl's /map (1 credit flat regardless
    of how many URLs come back). Returns a list of {url, title, description} dicts,
    or [] on any failure (logged, not raised).
    """
    from app.config import settings

    if not settings.FIRECRAWL_API_KEY:
        logger.warning("[firecrawl_service] FIRECRAWL_API_KEY not configured -- skipping map of %s", url)
        return []

    body: dict = {"url": url, "limit": limit}
    if search:
        body["search"] = search
    headers = {"Authorization": f"Bearer {settings.FIRECRAWL_API_KEY}"}

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(f"{FIRECRAWL_BASE_URL}/map", json=body, headers=headers)
        resp.raise_for_status()
        payload = resp.json()
        if not payload.get("success"):
            logger.warning("[firecrawl_service] Map reported failure for %s: %s", url, payload)
            return []
        return payload.get("links", [])
    except Exception as e:
        logger.warning("[firecrawl_service] Map failed for %s: %s", url, e)
        return []


async def scrape_structured(url: str, schema: dict, prompt: str = "") -> Optional[dict]:
    """
    Fetch `url` and extract structured data matching `schema` via Firecrawl.
    Returns the extracted dict on success, None on any failure (logged, not raised) --
    callers should treat a scrape failure as "skip this source", not a hard error.
    """
    from app.config import settings

    if not settings.FIRECRAWL_API_KEY:
        logger.warning("[firecrawl_service] FIRECRAWL_API_KEY not configured -- skipping scrape of %s", url)
        return None

    body = {
        "url": url,
        "formats": [{"type": "json", "schema": schema, "prompt": prompt}],
        "onlyMainContent": True,
    }
    headers = {"Authorization": f"Bearer {settings.FIRECRAWL_API_KEY}"}

    try:
        # 120s, not 60s -- a schema asking for an array of many items (e.g. a full
        # event calendar with 90+ entries) takes noticeably longer to extract than a
        # single-object schema; verified directly (a 93-event page hit ReadTimeout at 60s).
        async with httpx.AsyncClient(timeout=120.0) as client:
            resp = await client.post(f"{FIRECRAWL_BASE_URL}/scrape", json=body, headers=headers)
        resp.raise_for_status()
        payload = resp.json()
        if not payload.get("success"):
            logger.warning("[firecrawl_service] Scrape reported failure for %s: %s", url, payload)
            return None
        return payload.get("data", {}).get("json")
    except Exception as e:
        logger.warning("[firecrawl_service] Scrape failed for %s: %s", url, e)
        return None
