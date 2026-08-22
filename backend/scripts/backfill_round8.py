"""
Round 8 manual research backfill -- Cleantech (SunCulture, a new distinct round) and
Healthtech (Jacaranda Maternity).

One real candidate excluded this round: Angaza (pay-as-you-go solar software, $13.5M
Series B, well-documented) -- confirmed San Francisco headquartered, same reasoning
that already excluded CarePay, Vezeeta, and Renewvia. Xente (Uganda fintech
infrastructure) was also researched but skipped -- only a cumulative "$350K total
raised" figure could be confirmed, not a precise amount for its specific March 2023 round.

Verified via Disrupt Africa and Swedfund's own press release.
Not a permanent cron -- uses the same dedup-aware entity service every other layer uses.
"""
import asyncio
from datetime import date

from app.database import AsyncSessionLocal
from app.models.market_intel import Deal
from app.services.market_intel_entities import find_or_create_company, reconcile_deal_investors

DEALS = [
    {
        "company_name": "SunCulture",
        "sector": "Cleantech",
        "operating_countries": ["Kenya"],
        "amount_usd": 5_000_000,
        "amount_display": "$5M",
        "stage": "Growth",
        "instrument": "Priced Equity",
        "date_announced": date(2025, 9, 9),
        "investor_names": ["WaterEquity"],
        "source_url": "https://disruptafrica.com/2025/09/19/kenyan-solar-company-sun-culture-banks-5m-funding-from-waterequity/",
        "source_name": "disruptafrica.com",
    },
    {
        "company_name": "Jacaranda Maternity",
        "sector": "Healthtech",
        "operating_countries": ["Kenya"],
        "amount_usd": 600_000,
        "amount_display": "$600K (KES 77.6M)",
        "stage": "Growth",
        "instrument": "Priced Equity",
        "date_announced": date(2026, 3, 24),
        "investor_names": ["Swedfund"],
        "source_url": "https://www.swedfund.se/en/about-swedfund/news/swedfund-invests-in-jacaranda-maternity-to-expand-affordable-maternal-healthcare-in-kenya",
        "source_name": "swedfund.se",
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
