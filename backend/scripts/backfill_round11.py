"""
Round 11 manual research backfill -- E-commerce and Logistics, the two furthest-behind
of the 10 wedge sectors after round 10.

2 real, verified deals:
  - ShopZetu ($1M pre-seed, Jun 2023, E-commerce -- fashion/beauty/home-decor marketplace)
    -- verified via TechCrunch, corroborated by Yahoo Finance syndication of the same
    story. Led by Chui Ventures with Launch Africa, Roselake Ventures, Logos Ventures.
  - Lori Systems ($2M bridge round, Apr 21 2025, Logistics -- freight/trucking) --
    verified via Dabafinance; a steep down-round from its 2020 peak $120M valuation,
    kept as an accurate historical record per the same discipline applied to Sendy's
    2023 shutdown in round 4.

Rejected this round: Kilimall (real, but only a vague undated "$10M raised" aggregate
figure from Crunchbase-style trackers, no precise dated round found -- fails even the
loosened precision bar from option 5, which still requires a real dated round, just not
necessarily day-precision). Africa's Talking ($8.6M Series A) -- real and well-documented
but from April 2018, outside the 2020-2026 active target range, and its only more-recent
activity is a vague "Incubator/Accelerator round" with conflicting aggregate totals
($8.62M vs $14.62M) across sources -- not a clean citable round. Sky.Garden's "Kshs 250M
Lipa Later boost" -- appears to be an internal reinvestment by its acquirer (Lipa Later
bought Sky.Garden in Dec 2022) rather than a new third-party funding round; Sky.Garden's
real Series A is already in the DB from round 6. BRCK -- last real funding found was a
2016 round, no dated 2020+ round located. KeleleGo (Uganda logistics) -- real company,
no funding amount/date found in any source searched.

Also confirmed this round: africathebigdeal.com is unreachable from this environment
(WebFetch and the browser tool both fail with connection errors on the root domain and
on direct PDF links; archive.org is also blocked here) -- the founder was told this and
would need to fetch their free "Round-Up" PDFs (ATBD-H1-2024-Round-Up.pdf, ATBD-2024-
Round-Up.pdf, ATBD-H1-2025-Round-Up.pdf, found via search, hosted on their own domain
outside the $249 paywall) from their own browser and hand the file over directly if this
route is worth pursuing further -- unlike Partech/Disrupt Africa, Big Deal's own product
is granular per-deal data, so these might actually contain a real itemized list.

Not a permanent cron -- uses the same dedup-aware entity service every other layer uses.
"""
import asyncio
from datetime import date

from app.database import AsyncSessionLocal
from app.models.market_intel import Deal
from app.services.market_intel_entities import find_or_create_company, reconcile_deal_investors

DEALS = [
    {
        "company_name": "ShopZetu",
        "sector": "E-commerce",
        "operating_countries": ["Kenya"],
        "amount_usd": 1_000_000,
        "amount_display": "$1M",
        "stage": "Pre-seed",
        "instrument": "Priced Equity",
        "date_announced": date(2023, 6, 27),
        "investor_names": ["Chui Ventures", "Launch Africa", "Roselake Ventures", "Logos Ventures"],
        "source_url": "https://techcrunch.com/2023/06/27/shopzetu-raises-pre-seed-funding-to-fuel-growth-of-its-fashion-marketplace-beyond-kenya/",
        "source_name": "techcrunch.com",
    },
    {
        "company_name": "Lori Systems",
        "sector": "Logistics",
        "operating_countries": ["Kenya", "Nigeria", "Uganda"],
        "amount_usd": 2_000_000,
        "amount_display": "$2M (bridge round)",
        "stage": "Bridge",
        "instrument": "Priced Equity",
        "date_announced": date(2025, 4, 21),
        "investor_names": ["Delta40", "Future Africa", "FP Capital"],
        "source_url": "https://dabafinance.com/en/news/lori-systems-raises-2m-at-deep-discount-amid-logistics-pivot",
        "source_name": "dabafinance.com",
    },
]


async def main():
    async with AsyncSessionLocal() as db:
        for item in DEALS:
            company, created = await find_or_create_company(
                db, item["company_name"],
                sectors=[item["sector"]],
                operating_countries=item["operating_countries"],
                latest_stage=item["stage"],
                total_funding_usd=item["amount_usd"],
                source_url=item["source_url"],
            )
            if not created:
                company.total_funding_usd = (company.total_funding_usd or 0.0) + item["amount_usd"]
                company.latest_stage = item["stage"]

            deal = Deal(
                company_id=company.id,
                amount_usd=item["amount_usd"],
                amount_display=item["amount_display"],
                currency="USD",
                stage=item["stage"],
                instrument=item["instrument"],
                date_announced=item["date_announced"],
                investor_names=item["investor_names"],
                source_url=item["source_url"],
                source_name=item["source_name"],
            )
            db.add(deal)
            await db.flush()

            await reconcile_deal_investors(db, deal, company)
            await db.commit()
            print(f"[{'new' if created else 'existing'} company] {item['company_name']}: {item['amount_display']} ({item['stage']}, {item['date_announced']})")

    print("Done.")


if __name__ == "__main__":
    asyncio.run(main())
