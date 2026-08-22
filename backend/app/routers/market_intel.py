"""
Market Intelligence Router — Companies, Deals, Market Signals.

Briter-style "Similar Organisations" / "Recent Investments" / "Company deep-dive" /
"Market Signals" surfaces, all reusing the compute_overlap_score matching service
and slotting into the existing /investors page via frontend tabs (no new nav).
"""

import logging
import uuid
from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select

from app.database import get_db
from app.auth import optional_user, get_current_user
from app.models.market_intel import Company, Deal
from app.routers.investors import _get_founder_targeting
from app.services.market_intel_matching import compute_overlap_score
from app.services.market_intel_entities import (
    find_or_create_company,
    find_or_create_founder,
    link_founder_to_company,
    reconcile_deal_investors,
    normalize_sector,
    WEDGE_SECTORS,
)

logger = logging.getLogger(__name__)
router = APIRouter()

# V2 verification layer — the one place every endpoint's submission_status filter is
# defined, so "what counts as public" and "what counts toward aggregates" can't drift
# out of sync with each other again (they had, before this was centralized: some
# endpoints applied no filter at all and would have leaked a rejected deal straight
# through). Rejected deals are excluded from every read path, full stop.
PUBLIC_DEAL_STATUSES = ("scraped", "approved")
AGGREGATE_DEAL_STATUSES = ("scraped", "approved", "pending_review")

# V2 pricing (Phase 3): Signals/Reports/wedge-standing/Finder/Grants stay free.
# Deal-level detail and the Companies directory are the paid "Market Intelligence
# Pro" tier -- gated as a teaser (never a hard 403), matching how "Africa: The Big
# Deal" itself gates its own free vs. paid tiers.
DEALS_TEASER_LIMIT = 10
COMPANIES_TEASER_LIMIT = 10


async def _is_market_intel_entitled(db: AsyncSession, current_user: Optional[dict]) -> bool:
    if not current_user:
        return False
    from app.routers.subscriptions import has_active_market_intel_subscription
    return await has_active_market_intel_subscription(db, uuid.UUID(current_user["id"]))


def _company_to_dict(c: Company) -> dict:
    return {
        "id": str(c.id),
        "name": c.name,
        "description": c.description or "",
        "website": c.website or "",
        "logo_url": c.logo_url or "",
        "sectors": c.sectors or [],
        "operating_countries": c.operating_countries or [],
        "business_model": c.business_model,
        "founded_year": c.founded_year,
        "employee_range": c.employee_range,
        "latest_stage": c.latest_stage,
        "total_funding_usd": c.total_funding_usd or 0.0,
        "status": c.status or "operating",
        "regulator_licensed": c.regulator_licensed or False,
        "regulator_country": c.regulator_country,
    }


def _deal_to_dict(d: Deal, company: Optional[Company] = None) -> dict:
    payload = {
        "id": str(d.id),
        "company_id": str(d.company_id),
        "amount_usd": d.amount_usd,
        "amount_display": d.amount_display or ("Undisclosed" if d.amount_usd is None else f"${d.amount_usd:,.1f}"),
        "currency": d.currency or "USD",
        "stage": d.stage,
        "instrument": d.instrument or "Undisclosed",
        "date_announced": d.date_announced.isoformat() if d.date_announced else None,
        "investor_names": d.investor_names or [],
        "source_url": d.source_url,
        "source_name": d.source_name,
        "source_count": 1 + len(d.corroborating_sources or []),
        "is_self_reported": d.is_self_reported or False,
        "submission_status": d.submission_status,
    }
    if company:
        payload["company_name"] = company.name
        payload["company_sectors"] = company.sectors or []
        payload["company_countries"] = company.operating_countries or []
    return payload


def _overlap_pct_for_company(company: dict, targeting: dict) -> int:
    return compute_overlap_score(
        entity_sectors=company.get("sectors", []),
        entity_countries=company.get("operating_countries", []),
        entity_stages=[company["latest_stage"]] if company.get("latest_stage") else [],
        entity_business_model=company.get("business_model"),
        target_sectors=targeting["sectors"],
        target_countries=targeting["countries"],
        target_stages=targeting["stages"],
        target_business_model=targeting["business_model"],
    )


