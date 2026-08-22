"""
Round 6 manual research backfill -- mixed sectors.

Two real candidates researched this round were deliberately excluded:
  - Neural Labs Africa's widely-repeated "$10.1M raised" figure -- the listed
    "investors" (Qualcomm Make in Africa, Startupbootcamp AfriTech) are accelerator/
    program affiliations, not equity investors typically writing checks at that size;
    no dated press release corroborates a real $10.1M round. Treated the same as the
    MedSource "$220M seed" figure from an earlier round -- not used.
  - Renewvia Energy ($10M from Claritas Capital) -- confirmed Atlanta, GA headquartered
    (a US solar developer with African project offices, not an East African company);
    same reasoning that already excluded CarePay (Amsterdam) and Vezeeta (Egypt).

Verified via TechCrunch, Disrupt Africa, Villgro Africa/TechMoran.
Not a permanent cron -- uses the same dedup-aware entity service every other layer uses.
"""
import asyncio
from datetime import date

from app.database import AsyncSessionLocal
from app.models.market_intel import Deal
from app.services.market_intel_entities import find_or_create_company, reconcile_deal_investors

DEALS = [
    {
        "company_name": "The Pathology Network",
        "sector": "Healthtech",
        "operating_countries": ["Kenya"],
        "amount_usd": 50_000,
        "amount_display": "$50K",
        "stage": "Pre-Seed",
        "instrument": "Priced Equity",
        "date_announced": date(2020, 5, 13),
        "investor_names": ["Villgro Kenya"],
        "source_url": "https://villgroafrica.org/villgro-kenya-invests-50000-in-the-pathology-network/",
        "source_name": "villgroafrica.org",
    },
    {
        "company_name": "Sky.Garden",
        "sector": "Enterprise",
        "operating_countries": ["Kenya"],
        "amount_usd": 4_000_000,
        "amount_display": "$4M",
        "stage": "Series A",
        "instrument": "Priced Equity",
        "date_announced": date(2021, 6, 1),
        "investor_names": ["SANAD Fund for MSME", "Aavishkaar Capital", "Uncovered Fund", "KSK Angel Fund"],
        "source_url": "https://aavishkaarcapital.in/kenyan-e-commerce-startup-sky-garden-raises-4m-series-a-funding-round/",
        "source_name": "aavishkaarcapital.in",
    },
    {
        "company_name": "Copia Global",
        "sector": "Enterprise",
        "operating_countries": ["Kenya"],
        "amount_usd": 50_000_000,
        "amount_display": "$50M",
        "stage": "Series C",
        "instrument": "Priced Equity",
        "date_announced": date(2022, 1, 19),
        "investor_names": [
            "Goodwell Investments", "Zebu Investment Partners",
            "U.S. International Development Finance Corporation", "Koa Labs",
            "Lightrock", "DEG", "Perivoli Innovations",
        ],
        "source_url": "https://techcrunch.com/2022/01/18/kenyan-e-commerce-company-copia-global-raises-50m-to-ramp-up-african-expansion",
        "source_name": "techcrunch.com",
        "corroborating_url": "https://disrupt-africa.com/2022/01/20/kenyas-copia-global-raises-50m-series-c-to-ramp-up-african-expansion/",
        "corroborating_name": "disrupt-africa.com",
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
