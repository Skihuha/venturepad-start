"""
Entity resolution for Market Intelligence — Company / Investor / Founder dedup.

PRD §07's brutal check: a slightly different spelling of a company or investor name
creates a silent duplicate that nobody notices until the data looks messier than it
should. This module is the fix — fuzzy name matching built into every insert path
(Layer A/B/C), not a cleanup pass added later.

Dedup keys:
  - Company:  normalized name (legal suffixes/punctuation stripped), then fuzzy match.
  - Investor: reuses the existing InvestorListing table (not a new one) — normalized
              name/organization, then fuzzy match.
  - Founder:  LinkedIn URL when present (most reliable public identifier for a person),
              otherwise normalized name + fuzzy match.
"""
import re
import difflib
from typing import Optional

from sqlalchemy import select, or_
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.market_intel import Company, Deal, Founder, CompanyFounder
from app.models.listings import InvestorListing

_LEGAL_SUFFIXES = re.compile(
    r"\b(ltd|limited|inc|incorporated|llc|plc|co|company|corp|corporation|gmbh|pty|pvt)\.?\b",
    re.IGNORECASE,
)
_PUNCT = re.compile(r"[^\w\s]")

# Below this ratio, treat two names as genuinely different rather than a spelling variant.
FUZZY_MATCH_THRESHOLD = 0.88


# The PRD's original 5 confirmed wedge sectors (revision 5, Q1), broadened per the
# founder's explicit decision to widen scope (§ "options menu", 2026-08-22, option 1):
# the automated Layer C news cron had already found and inserted real, dated deals in
# Mobility/E-commerce/Logistics/Telecom/AI all along -- they were just never counted
# because nothing mapped them to a tracked sector. Adding them surfaces that data
# immediately, no new research needed for what these five already unlock.
WEDGE_SECTORS = [
    "Fintech", "Agritech", "Cleantech", "Healthtech", "Enterprise",
    "Mobility", "E-commerce", "Logistics", "Telecom", "AI",
]

_SECTOR_ALIASES = {
    "Fintech": ["fintech", "payments", "insurtech", "banking", "lending", "remittance", "credit infrastructure", "crypto", "blockchain"],
    "Agritech": ["agritech", "agtech", "agri", "farming", "agriculture"],
    "Cleantech": ["cleantech", "clean tech", "climate", "clean energy", "renewable", "solar", "carbon", "energy"],
    "Healthtech": ["healthtech", "health tech", "medtech", "e-health", "biotech", "pharma", "health"],
    "Enterprise": ["enterprise", "saas", "b2b", "hr tech", "hrtech", "developer tools", "recruitment", "workforce", "software"],
    "Mobility": ["mobility", "transportation", "transport", "automotive", "electric vehicle", "ev "],
    "E-commerce": ["e-commerce", "ecommerce", "retail", "marketplace", "quick commerce"],
    "Logistics": ["logistics", "supply chain", "delivery", "freight", "warehousing"],
    "Telecom": ["telecom", "telecommunications", "connectivity", "5g", "mobile network", "isp"],
    "AI": ["ai", "artificial intelligence", "machine learning", "ai/ml", "aitech"],
}

# Aliases short enough that a naive substring check would false-positive on unrelated
# words (e.g. "ai" inside "retail", "detail", "container") -- matched on word boundaries
# instead. Every alias in _SECTOR_ALIASES that's under 4 characters must be listed here.
_SHORT_ALIASES = {"ai", "5g"}


def normalize_sector(raw: str) -> Optional[str]:
    """Maps a free-text sector tag to one of the wedge sectors, or None if it doesn't fit
    any of them (e.g. "Media", "Government", "Consumer Goods" are real tags in the data
    but outside the wedge -- deliberately not force-fit into a bucket)."""
    low = (raw or "").lower().strip()
    for canonical, aliases in _SECTOR_ALIASES.items():
        for alias in aliases:
            if alias in _SHORT_ALIASES:
                if re.search(rf"\b{re.escape(alias)}\b", low):
                    return canonical
            elif alias in low:
                return canonical
    return None


def normalize_name(name: str) -> str:
    """Lowercase, strip legal suffixes and punctuation, collapse whitespace — the same key
    used for both exact and fuzzy matching, so 'Flutterwave, Inc.' and 'flutterwave' collide."""
    n = (name or "").lower()
    n = _LEGAL_SUFFIXES.sub("", n)
    n = _PUNCT.sub("", n)
    return " ".join(n.split())


def _best_fuzzy_match(target: str, candidates: list[tuple[str, object]]):
    """candidates: [(normalized_name, entity), ...]. Returns the entity of the closest match
    at or above FUZZY_MATCH_THRESHOLD, or None."""
    target_n = normalize_name(target)
    if not target_n:
        return None
    best_ratio, best = 0.0, None
    for cand_n, entity in candidates:
        if not cand_n:
            continue
        ratio = difflib.SequenceMatcher(None, target_n, cand_n).ratio()
        if ratio > best_ratio:
            best_ratio, best = ratio, entity
    return best if best_ratio >= FUZZY_MATCH_THRESHOLD else None