@router.get("/companies")
async def list_companies(
    sector: Optional[str] = None,
    country: Optional[str] = None,
    stage: Optional[str] = None,
    q: Optional[str] = None,
    page: int = Query(1, ge=1),
    current_user: dict = Depends(optional_user),
    db: AsyncSession = Depends(get_db),
):
    """Similar Organisations — companies matched to the founder's profile, sorted by overlap %."""
    # Companies only change via the daily ingestion cron, so the DB portion
    # (count + listing, before per-user overlap enrichment) is cacheable —
    # each round trip here costs ~1-2s in this environment (see app/database.py),
    # and this was 2 sequential queries on every single request.
    from app.services.cache_service import cache
    cache_key = f"market_intel_companies:q{q or ''}:p{page}"
    cached = await cache.get(cache_key)
    if cached is not None:
        total, items = cached["total"], cached["items"]
    else:
        base_query = select(Company)
        if q:
            base_query = base_query.where(Company.name.ilike(f"%{q}%"))

        count_result = await db.execute(select(func.count()).select_from(base_query.subquery()))
        total = count_result.scalar() or 0

        query = base_query.order_by(Company.updated_at.desc()).limit(300).offset((page - 1) * 300)
        result = await db.execute(query)
        companies = result.scalars().all()

        items = [_company_to_dict(c) for c in companies]
        await cache.set(cache_key, {"total": total, "items": items}, ttl=600)

    if sector:
        items = [c for c in items if any(sector.lower() in s.lower() for s in c["sectors"])]
    if country:
        items = [c for c in items if any(country.lower() in s.lower() for s in c["operating_countries"])]
    if stage:
        items = [c for c in items if (c.get("latest_stage") or "").lower() == stage.lower()]

    targeting = await _get_founder_targeting(db, current_user)
    for item in items:
        item["overlap_pct"] = _overlap_pct_for_company(item, targeting) if targeting else 0
    items.sort(key=lambda x: x["overlap_pct"], reverse=True)

    entitled = await _is_market_intel_entitled(db, current_user)
    total_available = len(items)
    gated = not entitled and total_available > COMPANIES_TEASER_LIMIT
    if not entitled:
        items = items[:COMPANIES_TEASER_LIMIT]

    return {"items": items, "total": total, "gated": gated, "total_available": total_available, "page": page}


@router.get("/companies/{company_id}")
async def get_company_detail(
    company_id: str,
    current_user: dict = Depends(optional_user),
    db: AsyncSession = Depends(get_db),
):
    """Company deep-dive: profile + deal/funding history with instrument breakdown.

    V2 pricing: the profile card is always returned in full -- only the deal
    history is gated. Non-subscribers get the most recent DEALS_TEASER_LIMIT
    rounds plus a `gated`/`total_available` flag, never a hard 403."""
    company_result = await db.execute(select(Company).where(Company.id == company_id))
    company = company_result.scalars().first()
    if not company:
        return {"error": "Company not found"}

    deals_result = await db.execute(
        select(Deal)
        .where(Deal.company_id == company_id, Deal.submission_status.in_(PUBLIC_DEAL_STATUSES))
        .order_by(Deal.date_announced.desc())
    )
    deals = deals_result.scalars().all()

    all_investors = sorted({name for d in deals for name in (d.investor_names or [])})
    total_raised_usd = sum(d.amount_usd or 0 for d in deals)
    largest_round_usd = max((d.amount_usd or 0 for d in deals), default=0)

    entitled = await _is_market_intel_entitled(db, current_user)
    gated = not entitled and len(deals) > DEALS_TEASER_LIMIT
    visible_deals = deals if entitled else deals[:DEALS_TEASER_LIMIT]

    return {
        "company": _company_to_dict(company),
        "deals": [_deal_to_dict(d) for d in visible_deals],
        "gated": gated,
        "total_available": len(deals),
        "investors": all_investors if entitled else [],
        "funding_summary": {
            "rounds": len(deals),
            # Derived from the filtered (non-rejected) deal set, not company.total_funding_usd
            # — that running total is incremented at ingestion time and never self-corrects
            # when a deal is later rejected by the verification queue.
            "total_raised_usd": total_raised_usd,
            "largest_round_usd": largest_round_usd,
        },
    }


