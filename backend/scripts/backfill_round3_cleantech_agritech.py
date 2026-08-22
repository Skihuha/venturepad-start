"""
Round 3 manual research backfill -- Cleantech (M-KOPA, two distinct rounds) and
Agritech (Wefarm, two distinct rounds), part of the "full V1" push.

Verified via TechCrunch and TechCabal/AgFunderNews-linked coverage.
Not a permanent cron -- uses the same dedup-aware entity service every other layer uses.
"""
import asyncio
from datetime import date

from app.database import AsyncSessionLocal
from app.models.market_intel import Deal
from app.services.market_intel_entities import find_or_create_company, reconcile_deal_investors

DEALS = [
    {
        "company_name": "M-KOPA",
        "sector": "Cleantech",
        "operating_countries": ["Kenya"],
        "amount_usd": 255_000_000,
        "amount_display": "$255M ($55M equity + $200M+ debt)",
        "stage": "Growth",
        "instrument": "Priced Equity",
        "date_announced": date(2023, 5, 15),
        "investor_names": [
            "Sumitomo Corporation", "Blue Haven Initiative", "Lightrock", "Broadscale Group",
            "Latitude", "Standard Bank", "IFC", "FMO", "British International Investment",
            "Lion's Head Global Partners", "Mirova SunFunder", "Nithio",
        ],
        "source_url": "https://techcrunch.com/2023/05/15/m-kopa-snaps-up-250m-debt-equity-for-its-asset-financing-platform/",
        "source_name": "techcrunch.com",
    },
    {
        "company_name": "M-KOPA",
        "sector": "Cleantech",
        "operating_countries": ["Kenya"],
        "amount_usd": 51_000_000,
        "amount_display": "$51M",
        "stage": "Debt",
        "instrument": "Venture Debt",
        "date_announced": date(2024, 6, 6),
        "investor_names": ["U.S. International Development Finance Corporation"],
        "source_url": "https://dabafinance.com/en/news/m-kopa-profit-2024-digital-finance-africa",
        "source_name": "dabafinance.com",
    },
    {
        "company_name": "Wefarm",
        "sector": "Agritech",
        "operating_countries": ["Kenya", "Uganda"],
        "amount_usd": 5_000_000,
        "amount_display": "$5M",
        "stage": "Seed",
        "instrument": "Priced Equity",
        "date_announced": date(2020, 12, 15),
        "investor_names": [
            "True Ventures", "Niklas Zennstrom", "Matt Mullenweg", "Bryan Meehan", "Norrsken Foundation",
        ],
        "source_url": "https://venturebeat.com/technology/agtech-startup-wefarm-secures-new-financing-round-led-by-true-ventures",
        "source_name": "venturebeat.com",
    },
    {
        "company_name": "Wefarm",
        "sector": "Agritech",
        "operating_countries": ["Kenya", "Uganda"],
        "amount_usd": 11_000_000,
        "amount_display": "$11M",
        "stage": "Series A+",
        "instrument": "Priced Equity",
        "date_announced": date(2021, 7, 1),
        "investor_names": ["True Ventures", "AgFunder", "June Fund", "LocalGlobe", "ADV", "Norrsken Foundation"],
        "source_url": "https://agfundernews.com/wefarm-gets-11m-series-a-funding-goes-from-sms-service-to-online-marketplace",
        "source_name": "agfundernews.com",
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
