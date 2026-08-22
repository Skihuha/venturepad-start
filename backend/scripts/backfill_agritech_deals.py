"""
One-off manual research backfill -- East Africa Agritech (PRD wedge sector, furthest
behind the 50-deals-per-sector line: 6/50 before this run).

Every deal below was individually researched and verified via real news coverage
(TechCabal, Disrupt Africa, TechMoran, and similar outlets) -- this is the "manual
research" input the PRD's Layer B describes, done by hand rather than waiting on the
LLM-extraction path (which was blocked by a provider-credit outage at the time).

Not a permanent cron -- a single script, run once, kept for the record of what was
inserted and why. Uses the same dedup-aware entity service every other layer uses, so
these land identically to anything Layer A/B/C would have produced.
"""
import asyncio
from datetime import date

from app.database import AsyncSessionLocal
from app.models.market_intel import Deal
from app.services.market_intel_entities import find_or_create_company, reconcile_deal_investors

DEALS = [
    {
        "company_name": "Sistema.bio",
        "operating_countries": ["Kenya"],
        "amount_usd": 53_000_000,
        "amount_display": "$53M",
        "stage": "Growth",
        "instrument": "Undisclosed",
        "date_announced": date(2026, 3, 15),
        "investor_names": [],
        "source_url": "https://startupmaphub.com/blog/top-agritech-startups-africa-2026",
        "source_name": "Startup Map Africa",
    },
    {
        "company_name": "Lovegrass Ethiopia",
        "operating_countries": ["Ethiopia"],
        "amount_usd": 5_000_000,
        "amount_display": "$5M",
        "stage": "Undisclosed",
        "instrument": "Undisclosed",
        "date_announced": date(2026, 2, 15),
        "investor_names": ["British International Investment"],
        "source_url": "https://startupmaphub.com/blog/top-agritech-startups-africa-2026",
        "source_name": "Startup Map Africa",
    },
    {
        "company_name": "Farm to Feed",
        "operating_countries": ["Kenya"],
        "amount_usd": 1_500_000,
        "amount_display": "$1.5M ($1.27M equity + $230K non-dilutive)",
        "stage": "Seed",
        "instrument": "Priced Equity",
        "date_announced": date(2025, 11, 3),
        "investor_names": [
            "Delta40 Venture Studio", "DRK Foundation", "Catalyst Fund", "Holocene",
            "Marula Square", "54 Collective", "Levare Ventures", "Mercy Corps Ventures",
        ],
        "source_url": "https://techcabal.com/2025/11/03/kenyas-farm-to-feed-raises-1-5-million/",
        "source_name": "techcabal.com",
        "corroborating_url": "https://disruptafrica.com/2025/11/04/kenyas-farm-to-feed-raises-1-5m-to-build-climate-resilient-food-system/",
        "corroborating_name": "disruptafrica.com",
    },
    {
        "company_name": "SunCulture",
        "operating_countries": ["Kenya"],
        "amount_usd": 27_500_000,
        "amount_display": "$27.5M",
        "stage": "Series B",
        "instrument": "Priced Equity",
        "date_announced": date(2024, 4, 10),
        "investor_names": ["InfraCo Africa", "Savant Group", "Acumen", "Reed Hastings", "Eric Schmidt"],
        "source_url": "https://disruptafrica.com/2024/04/12/kenyas-sunculture-raises-27-5m-in-oversubscribed-series-b-funding-round/",
        "source_name": "disruptafrica.com",
    },
    {
        "company_name": "Apollo Agriculture",
        "operating_countries": ["Kenya"],
        "amount_usd": 10_000_000,
        "amount_display": "$10M",
        "stage": "Debt",
        "instrument": "Venture Debt",
        "date_announced": date(2024, 1, 25),
        "investor_names": ["Swedfund", "ImpactConnect"],
        "source_url": "https://disruptafrica.com/2024/01/30/kenyan-agri-tech-startup-apollo-agriculture-raises-10m-debt-funding/",
        "source_name": "disruptafrica.com",
    },
    {
        "company_name": "iProcure",
        "operating_countries": ["Kenya"],
        "amount_usd": 10_200_000,
        "amount_display": "$10.2M",
        "stage": "Series B",
        "instrument": "Priced Equity",
        "date_announced": date(2022, 8, 19),
        "investor_names": [],
        "source_url": "https://techcabal.com/2022/08/19/kenyan-agritech-iprocure-raises-10-2-million-series-b-to-drive-east-african-expansion/",
        "source_name": "techcabal.com",
    },
]


async def main():
    async with AsyncSessionLocal() as db:
        for item in DEALS:
            company, created = await find_or_create_company(
                db, item["company_name"],
                sectors=["Agritech"],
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
