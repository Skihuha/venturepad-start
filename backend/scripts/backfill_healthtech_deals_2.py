"""
Second manual research backfill round -- East Africa Healthtech (12/50 after round 1,
part of the "full V1" push across all five wedge sectors).

Two of these three deals are the SAME company (Zuri Health) across two rounds.

Verified via TechTrendsKE, NextBillion, and Disrupt Africa. One deal (Zuri's July 2023
round) has an undisclosed amount -- kept anyway per PRD §08's Minimum tier (company +
amount-or-undisclosed + rough date + one source is enough to be worth recording).

Not a permanent cron -- uses the same dedup-aware entity service every other layer uses.
"""
import asyncio
from datetime import date

from app.database import AsyncSessionLocal
from app.models.market_intel import Deal
from app.services.market_intel_entities import find_or_create_company, reconcile_deal_investors

DEALS = [
    {
        "company_name": "MyDawa",
        "operating_countries": ["Kenya"],
        "amount_usd": 9_600_000,
        "amount_display": "$9.6M",
        "stage": "Series B",
        "instrument": "Priced Equity",
        "date_announced": date(2025, 4, 30),
        "investor_names": ["IFU", "Alta Semper", "AAIC Investment", "Creadev", "Ohara Pharmaceutical"],
        "source_url": "https://disruptafrica.com/2025/05/01/kenyan-e-health-startup-mydawa-secures-undisclosed-funding-round-for-expansion/",
        "source_name": "disruptafrica.com",
        "corroborating_url": "https://startup-weekly.com/Kenyan-online-pharmacy-MYDAWA-raises-9-6m-funding-to-expand-across-East-Africa/",
        "corroborating_name": "startup-weekly.com",
    },
    {
        "company_name": "Zuri Health",
        "operating_countries": ["Kenya"],
        "amount_usd": 1_300_000,
        "amount_display": "$1.3M",
        "stage": "Pre-Seed",
        "instrument": "Priced Equity",
        "date_announced": date(2022, 5, 18),
        "investor_names": [
            "DOB Equity", "Launch Africa Ventures", "Founders Factory Africa",
            "V8 Capital", "Platform Capital", "Villgro Africa", "Asime Ventures", "Salik Family Trust",
        ],
        "source_url": "https://techtrendske.co.ke/2022/05/19/healthtech-startup-zuri-health-raises-1-3-m-funding-to-expand-across-africa/",
        "source_name": "techtrendske.co.ke",
    },
    {
        "company_name": "Zuri Health",
        "operating_countries": ["Kenya"],
        "amount_usd": None,
        "amount_display": "Undisclosed",
        "stage": "Seed",
        "instrument": "Priced Equity",
        "date_announced": date(2023, 7, 31),
        "investor_names": ["Five35 Ventures"],
        "source_url": "https://disruptafrica.com/2023/07/24/kenyan-startup-zuri-health-secures-additional-funding-to-help-it-scale/",
        "source_name": "disruptafrica.com",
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
                total_funding_usd=item["amount_usd"] or 0.0,
                source_url=item["source_url"],
            )
            if not created and item["amount_usd"]:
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
