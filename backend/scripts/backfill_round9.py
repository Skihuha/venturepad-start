"""
Round 9 manual research backfill -- Enterprise: Zeraki (1 deal).

This was a genuinely thin round, consistent with the diminishing-returns pattern flagged
to the founder before starting it. Real candidates researched and rejected:
  - GrowForMe ($500K, real) -- a pooled figure split across three companies with
    GrowForMe's individual share undisclosed; not precise enough to use.
  - Numida ($12.3M pre-Series A, very well documented) -- every source consistently
    calls it a fintech (unsecured working capital lending), not enterprise software;
    declined to force it into this sector just to pad the count, same discipline as
    excluding Kwara earlier.
  - Redbird Health Tech ($1.5M, real) -- confirmed Ghana-based, wrong region.
  - Fingo, Umba, Chipper Cash, Lipa Later (all real, well-documented) -- neobanks/BNPL,
    clearly fintech, and fintech is already well past its own 50-deal line so wasn't
    worth force-fitting elsewhere either.
  - Lipana, Odibooks -- real accounting-software startups but neither has an announced,
    dated funding round in public sources; both appear to be bootstrapped/self-funded.

Verified via TechCrunch, technext24.
Not a permanent cron -- uses the same dedup-aware entity service every other layer uses.
"""
import asyncio
from datetime import date

from app.database import AsyncSessionLocal
from app.models.market_intel import Deal
from app.services.market_intel_entities import find_or_create_company, reconcile_deal_investors

DEALS = [
    {
        "company_name": "Zeraki",
        "sector": "Enterprise",
        "operating_countries": ["Kenya"],
        "amount_usd": 1_800_000,
        "amount_display": "$1.8M",
        "stage": "Seed",
        "instrument": "Priced Equity",
        "date_announced": date(2022, 12, 8),
        "investor_names": [
            "Acumen Fund", "Save the Children Impact Investment Fund",
            "Verdant Frontiers Fintech", "Logos Ventures", "Nairobi Business Angels Network",
        ],
        "source_url": "https://techcrunch.com/2022/12/08/zeraki-a-kenyan-edtech-providing-digital-solutions-for-school-admin-raises-1-8m/",
        "source_name": "techcrunch.com",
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
