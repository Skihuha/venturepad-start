"""
Round 3 manual research backfill -- Enterprise/B2B: Jumba, two distinct rounds
(construction-materials B2B marketplace), part of the "full V1" push.

Verified via TechCrunch and 9+ other independent outlets for each round.
Not a permanent cron -- uses the same dedup-aware entity service every other layer uses.
"""
import asyncio
from datetime import date

from app.database import AsyncSessionLocal
from app.models.market_intel import Deal
from app.services.market_intel_entities import find_or_create_company, reconcile_deal_investors

DEALS = [
    {
        "company_name": "Jumba",
        "operating_countries": ["Kenya"],
        "amount_usd": 1_000_000,
        "amount_display": "$1M",
        "stage": "Pre-Seed",
        "instrument": "Priced Equity",
        "date_announced": date(2022, 6, 16),
        "investor_names": [
            "Enza Capital", "Seedstars International Ventures", "Chandaria Capital",
            "Future Africa", "Logos Ventures", "First Check Africa",
        ],
        "source_url": "https://disruptafrica.com/2022/06/17/kenyan-construction-tech-startup-jumba-raises-1m-pre-seed-round/",
        "source_name": "disruptafrica.com",
    },
    {
        "company_name": "Jumba",
        "operating_countries": ["Kenya"],
        "amount_usd": 4_500_000,
        "amount_display": "$4.5M",
        "stage": "Seed",
        "instrument": "Priced Equity",
        "date_announced": date(2023, 2, 19),
        "investor_names": [
            "LocalGlobe", "Enza Capital", "Foundamental", "Seedstars International Ventures",
            "Logos Ventures", "SpeedInvest", "First Check Africa",
        ],
        "source_url": "https://techcrunch.com/2023/02/19/jumba-a-kenyan-startup-simplifying-sourcing-of-construction-supplies-raises-4-5m/",
        "source_name": "techcrunch.com",
    },
]


async def main():
    async with AsyncSessionLocal() as db:
        for item in DEALS:
            company, created = await find_or_create_company(
                db, item["company_name"],
                sectors=["Enterprise"],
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
