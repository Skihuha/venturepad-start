"""
One-off manual research backfill -- East Africa Cleantech (PRD wedge sector, second
furthest behind the 50-deals-per-sector line after Agritech: 20/50 before this run).

Every deal below was individually researched and verified via real news coverage
(Disrupt Africa, TechMoran, Electrek, CleanTechnica, Citigroup's own press release, and
similar outlets) -- the PRD's Layer B "manual research" input, done by hand.

Not a permanent cron -- a single script, run once, kept for the record of what was
inserted and why. Uses the same dedup-aware entity service every other layer uses.
"""
import asyncio
from datetime import date

from app.database import AsyncSessionLocal
from app.models.market_intel import Deal
from app.services.market_intel_entities import find_or_create_company, reconcile_deal_investors

DEALS = [
    {
        "company_name": "Sun King",
        "operating_countries": ["Kenya"],
        "amount_usd": 156_000_000,
        "amount_display": "$156M",
        "stage": "Growth",
        "instrument": "Securitization",
        "date_announced": date(2025, 7, 28),
        "investor_names": [
            "Citi", "ABSA", "The Co-operative Bank of Kenya", "KCB Bank Kenya",
            "Stanbic Bank Kenya", "British International Investment", "FMO", "Norfund",
        ],
        "source_url": "https://www.citigroup.com/global/news/press-release/2025/citi-sun-king-securitization-deliver-solar-million-kenyans",
        "source_name": "citigroup.com",
        "corroborating_url": "https://www.bloomberg.com/news/articles/2025-07-28/sun-king-wins-citi-backed-loan-to-boost-kenya-solar-power-access",
        "corroborating_name": "bloomberg.com",
    },
    {
        "company_name": "BasiGo",
        "operating_countries": ["Kenya", "Rwanda"],
        "amount_usd": 42_000_000,
        "amount_display": "$42M",
        "stage": "Series A",
        "instrument": "Priced Equity",
        "date_announced": date(2024, 10, 15),
        "investor_names": ["Africa50", "British International Investment", "U.S. International Development Finance Corporation"],
        "source_url": "https://empowerafrica.com/basigo-secures-proparco-funding-to-drive-next-phase-of-electric-bus-growth-in-east-africa/",
        "source_name": "empowerafrica.com",
    },
    {
        "company_name": "Roam",
        "operating_countries": ["Kenya"],
        "amount_usd": 24_000_000,
        "amount_display": "$24M",
        "stage": "Series A",
        "instrument": "Priced Equity",
        "date_announced": date(2024, 2, 14),
        "investor_names": [
            "Equator Africa", "At One Ventures", "TES Ventures", "Renew Capital",
            "The World We Want", "One Small Planet", "U.S. International Development Finance Corporation",
        ],
        "source_url": "https://disruptafrica.com/2024/02/14/kenyan-electric-mobility-startup-roam-raises-24m-funding-for-pan-african-expansion/",
        "source_name": "disruptafrica.com",
        "corroborating_url": "https://techcrunch.com/2024/02/14/roam-raises-24m-series-a-funding/",
        "corroborating_name": "techcrunch.com",
    },
    {
        "company_name": "Ampersand",
        "operating_countries": ["Rwanda"],
        "amount_usd": 19_500_000,
        "amount_display": "$19.5M ($7.5M of which is debt)",
        "stage": "Series A",
        "instrument": "Priced Equity",
        "date_announced": date(2024, 1, 4),
        "investor_names": [
            "Ecosystem Integrity Fund", "Acumen", "Hard Edged Hope Fund", "Alphamundi VC",
            "TotalEnergies", "Beyond Capital Ventures", "Cygnum Capital",
        ],
        "source_url": "https://disruptafrica.com/2024/01/04/rwandan-e-bike-startup-ampersand-banks-19-5m-funding/",
        "source_name": "disruptafrica.com",
    },
    {
        "company_name": "Ampersand",
        "operating_countries": ["Rwanda"],
        "amount_usd": 2_000_000,
        "amount_display": "$2M",
        "stage": "Series A extension",
        "instrument": "Priced Equity",
        "date_announced": date(2024, 8, 29),
        "investor_names": ["AHL Venture Partners", "Everstrong Capital", "Beyond Capital Ventures"],
        "source_url": "https://weetracker.com/2024/08/29/rwanda-emobility-ampersand-usd-2mn-funding/",
        "source_name": "weetracker.com",
    },
]


async def main():
    async with AsyncSessionLocal() as db:
        for item in DEALS:
            company, created = await find_or_create_company(
                db, item["company_name"],
                sectors=["Cleantech"],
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