def _first_token(name: str) -> str:
    n = normalize_name(name)
    return n.split(" ")[0] if n else ""


async def find_or_create_company(db: AsyncSession, name: str, **fields) -> tuple[Company, bool]:
    """Returns (company, created). Exact case-insensitive match first (cheap, matches the
    existing convention in cron_deals.py), then a bounded fuzzy pass."""
    name = (name or "").strip()
    exact = (await db.execute(select(Company).where(Company.name.ilike(name)))).scalars().first()
    if exact:
        return exact, False

    token = _first_token(name)
    if token:
        # Bounded to companies sharing a first normalized word, not a full-table scan.
        candidates = (await db.execute(
            select(Company).where(Company.name.ilike(f"%{token}%"))
        )).scalars().all()
        match = _best_fuzzy_match(name, [(normalize_name(c.name), c) for c in candidates])
        if match:
            return match, False

    company = Company(name=name, **fields)
    db.add(company)
    await db.flush()
    return company, True


async def find_or_create_founder(
    db: AsyncSession, full_name: str, linkedin_url: Optional[str] = None, **fields
) -> tuple[Founder, bool]:
    full_name = (full_name or "").strip()
    if linkedin_url:
        existing = (await db.execute(
            select(Founder).where(Founder.linkedin_url == linkedin_url)
        )).scalars().first()
        if existing:
            return existing, False

    token = _first_token(full_name)
    if token:
        candidates = (await db.execute(
            select(Founder).where(Founder.full_name.ilike(f"%{token}%"))
        )).scalars().all()
        match = _best_fuzzy_match(full_name, [(normalize_name(f.full_name), f) for f in candidates])
        if match:
            return match, False

    founder = Founder(full_name=full_name, linkedin_url=linkedin_url, **fields)
    db.add(founder)
    await db.flush()
    return founder, True


async def link_founder_to_company(
    db: AsyncSession, company_id, founder_id, role: Optional[str] = None
) -> None:
    """No-op if the link already exists — CompanyFounder has a unique (company_id, founder_id) index."""
    existing = (await db.execute(
        select(CompanyFounder).where(
            CompanyFounder.company_id == company_id,
            CompanyFounder.founder_id == founder_id,
        )
    )).scalars().first()
    if existing:
        if role and not existing.role:
            existing.role = role
        return
    db.add(CompanyFounder(company_id=company_id, founder_id=founder_id, role=role))


async def find_investor_listing(db: AsyncSession, investor_name: str) -> Optional[InvestorListing]:
    """Fuzzy-match an investor name string (e.g. from Deal.investor_names) against the
    existing InvestorListing table — this IS the Investor entity (PRD §07), not a new table."""
    investor_name = (investor_name or "").strip()
    if not investor_name:
        return None

    exact = (await db.execute(
        select(InvestorListing).where(
            or_(InvestorListing.name.ilike(investor_name), InvestorListing.organization.ilike(investor_name))
        )
    )).scalars().first()
    if exact:
        return exact

    token = _first_token(investor_name)
    if not token:
        return None
    candidates = (await db.execute(
        select(InvestorListing).where(
            or_(InvestorListing.name.ilike(f"%{token}%"), InvestorListing.organization.ilike(f"%{token}%"))
        )
    )).scalars().all()
    pairs = []
    for c in candidates:
        pairs.append((normalize_name(c.name), c))
        if c.organization:
            pairs.append((normalize_name(c.organization), c))
    return _best_fuzzy_match(investor_name, pairs)


async def reconcile_deal_investors(db: AsyncSession, deal: Deal, company: Company) -> None:
    """For each name in deal.investor_names, match against InvestorListing and — on a match —
    link both directions: the deal records the listing's id, and the listing's real portfolio
    (not the old loose denormalized list) gains this company (PRD §07)."""
    matched_ids = list(deal.matched_investor_listing_ids or [])
    for investor_name in (deal.investor_names or []):
        listing = await find_investor_listing(db, investor_name)
        if not listing:
            continue

        listing_id = str(listing.id)
        if listing_id not in matched_ids:
            matched_ids.append(listing_id)

        portfolio = list(listing.portfolio_companies or [])
        already_linked = any(
            normalize_name(p.get("name", "")) == normalize_name(company.name) for p in portfolio
        )
        if not already_linked:
            portfolio.append({
                "name": company.name,
                "sector": (company.sectors or [None])[0],
                "exit": False,
                "deal_id": str(deal.id),
            })
            listing.portfolio_companies = portfolio

    deal.matched_investor_listing_ids = matched_ids
