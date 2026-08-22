"""
Second manual research backfill round -- East Africa Agritech (11/50 after round 1,
part of the "full V1" push across all five wedge sectors).

Three of these four deals are the SAME company (Twiga Foods) across three different
years -- a real demonstration of Layer B's "full round history per company" design
(PRD §10): 2020's IFC debt facility, 2021's Series C, and 2023's convertible bond are
three genuinely distinct, separately-sourced rounds, not the same deal counted thrice.

Verified via TechCrunch, TechCabal, Global AgInvesting, and IFC's own disclosure page.
Not a permanent cron -- uses the same dedup-aware entity service every other layer uses.
"""
import asyncio
from datetime import date

from app.database import AsyncSessionLocal
from app.models.market_intel import Deal
from app.services.market_intel_entities import find_or_create_company, reconcile_deal_investors

DEALS = [
    {
        "company_name": "Twiga Foods",
        "operating_countries": ["Kenya"],
        "amount_usd": 30_000_000,
        "amount_display": "$30M",
        "stage": "Debt",
        "instrument": "Venture Debt",
        "date_announced": date(2020, 10, 29),
        "investor_names": ["IFC", "Kenya Commercial Bank"],
        "source_url": "https://afrikanheroes.com/2020/10/30/two-months-after-seeking-funding-twiga-foods-secures-30m-from-ifc/",
        "source_name": "afrikanheroes.com",
        "corroborating_url": "https://disclosures.ifc.org/project-detail/SII/43108/twiga-foods-ltd",
        "corroborating_name": "disclosures.ifc.org",
    },
    {
        "company_name": "Twiga Foods",
        "operating_countries": ["Kenya"],
        "amount_usd": 50_000_000,
        "amount_display": "$50M",
        "stage": "Series C",
        "instrument": "Priced Equity",
        "date_announced": date(2021, 11, 1),
        "investor_names": [
            "Creadev", "OP Finnfund Global", "Endeavor Catalyst Fund",
            "TLcom Capital", "IFC Ventures", "DOB Equity", "Juven",
        ],
        "source_url": "https://globalaginvesting.com/kenyas-twiga-raises-50m-series-c/",
        "source_name": "globalaginvesting.com",
        "corroborating_url": "https://www.globalprivatecapital.org/newsroom/creadev-leads-usd50m-series-c-for-kenyas-twiga-foods/",
        "corroborating_name": "globalprivatecapital.org",
    },
    {
        "company_name": "Twiga Foods",
        "operating_countries": ["Kenya"],
        "amount_usd": 35_000_000,
        "amount_display": "$35M",
        "stage": "Debt",
        "instrument": "Convertible Note",
        "date_announced": date(2023, 11, 28),
        "investor_names": ["Creadev", "Juven", "TLcom Capital", "DOB Equity"],
        "source_url": "https://techcabal.com/2023/12/18/twiga-ceo-closed-a-35-million-d/",
        "source_name": "techcabal.com",
        "corroborating_url": "https://techcabal.com/2023/11/28/twiga-foods-new-funding/",
        "corroborating_name": "techcabal.com",
    },
    {
        "company_name": "Emata",
        "operating_countries": ["Uganda"],
        "amount_usd": 2_400_000,
        "amount_display": "$2.4M ($800K equity + $1.6M on-lending capital)",
        "stage": "Seed",
        "instrument": "Priced Equity",
        "date_announced": date(2023, 9, 14),
        "investor_names": [
            "African Renaissance Partners", "Norrsken Accelerator", "Zephyr Acorn",
            "Marcus Bostrom", "Draper Richards Kaplan Foundation",
        ],
        "source_url": "https://techcabal.com/2023/09/14/ugandan-startup-emata-raises-2-4-million-in-seed-round/",
        "source_name": "techcabal.com",
        "corroborating_url": "https://disruptafrica.com/2023/09/18/ugandan-agri-loans-startup-emata-raises-2-4m-seed-funding-round/",
        "corroborating_name": "disruptafrica.com",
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
