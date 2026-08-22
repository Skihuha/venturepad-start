"""
Round 4 manual research backfill, part 2 -- Enterprise/B2B: Powered by People, two
distinct rounds (Kenya-based B2B marketplace/manufacturing tools for SMEs).

Quro Medical/Quro Health was also researched this round (a real $1.3M raise found via
a Shara Kenya search) but excluded -- it's a South African company, not East African,
despite an earlier round being led by Kenya-based Enza Capital.

Verified via TechCrunch and FinTech Futures.
Not a permanent cron -- uses the same dedup-aware entity service every other layer uses.
"""
import asyncio
from datetime import date

from app.database import AsyncSessionLocal
from app.models.market_intel import Deal
from app.services.market_intel_entities import find_or_create_company, reconcile_deal_investors

DEALS = [
    {
        "company_name": "Powered by People",
        "operating_countries": ["Kenya"],
        "amount_usd": 1_500_000,
        "amount_display": "$1.5M",
        "stage": "Seed",
        "instrument": "Priced Equity",
        "date_announced": date(2021, 3, 3),
        "investor_names": ["Matt Kalish", "TBD Angels"],
        "source_url": "https://www.fintechfutures.com/2021/03/kenyan-start-up-powered-by-people-raises-1-5m-seed-funding/",
        "source_name": "fintechfutures.com",
    },
    {
        "company_name": "Powered by People",
        "operating_countries": ["Kenya"],
        "amount_usd": 5_000_000,
        "amount_display": "$5M",
        "stage": "Seed",
        "instrument": "Priced Equity",
        "date_announced": date(2022, 3, 22),
        "investor_names": ["Susa Ventures", "Golden Ventures", "Flexport Ventures", "J Ventures"],
        "source_url": "https://techcrunch.com/2022/03/21/kenya-based-powered-by-people-gets-5-million-seed-to-scale-operations-of-its-wholesale-e-commerce-platform/",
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
