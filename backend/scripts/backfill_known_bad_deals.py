"""
One-off backfill for Market Intel V2's verification layer -- rejects the 4 Deal rows
conclusively diagnosed as bad in this session's deal-flow audit (see
memory/project_market_intelligence_prd.md). These are set straight to "rejected", not
"pending_review", because they've already been individually investigated and confirmed
bad -- routing them through the admin queue for a human to re-diagnose something already
solved would be pure friction. This also doubles as Phase 1's first live test fixture:
after running this, all 4 amounts must disappear from company totals, market-signals,
and wedge-standing.

  - Mono ($30M, Jan 2026) -- not a funding round at all. The cron recorded Flutterwave's
    ACQUISITION of Mono as if it were a Deal (source URL literally titled
    "flutterwave-acquires-mono").
  - Semafor ($30M, Jan 2026) -- the unrelated US media startup (Ben Smith/Justin Smith's
    company, NYC-HQ'd), not an African company. Scraping error.
  - Delta40 ($20M, Feb 2026) -- a venture studio+fund raising its own capital, not a
    startup receiving investment. Fund-level raise miscounted as a portfolio deal.
  - Revego ($62M, Jan 2026) -- a renewable-energy investment fund raising capital to
    deploy into projects, same category error as Delta40.

Not a cron -- run once against the target DB.
"""
import asyncio
from datetime import datetime

from sqlalchemy import select

from app.database import AsyncSessionLocal
from app.models.market_intel import Company, Deal

REJECTIONS = {
    "Mono": "Not a funding round -- this is Flutterwave's acquisition of Mono, mis-recorded by the cron as a Deal.",
    "Semafor": "Wrong company -- this is the unrelated US media startup (Semafor News, NYC-HQ'd), not an African startup.",
    "Delta40": "Fund-level capital raise (a venture studio+fund raising its own capital), not a startup receiving investment.",
    "Revego": "Fund-level capital raise (a renewable-energy investment fund raising capital to deploy into projects), not a startup receiving investment.",
}


async def main():
    async with AsyncSessionLocal() as db:
        for name, reason in REJECTIONS.items():
            company = (await db.execute(select(Company).where(Company.name.ilike(name)))).scalars().first()
            if not company:
                print(f"[skip, company not found] {name}")
                continue
            deals = (await db.execute(select(Deal).where(Deal.company_id == company.id))).scalars().all()
            for deal in deals:
                if deal.submission_status == "rejected":
                    print(f"[already rejected] {name}: {deal.amount_display}")
                    continue
                if deal.amount_usd:
                    company.total_funding_usd = max((company.total_funding_usd or 0.0) - deal.amount_usd, 0.0)
                deal.submission_status = "rejected"
                deal.rejection_reason = reason
                deal.reviewed_by = None
                deal.reviewed_at = datetime.utcnow()
                print(f"[rejected] {name}: {deal.amount_display} ({deal.date_announced})")
            await db.commit()

    print("Done.")


if __name__ == "__main__":
    asyncio.run(main())