@router.get("/deals")
async def list_deals(
    sector: Optional[str] = None,
    stage: Optional[str] = None,
    instrument: Optional[str] = None,
    country: Optional[str] = None,
    date_from: Optional[date] = None,
    date_to: Optional[date] = None,
    page: int = Query(1, ge=1),
    limit: int = Query(300, ge=1, le=500),
    current_user: dict = Depends(optional_user),
    db: AsyncSession = Depends(get_db),
):
    """Recent Investments feed — latest funding rounds across tracked companies.

    Default limit is high enough to cover a full year of backfilled deals in one
    call — the frontend doesn't paginate this view yet, so a low default here would
    silently hide results rather than surface them.

    Sort priority: disclosed amounts first, then most recent — undisclosed deals
    stay in the list, they just don't crowd out the deals with real numbers.
    Self-reported deals awaiting admin review are excluded until approved.
    """
    # Deals only change via the daily ingestion cron — cache the DB portion
    # (count + listing) so repeat page loads skip both round trips.
    from app.services.cache_service import cache
    cache_key = f"market_intel_deals:s{stage or ''}:i{instrument or ''}:df{date_from or ''}:dt{date_to or ''}:p{page}:l{limit}"
    cached = await cache.get(cache_key)
    if cached is not None:
        total, items = cached["total"], cached["items"]
    else:
        base_query = (
            select(Deal, Company)
            .join(Company, Deal.company_id == Company.id)
            .where(Deal.submission_status.in_(PUBLIC_DEAL_STATUSES))
        )
        if stage:
            base_query = base_query.where(Deal.stage == stage)
        if instrument:
            base_query = base_query.where(Deal.instrument == instrument)
        if date_from:
            base_query = base_query.where(Deal.date_announced >= date_from)
        if date_to:
            base_query = base_query.where(Deal.date_announced <= date_to)

        count_result = await db.execute(select(func.count()).select_from(base_query.subquery()))
        total = count_result.scalar() or 0

        query = (
            base_query
            .order_by(Deal.amount_usd.isnot(None).desc(), Deal.date_announced.desc())
            .limit(limit)
            .offset((page - 1) * limit)
        )
        result = await db.execute(query)
        rows = result.all()

        items = [_deal_to_dict(d, c) for d, c in rows]
        await cache.set(cache_key, {"total": total, "items": items}, ttl=600)

    if sector:
        items = [i for i in items if any(sector.lower() in s.lower() for s in i.get("company_sectors", []))]
    if country:
        items = [i for i in items if any(country.lower() in c.lower() for c in i.get("company_countries", []))]

    entitled = await _is_market_intel_entitled(db, current_user)
    total_available = len(items)
    gated = not entitled and total_available > DEALS_TEASER_LIMIT
    if not entitled:
        items = items[:DEALS_TEASER_LIMIT]

    return {"items": items, "total": total, "gated": gated, "total_available": total_available, "page": page}


