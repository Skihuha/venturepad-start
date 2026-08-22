"""
Round 7 manual research backfill -- Agritech (Shamba Pride, two rounds) and
Healthtech (Afya Rekod).

Verified via Disrupt Africa, TechCabal, HapaKenya.
Not a permanent cron -- uses the same dedup-aware entity service every other layer uses.
"""
import asyncio
from datetime import date

from app.database import AsyncSessionLocal
from app.models.market_intel import Deal
from app.services.market_intel_entities import find_or_create_company, reconcile_deal_investors

DEALS = [
    {
        "company_name": "Shamba Pride",
        "sector": "Agritech",
        "operating_countries": ["Kenya"],
        "amount_usd": 1_100_000,
        "amount_display": "$1.1M",
        "stage": "Seed",
        "instrument": "Priced Equity",
        "date_announced": date(2021, 11, 1),
        "investor_names": ["Seedstars Africa Ventures", "Gray Matters Capital"],
        "source_url": "https://hapakenya.com/2021/11/01/shamba-pride-secures-ksh-122m-funding-round-led-by-seedstars-africa-ventures-gray-matters-capital/",
        "source_name": "hapakenya.com",
    },
    {
        "company_name": "Shamba Pride",
        "sector": "Agritech",
        "operating_countries": ["Kenya"],
        "amount_usd": 3_700_000,
        "amount_display": "$3.7M ($2M loan + $1.7M equity)",
        "stage": "Pre-Series A",
        "instrument": "Priced Equity",
        "date_announced": date(2024, 1, 23),
        "investor_names": ["EDFI AgriFI", "Seedstars Africa Ventures"],
        "source_url": "https://disruptafrica.com/2024/01/24/kenyan-agri-tech-startup-shamba-pride-raises-3-7m-pre-series-a-funding-round/",
        "source_name": "disruptafrica.com",
    },
    {
        "company_name": "Afya Rekod",
        "sector": "Healthtech",
        "operating_countries": ["Kenya"],
        "amount_usd": 2_000_000,
        "amount_display": "$2M",
        "stage": "Seed",
        "instrument": "Priced Equity",
        "date_announced": date(2022, 2, 2),
        "investor_names": ["MaC Venture Capital", "Next Chymia"],
        "source_url": "https://techcabal.com/2022/02/02/kenyas-afya-rekod-raises-2m-seed-funding-to-digitise-health-record/",
        "source_name": "techcabal.com",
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
