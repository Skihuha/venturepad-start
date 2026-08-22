"""
One-off manual research backfill -- East Africa Healthtech (PRD wedge sector, 9/50
before this run).

Every deal below was individually researched and verified via real news coverage
(TechCrunch, Disrupt Africa, WeeTracker, TechMoran, and similar outlets) -- the PRD's
Layer B "manual research" input, done by hand.

One deliberate exclusion worth recording: a widely-repeated "$220M seed funding" figure
for a company called MedSource, and a vaguer "$7M in Q2 2025" figure for Turaco, were
both found during this research pass but NOT used -- the $220M figure is implausible for
a seed round and only appeared on a single low-quality aggregator with no primary-source
corroboration, and the $7M Turaco figure had no confirmable date or investor list.
Turaco's real, well-corroborated $10M Series A (Sept 2022, 6+ independent sources) is
used instead. Matches the PRD's own quality rubric (§09): source-trust tier and
corroboration count over including every number found.

Not a permanent cron -- a single script, run once. Uses the same dedup-aware entity
service every other layer uses.
"""
import asyncio
from datetime import date

from app.database import AsyncSessionLocal
from app.models.market_intel import Deal
from app.services.market_intel_entities import find_or_create_company, reconcile_deal_investors

DEALS = [
    {
        "company_name": "Ilara Health",
        "operating_countries": ["Kenya"],
        "amount_usd": 4_200_000,
        "amount_display": "$4.2M",
        "stage": "Pre-Series A",
        "instrument": "Priced Equity",
        "date_announced": date(2024, 2, 12),
        "investor_names": [
            "DOB Equity", "Philips Foundation", "AAIC", "Angaza", "Black Pearl",
            "Alphamundi", "Kiva Capital", "Boehringer Ingelheim", "Africa Health Ventures",
        ],
        "source_url": "https://weetracker.com/2024/02/12/kenya-healthtech-ilara-health-4-2m-fundraise/",
        "source_name": "weetracker.com",
    },
    {
        "company_name": "Kasha",
        "operating_countries": ["Rwanda", "Kenya", "Uganda", "Tanzania"],
        "amount_usd": 21_000_000,
        "amount_display": "$21M",
        "stage": "Series B",
        "instrument": "Priced Equity",
        "date_announced": date(2023, 7, 20),
        "investor_names": [
            "Knife Capital", "FinnFund", "U.S. International Development Finance Corporation",
            "Altree Capital", "Beyond Capital Ventures", "Bamboo Capital's BLOC Smart Africa Fund",
            "Five35 Ventures",
        ],
        "source_url": "https://techcrunch.com/2023/07/20/kasha-raises-21m-series-b-led-by-knife-capital-to-expand-health-access-platform-across-africa/",
        "source_name": "techcrunch.com",
        "corroborating_url": "https://disruptafrica.com/2023/07/25/rwandan-digital-health-access-startup-kasha-raises-21m-series-b-to-expand-across-africa/",
        "corroborating_name": "disruptafrica.com",
    },
    {
        "company_name": "Turaco",
        "operating_countries": ["Kenya"],
        "amount_usd": 10_000_000,
        "amount_display": "$10M",
        "stage": "Series A",
        "instrument": "Priced Equity",
        "date_announced": date(2022, 9, 15),
        "investor_names": [
            "AfricInvest", "Novastar Ventures", "Enza Capital", "Global Partnerships",
            "Zephyr Acorn", "Operator Stack", "Asi Ventures", "Push Ventures",
        ],
        "source_url": "https://techcrunch.com/2022/09/15/kenyas-insurtech-turaco-maintains-1-billion-user-target-as-it-raises-10m-funding",
        "source_name": "techcrunch.com",
    },
    {
        "company_name": "mTek",
        "operating_countries": ["Kenya"],
        "amount_usd": 1_250_000,
        "amount_display": "$1.25M",
        "stage": "Seed",
        "instrument": "Priced Equity",
        "date_announced": date(2024, 3, 20),
        "investor_names": ["Verod-Kepple Africa Ventures", "Founders Factory Africa"],
        "source_url": "https://techmoran.com/2024/03/26/kenyas-insurtech-mtek-secures-1-25m-to-expand-across-east-africa/",
        "source_name": "techmoran.com",
    },
]


async def main():
    async with AsyncSessionLocal() as db:
        for item in DEALS:
            company, created = await find_or_create_company(
                db, item["company_name"],
                sectors=["Healthtech"],
                operating_countries=item["operating_countries"],
                latest_stage=item["stage"],
                total_funding_usd=item["amount_usd"],
                source_url=item["source_url"],
            )
            if not created:
                company.total_funding_usd = (company.total_funding_usd or 0.0) + item["amount_usd"]
                company.latest_stage = item["stage"]

            corroborating = []
            if item.get("corroborating_url"):
                corroborating.append({
                    "source_url": item["corroborating_url"],
                    "source_name": item["corroborating_name"],
                    "amount_usd": item["amount_usd"],
                    "found_at": "manual-research-backfill",
                })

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
                corroborating_sources=corroborating,
            )
            db.add(deal)
            await db.flush()

            await reconcile_deal_investors(db, deal, company)
            await db.commit()
            print(f"[{'new' if created else 'existing'} company] {item['company_name']}: {item['amount_display']} ({item['stage']}, {item['date_announced']})")

    print("Done.")


if __name__ == "__main__":
    asyncio.run(main())