@router.get("/market-signals")
async def get_market_signals(
    months_back: int = Query(18, ge=1, le=36),
    db: AsyncSession = Depends(get_db),
):
    """Heatmap data: deal volume/amount by sector x month over the trailing window."""
    from app.services.cache_service import cache
    cache_key = f"market_intel_signals:{months_back}"
    cached = await cache.get(cache_key)
    if cached is not None:
        return cached

    since = date.today() - timedelta(days=months_back * 31)
    result = await db.execute(
        select(Deal, Company)
        .join(Company, Deal.company_id == Company.id)
        .where(Deal.date_announced >= since, Deal.submission_status.in_(AGGREGATE_DEAL_STATUSES))
    )
    rows = result.all()

    buckets: dict = defaultdict(lambda: {"count": 0, "amount_usd": 0.0})
    # Deal-level dedup for the wedge-sector standing below — a deal with two sector tags
    # that both map to the same wedge sector must not be double-counted.
    wedge_deal_ids: dict = defaultdict(set)
    for d, c in rows:
        if not d.date_announced:
            continue
        month_key = d.date_announced.strftime("%Y-%m")
        for sector in (c.sectors or ["Uncategorized"]):
            key = (sector, month_key)
            buckets[key]["count"] += 1
            buckets[key]["amount_usd"] += d.amount_usd or 0.0
            canon = normalize_sector(sector)
            if canon:
                wedge_deal_ids[canon].add(d.id)

    sector_totals: dict = defaultdict(float)
    for (sector, _month), agg in buckets.items():
        sector_totals[sector] += agg["amount_usd"]
    top_sectors = sorted(sector_totals.keys(), key=lambda s: sector_totals[s], reverse=True)[:8]

    matrix = [
        {"sector": sector, "month": month, "count": agg["count"], "amount_usd": agg["amount_usd"]}
        for (sector, month), agg in buckets.items()
        if sector in top_sectors
    ]

    # Wedge-sector standing (PRD's confirmed 5 sectors, aliases collapsed via
    # normalize_sector) — the raw `sectors`/`matrix` above stay untouched (richer, more
    # specific tags), this is the accurate roll-up the raw tags fragment on their own
    # ("Climate Tech"/"CleanTech"/"Clean Energy" as three separate counts otherwise).
    wedge_sectors = [
        {"sector": s, "deal_count": len(wedge_deal_ids.get(s, set()))}
        for s in WEDGE_SECTORS
    ]

    payload = {
        "sectors": top_sectors,
        "matrix": matrix,
        "months_back": months_back,
        "wedge_sectors": wedge_sectors,
    }
    await cache.set(cache_key, payload, ttl=600)
    return payload


# ---------------------------------------------------------------------------
# V1 exit-line tracking (2020-2026) — deliberately unwindowed, unlike
# /market-signals and /insights' months_back-capped views, since the exit line
# is measured against the full active range, not a rolling recent window.
#
# Target raised from the original 50/sector (PRD §15 Q3) to 100/sector, and
# WEDGE_SECTORS widened from 5 to 10, per the founder's explicit decision to
# broaden scope (2026-08-22) — 10 sectors x 100 = the new 1,000-deal target.
# ---------------------------------------------------------------------------

EXIT_LINE_TARGET = 100


@router.get("/wedge-standing")
async def get_wedge_sector_standing(db: AsyncSession = Depends(get_db)):
    """Real-time version of the standing this PRD has been tracking by hand all
    session: how many deals each of the 5 confirmed wedge sectors has, against the
    50-deal V1 exit line, across the full dataset (no date window)."""
    from app.services.cache_service import cache
    cache_key = "market_intel_wedge_standing"
    cached = await cache.get(cache_key)
    if cached is not None:
        return cached

    result = await db.execute(
        select(Deal.id, Company.sectors)
        .join(Company, Deal.company_id == Company.id)
        .where(Deal.submission_status.in_(AGGREGATE_DEAL_STATUSES))
    )
    rows = result.all()

    wedge_deal_ids: dict = defaultdict(set)
    for deal_id, sectors in rows:
        for raw_sector in (sectors or []):
            canon = normalize_sector(raw_sector)
            if canon:
                wedge_deal_ids[canon].add(deal_id)

    sectors_payload = []
    for s in WEDGE_SECTORS:
        count = len(wedge_deal_ids.get(s, set()))
        sectors_payload.append({
            "sector": s,
            "deal_count": count,
            "target": EXIT_LINE_TARGET,
            "pct_complete": round(min(count / EXIT_LINE_TARGET, 1.0) * 100, 1),
            "past_line": count >= EXIT_LINE_TARGET,
        })

    payload = {
        "exit_line_target": EXIT_LINE_TARGET,
        "sectors": sectors_payload,
        "total_deals": len(rows),
        "sectors_past_line": sum(1 for s in sectors_payload if s["past_line"]),
    }
    await cache.set(cache_key, payload, ttl=300)
    return payload


