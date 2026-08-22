"""
Second manual research backfill round -- East Africa Enterprise/B2B (13/50 after round
1, part of the "full V1" push across all five wedge sectors).

Two of these three deals are the SAME company (MarketForce) across two rounds -- another
real example of Layer B's "full round history per company" pattern.

Verified via TechCrunch, Disrupt Africa, and AgFunderNews.
Not a permanent cron -- uses the same dedup-aware entity service every other layer uses.
"""
import asyncio
from datetime import date

from app.database import AsyncSessionLocal
from app.models.market_intel import Deal
from app.services.market_intel_entities import find_or_create_company, reconcile_deal_investors

DEALS = [
    {
        "company_name": "Wasoko",
        "operating_countries": ["Kenya", "Uganda", "Tanzania"],
        "amount_usd": 125_000_000,
        "amount_display": "$125M",
        "stage": "Series B",
        "instrument": "Priced Equity",
        "date_announced": date(2022, 3, 16),
        "investor_names": [
            "Tiger Global", "Avenir Growth Capital", "VNV Global", "Quona Capital",
            "4DX Ventures", "JAM Fund",
        ],
        "source_url": "https://techcrunch.com/2022/03/16/sokowatch-rebrands-to-wasoko-as-it-raises-125m-series-b-from-tiger-global-and-avenir/",
        "source_name": "techcrunch.com",
        "corroborating_url": "https://agfundernews.com/wasoko-closes-125m-series-b-for-its-pan-african-b2b-retail-platform",
        "corroborating_name": "agfundernews.com",
    },
    {
        "company_name": "MarketForce",
        "operating_countries": ["Kenya", "Uganda", "Tanzania"],
        "amount_usd": 40_000_000,
        "amount_display": "$40M",
        "stage": "Series A",
        "instrument": "Priced Equity",
        "date_announced": date(2022, 2, 15),
        "investor_names": [
            "V8 Capital Partners", "Ten13 VC", "SOSV Select Fund", "Vu Ventures",
            "Vastly Valuable Ventures", "Uncovered Fund", "Reflect Ventures",
            "Greenhouse Capital", "Century Oak Capital", "Remapped Ventures",
        ],
        "source_url": "https://www.africaprivateequitynews.com/p/kenyan-based-b2b-platform-raises-40m-series-a-funding",
        "source_name": "africaprivateequitynews.com",
    },
    {
        "company_name": "MarketForce",
        "operating_countries": ["Kenya", "Uganda", "Tanzania"],
        "amount_usd": 2_000_000,
        "amount_display": "$2M",
        "stage": "Pre-Series A",
        "instrument": "Priced Equity",
        "date_announced": date(2021, 7, 8),
        "investor_names": [
            "Y Combinator", "P1 Ventures", "V8 Capital", "Future Africa",
            "Greenhouse Capital", "Launch Africa", "Rebel Fund", "Remapped Ventures",
        ],
        "source_url": "https://techcrunch.com/2021/07/08/kenyas-marketforce-raises-2m-plans-to-focus-on-its-b2b-retail-marketplace-rejareja/",
        "source_name": "techcrunch.com",
        "corroborating_url": "https://disrupt-africa.com/2021/07/08/kenyas-marketforce-raises-2m-pre-series-a-to-scale-b2b-retail-marketplace/",
        "corroborating_name": "disrupt-africa.com",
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
