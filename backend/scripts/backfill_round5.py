"""
Round 5 manual research backfill -- mixed sectors, prioritizing Healthtech (stuck at
15/50 for two rounds running).

Verified via TechCrunch, Disrupt Africa, FinTech Futures, pv magazine. One real
namespace-collision catch worth recording: an earlier search surfaced a "$15M Flare
funding round led by Inovia Capital" that looked like a match for Flare Kenya
(ambulance-dispatch startup) -- a follow-up, more specific search confirmed that figure
actually belongs to an unrelated Canadian cybersecurity company also named Flare. Flare
Kenya's real funding is much smaller (~$150-300K) and wasn't used this round.

Not a permanent cron -- uses the same dedup-aware entity service every other layer uses.
"""
import asyncio
from datetime import date

from app.database import AsyncSessionLocal
from app.models.market_intel import Deal
from app.services.market_intel_entities import find_or_create_company, reconcile_deal_investors

DEALS = [
    {
        "company_name": "Rocket Health",
        "sector": "Healthtech",
        "operating_countries": ["Uganda"],
        "amount_usd": 5_000_000,
        "amount_display": "$5M",
        "stage": "Series A",
        "instrument": "Priced Equity",
        "date_announced": date(2022, 3, 7),
        "investor_names": ["Creadev", "Grenfell Holdings", "LoftyInc Capital Management"],
        "source_url": "https://disruptafrica.com/2022/03/07/ugandas-rocket-health-raises-5m-series-a-round-to-accelerate-east-african-expansion/",
        "source_name": "disruptafrica.com",
    },
    {
        "company_name": "Pula",
        "sector": "Agritech",
        "operating_countries": ["Kenya"],
        "amount_usd": 6_000_000,
        "amount_display": "$6M",
        "stage": "Series A",
        "instrument": "Priced Equity",
        "date_announced": date(2021, 1, 25),
        "investor_names": ["TLcom Capital", "Women's World Banking"],
        "source_url": "https://techcrunch.com/2021/01/25/kenyan-insurtech-startup-pula-raises-6m-series-a-led-by-tlcom-capital/",
        "source_name": "techcrunch.com",
    },
    {
        "company_name": "Pula",
        "sector": "Agritech",
        "operating_countries": ["Kenya"],
        "amount_usd": 20_000_000,
        "amount_display": "$20M",
        "stage": "Series B",
        "instrument": "Priced Equity",
        "date_announced": date(2024, 4, 17),
        "investor_names": ["BlueOrchard", "IFC", "GAFSP"],
        "source_url": "https://disruptafrica.com/2024/04/17/kenyan-agri-tech-startup-pula-raises-20m-series-b-funding-round/",
        "source_name": "disruptafrica.com",
    },
    {
        "company_name": "Bboxx",
        "sector": "Cleantech",
        "operating_countries": ["Kenya"],
        "amount_usd": 13_400_000,
        "amount_display": "KES1.6B (EUR12.3M)",
        "stage": "Debt",
        "instrument": "Venture Debt",
        "date_announced": date(2022, 1, 25),
        "investor_names": [],
        "source_url": "https://www.pv-magazine.com/2022/01/25/bboxx-secures-funds-for-90000-solar-home-systems-in-kenya/",
        "source_name": "pv-magazine.com",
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