@router.get("/insights")
async def get_market_insights(
    months_back: int = Query(18, ge=1, le=36),
    country: Optional[str] = None,
    sector: Optional[str] = None,
    stage: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
):
    """Deeper cuts of the same deal data beyond the sector x month heatmap:
    instrument mix, stage mix, geography leaderboard, most active investors,
    business-model split, and month-over-month deal velocity.

    Drill-down: pass `country`, `sector`, and/or `stage` to scope every
    breakdown to that slice — e.g. country=Kenya to see Kenya's own
    instrument/stage mix rather than the pan-African aggregate.
    """
    from app.services.cache_service import cache
    cache_key = f"market_intel_insights:{months_back}:c{country or ''}:s{sector or ''}:st{stage or ''}"
    cached = await cache.get(cache_key)
    if cached is not None:
        return cached

    since = date.today() - timedelta(days=months_back * 31)
    query = (
        select(Deal, Company)
        .join(Company, Deal.company_id == Company.id)
        # Aggregate view -- includes pending_review (self-reports and cron-flagged
        # outliers alike) so stats aren't silently missing unreviewed data, but never
        # rejected rows. See PUBLIC_DEAL_STATUSES/AGGREGATE_DEAL_STATUSES above.
        .where(Deal.date_announced >= since, Deal.submission_status.in_(AGGREGATE_DEAL_STATUSES))
    )
    if stage:
        query = query.where(Deal.stage == stage)
    result = await db.execute(query)
    rows = result.all()

    if country:
        rows = [(d, c) for d, c in rows if any(country.lower() in x.lower() for x in (c.operating_countries or []))]
    if sector:
        # If the requested sector is one of the PRD's 5 wedge sectors, match via
        # normalize_sector so "Cleantech" also catches "Climate Tech"/"Clean Energy"/
        # "Solar" companies instead of only literal substring hits (PRD §09's finding —
        # this exact fragmentation is why the wedge counts looked lower than they were).
        canon_target = sector if sector in WEDGE_SECTORS else None
        if canon_target:
            rows = [
                (d, c) for d, c in rows
                if any(normalize_sector(x) == canon_target for x in (c.sectors or []))
            ]
        else:
            rows = [(d, c) for d, c in rows if any(sector.lower() in x.lower() for x in (c.sectors or []))]

    by_instrument: dict = defaultdict(lambda: {"count": 0, "amount_usd": 0.0})
    by_stage: dict = defaultdict(lambda: {"count": 0, "amount_usd": 0.0})
    by_country: dict = defaultdict(lambda: {"count": 0, "amount_usd": 0.0})
    by_business_model: dict = defaultdict(lambda: {"count": 0, "amount_usd": 0.0})
    investor_counts: dict = defaultdict(int)
    velocity: dict = defaultdict(lambda: {"count": 0, "amount_usd": 0.0})
    total_amount = 0.0

    for d, c in rows:
        amount = d.amount_usd or 0.0
        total_amount += amount

        instrument = d.instrument or "Undisclosed"
        by_instrument[instrument]["count"] += 1
        by_instrument[instrument]["amount_usd"] += amount

        stage = d.stage or "Undisclosed"
        by_stage[stage]["count"] += 1
        by_stage[stage]["amount_usd"] += amount

        for country in (c.operating_countries or ["Unspecified"]):
            by_country[country]["count"] += 1
            by_country[country]["amount_usd"] += amount

        model = c.business_model or "Undisclosed"
        by_business_model[model]["count"] += 1
        by_business_model[model]["amount_usd"] += amount

        for investor in (d.investor_names or []):
            investor_counts[investor] += 1

        if d.date_announced:
            month_key = d.date_announced.strftime("%Y-%m")
            velocity[month_key]["count"] += 1
            velocity[month_key]["amount_usd"] += amount

    def _to_list(bucket: dict, key_name: str) -> list:
        return sorted(
            [{key_name: k, **v} for k, v in bucket.items()],
            key=lambda x: x["amount_usd"],
            reverse=True,
        )

    top_investors = sorted(
        [{"name": name, "deal_count": count} for name, count in investor_counts.items()],
        key=lambda x: x["deal_count"],
        reverse=True,
    )[:10]

    velocity_list = sorted(
        [{"month": k, **v} for k, v in velocity.items()],
        key=lambda x: x["month"],
    )

    # Filter option lists always reflect the full dataset, not the current slice,
    # so picking a country doesn't shrink the sector dropdown and vice versa.
    all_companies = (await db.execute(select(Company.sectors, Company.operating_countries))).all()
    available_countries = sorted({c for sectors, countries in all_companies for c in (countries or [])})
    available_sectors = sorted({s for sectors, countries in all_companies for s in (sectors or [])})

    payload = {
        "total_deals": len(rows),
        "total_amount_usd": total_amount,
        "by_instrument": _to_list(by_instrument, "instrument"),
        "by_stage": _to_list(by_stage, "stage"),
        "by_geography": _to_list(by_country, "country")[:10],
        "by_business_model": _to_list(by_business_model, "business_model"),
        "top_investors": top_investors,
        "velocity": velocity_list,
        "months_back": months_back,
        "filters": {"country": country, "sector": sector, "stage": stage},
        "available_countries": available_countries,
        "available_sectors": available_sectors,
        "available_wedge_sectors": WEDGE_SECTORS,
    }
    await cache.set(cache_key, payload, ttl=600)
    return payload


