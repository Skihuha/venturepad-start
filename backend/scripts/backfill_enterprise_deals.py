"""
One-off manual research backfill -- East Africa Enterprise/B2B SaaS (PRD wedge sector,
10/50 before this run).

Every deal below was individually researched and verified via real news coverage
(TechCrunch, TechCabal, Disrupt Africa, WeeTracker) -- the PRD's Layer B "manual
research" input, done by hand.

Two deliberate exclusions worth recording: SeamlessHR's well-documented $9M Series A
extension (Jan 2025) was found but NOT used -- it's a Nigerian company (West Africa),
outside this wedge's East Africa scope, however good the sourcing. Kwara's $3M seed
extension was also found but not used here -- every source describes it as a fintech
company (SACCO banking software), not enterprise software, and force-fitting it into
this sector to pad the count would contradict the PRD's own sector-normalization
principle (§09/normalize_sector: don't force genuinely out-of-scope items into a bucket).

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
        "company_name": "Sendy",
        "operating_countries": ["Kenya"],
        "amount_usd": 20_000_000,
        "amount_display": "$20M",
        "stage": "Series B",
        "instrument": "Priced Equity",
        "date_announced": date(2020, 1, 29),
        "investor_names": [
            "Atlantica Ventures", "Asia Africa Investment", "Sunu Capital",
            "Enza Capital", "VestedWorld", "Kepple Capital", "Toyota Tsusho",
        ],
        "source_url": "https://techcabal.com/2020/01/29/sendy-a-kenyan-logistics-startup-closes-20m-series-b-round/",
        "source_name": "techcabal.com",
        # Sendy shut down in 2023 -- real historical deal, kept for accurate record
        # (PitchBook/Briter-style databases include failed companies too), status flagged.
        "status": "shutdown",
    },
    {
        "company_name": "Amitruck",
        "operating_countries": ["Kenya"],
        "amount_usd": 4_000_000,
        "amount_display": "$4M",
        "stage": "Seed",
        "instrument": "Priced Equity",
        "date_announced": date(2022, 2, 1),
        "investor_names": [
            "Better Tomorrow Ventures", "Dynamo Ventures", "Rackhouse Ventures",
            "Flexport", "Knuru Capital", "Launch Africa Ventures", "Uncovered Fund",
        ],
        "source_url": "https://disruptafrica.com/2022/02/02/kenyan-logistics-startup-amitruck-raises-4m-seed-funding-to-accelerate-african-expansion/",
        "source_name": "disruptafrica.com",
    },
    {
        "company_name": "Fuzu",
        "operating_countries": ["Kenya", "Uganda"],
        "amount_usd": 3_860_000,
        "amount_display": "$3.86M (EUR3.4M)",
        "stage": "Series A",
        "instrument": "Priced Equity",
        "date_announced": date(2020, 3, 10),
        "investor_names": [
            "Sparkmind.vc", "Finnfund", "Cornerstone Enterprises", "Aucfan Incubate",
            "Seedstars International", "Kepple Africa Ventures", "Barona",
        ],
        "source_url": "https://disrupt-africa.com/2020/03/10/kenyan-recruitment-startup-fuzu-bags-3-86m-series-a-investment/",
        "source_name": "disrupt-africa.com",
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
                status=item.get("status", "operating"),
            )
            if not created:
                company.total_funding_usd = (company.total_funding_usd or 0.0) + item["amount_usd"]
                company.latest_stage = item["stage"]
                if item.get("status"):
                    company.status = item["status"]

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
