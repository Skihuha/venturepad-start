"""
Investor Portfolio Ingestion — Market Intelligence Layer A (PRD §10).

Fetches each seed VC firm's public portfolio page, extracts the companies they list as
investments via LLM, and reconciles into InvestorListing.portfolio_companies + Company
rows. Breadth via an investor's own disclosure — the highest-trust automated source
available (a fund disclosing its own investment is about as verified as unverified data
gets). Does not create Deal rows — portfolio pages rarely state a deal's amount/date;
that's Layer B/C's job. This establishes the company and the investor relationship.

Mirrors cron_deals.py's shape: fetch -> LLM-extract -> dedupe -> direct insert. No
review gate, consistent with house convention and the PRD's §01 decision.
"""
import json
import logging

import httpx
from bs4 import BeautifulSoup
from sqlalchemy import or_
from sqlalchemy.future import select

from app.database import AsyncSessionLocal
from app.models.listings import InvestorListing
from app.services.llm_service import llm_service
from app.services.market_intel_entities import find_or_create_company, normalize_name

logger = logging.getLogger(__name__)

_UA_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36",
}

# Seed list — East-Africa-focused funds with public portfolio pages (PRD §06 Phase 0 Source Map).
# Chandaria Capital intentionally omitted: Phase 0 flagged its exact portfolio URL as
# unconfirmed — add once verified rather than guessing a path here.
INVESTOR_PORTFOLIO_SOURCES = [
    {"name": "Novastar Ventures", "url": "https://novastarventures.com/portfolio/"},
    # tlcom.co is an unrelated Chinese electronics manufacturer, not the fund -- verified
    # the real domain directly (tlcomcapital.com), same one already used in investors.py's
    # STATIC_INVESTORS seed data.
    {"name": "TLcom Capital", "url": "https://tlcomcapital.com/portfolio/"},
    {"name": "DOB Equity", "url": "https://www.dobequity.nl/dob-equity-portfolio"},
    {"name": "Renew Capital", "url": "https://renewcapital.com/portfolio/"},
    {"name": "Enza Capital", "url": "https://enza.vc/portfolio"},
]

EXTRACTION_PROMPT = """You are extracting a list of portfolio companies from a venture capital firm's website text below.

Return ONLY valid JSON: a list of objects, one per company actually named as a portfolio investment (not the fund itself, not generic text, not team members): [{{"company_name": "...", "sector_hint": "..."}}]. "sector_hint" is your best one-word guess (Fintech, Agritech, Cleantech, Healthtech, Enterprise, or "" if unclear) -- leave it empty rather than guess wildly.

If no real portfolio companies are identifiably named, return [].

PAGE TEXT:
{text}
"""


async def _fetch_page_text(url: str) -> str:
    async with httpx.AsyncClient(timeout=20.0, follow_redirects=True) as client:
        resp = await client.get(url, headers=_UA_HEADERS)
        resp.raise_for_status()
    soup = BeautifulSoup(resp.text, "html.parser")
    for tag in soup(["script", "style", "nav", "footer", "header"]):
        tag.decompose()
    return soup.get_text(separator=" ", strip=True)[:6000]


async def _extract_portfolio_companies(page_text: str) -> list:
    prompt = EXTRACTION_PROMPT.format(text=page_text)
    # Fallback chain (Claude -> Haiku -> Gemini -> Groq -> DeepSeek), matching cron_deals.py.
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
        parsed = json.loads(clean)
        return parsed if isinstance(parsed, list) else []
    except json.JSONDecodeError:
        start, end = clean.find("["), clean.rfind("]")
        if start != -1 and end != -1 and end > start:
            try:
                return json.loads(clean[start:end + 1])
            except json.JSONDecodeError:
                pass
        logger.info("[cron_investor_portfolios] Non-JSON extraction response -- skipping this page.")
        return []


async def _find_or_create_investor_listing(db, fund_name: str) -> InvestorListing:
    existing = (await db.execute(
        select(InvestorListing).where(
            or_(InvestorListing.name.ilike(fund_name), InvestorListing.organization.ilike(fund_name))
        )
    )).scalars().first()
    if existing:
        return existing
    listing = InvestorListing(name=fund_name, organization=fund_name, category="vcs", ai_verified=True)
    db.add(listing)
    await db.flush()
    return listing


async def process_investor_portfolio(db, source: dict) -> dict:
    fund_name, url = source["name"], source["url"]
    try:
        page_text = await _fetch_page_text(url)
    except Exception as e:
        logger.warning(f"[cron_investor_portfolios] Failed to fetch {fund_name} ({url}): {e}")
        return {"fund": fund_name, "status": "fetch_failed", "companies_added": 0}

    companies = await _extract_portfolio_companies(page_text)
    if not companies:
        return {"fund": fund_name, "status": "no_companies_extracted", "companies_added": 0}

    listing = await _find_or_create_investor_listing(db, fund_name)
    portfolio = list(listing.portfolio_companies or [])
    existing_names = {normalize_name(p.get("name", "")) for p in portfolio}

    added = 0
    for item in companies:
        company_name = (item.get("company_name") or "").strip()
        if not company_name or normalize_name(company_name) in existing_names:
            continue
        await find_or_create_company(
            db, company_name,
            sectors=[item["sector_hint"]] if item.get("sector_hint") else [],
            source_url=url,
        )
        portfolio.append({"name": company_name, "sector": item.get("sector_hint") or None, "exit": False})
        existing_names.add(normalize_name(company_name))
        added += 1

    listing.portfolio_companies = portfolio
    await db.commit()
    logger.info(f"[cron_investor_portfolios] {fund_name}: +{added} companies")
    return {"fund": fund_name, "status": "ok", "companies_added": added}


async def run_investor_portfolio_cron():
    results = []
    async with AsyncSessionLocal() as db:
        for source in INVESTOR_PORTFOLIO_SOURCES:
            result = await process_investor_portfolio(db, source)
            results.append(result)
    total_added = sum(r["companies_added"] for r in results)
    logger.info(f"[cron_investor_portfolios] Done -- {total_added} companies added across {len(results)} funds")
    return results