# ---------------------------------------------------------------------------
# Layer B — Founder & company round-history self-reporting (PRD §10)
# ---------------------------------------------------------------------------
# Direct insert, no review gate — consistent with every other ingestion path in this
# codebase (investors/prompts/articles crons all fetch -> dedupe -> insert). The PRD's
# brutal check (§01) treats this as acceptable specifically because V1 stays internal-
# only; submission_status="pending_review" is a honest label, not a functioning gate —
# nothing blocks on it, it just gives V2's eventual verification pass a real worklist.

class SelfReportDealRequest(BaseModel):
    company_name: str
    amount_usd: Optional[float] = None
    amount_display: Optional[str] = None
    currency: str = "USD"
    stage: Optional[str] = None
    instrument: Optional[str] = None
    date_announced: Optional[str] = None  # "YYYY-MM-DD"
    investor_names: List[str] = []
    sectors: List[str] = []
    operating_countries: List[str] = []
    business_model: Optional[str] = None
    founder_names: List[str] = []


@router.post("/deals/self-report", status_code=201)
async def self_report_deal(
    body: SelfReportDealRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    company_name = body.company_name.strip()
    if not company_name:
        raise HTTPException(status_code=400, detail="company_name is required")

    company, created = await find_or_create_company(
        db, company_name,
        sectors=body.sectors,
        operating_countries=body.operating_countries,
        business_model=body.business_model,
        latest_stage=body.stage,
        total_funding_usd=body.amount_usd or 0.0,
        source_url="self-reported",
    )
    if not created and body.amount_usd:
        company.total_funding_usd = (company.total_funding_usd or 0.0) + body.amount_usd
        company.latest_stage = body.stage or company.latest_stage

    date_announced = None
    if body.date_announced:
        try:
            date_announced = datetime.strptime(body.date_announced, "%Y-%m-%d").date()
        except ValueError:
            pass
    date_announced = date_announced or date.today()

    deal = Deal(
        company_id=company.id,
        amount_usd=body.amount_usd,
        amount_display=body.amount_display or (f"${body.amount_usd:,.0f}" if body.amount_usd else "Undisclosed"),
        currency=body.currency,
        stage=body.stage,
        instrument=body.instrument or "Undisclosed",
        date_announced=date_announced,
        investor_names=body.investor_names,
        source_name="Founder self-report",
        is_self_reported=True,
        submission_status="pending_review",
        submitted_by_user_id=uuid.UUID(current_user["id"]),
    )
    db.add(deal)
    await db.flush()

    await reconcile_deal_investors(db, deal, company)

    for founder_name in body.founder_names:
        if not founder_name.strip():
            continue
        founder, _ = await find_or_create_founder(db, founder_name)
        await link_founder_to_company(db, company.id, founder.id)

    await db.commit()
    return {"message": "Deal recorded.", "deal_id": str(deal.id), "company_id": str(company.id)}
