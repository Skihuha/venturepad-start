"""
Round 4 manual research backfill -- Enterprise/B2B: Chpter (1 deal).

This round's research pass on Healthtech turned up several real, well-documented
candidates that were deliberately NOT used -- worth recording why, since it's the same
quality discipline this whole series has applied:
  - CarePay / M-TIBA (multiple real rounds, EUR40M/10M/5M) -- CarePay International is
    Amsterdam-headquartered; M-TIBA operates in Kenya, but the company itself is Dutch,
    the same reasoning that excluded SeamlessHR (Nigerian) and Vezeeta (Egyptian) from
    other sectors -- this wedge tracks companies BY where they're based, not just where
    their product is used.
  - Lapaire (eyewear, two real 2024 rounds) -- sources conflict on HQ (Ivory Coast per
    Disrupt Africa vs. a Kenya-based founder narrative elsewhere); excluded on the same
    geographic-scope-discipline grounds rather than guess.
  - Daktari Smart -- an M-PESA Foundation CSR/philanthropic telemedicine program, not an
    actual startup funding round; doesn't belong in a deal database at all.
  - Neural Labs Africa ($50K UNICEF Venture Fund) -- real and in-scope, but no source
    gave a precise date; skipped rather than guess one.

Verified via TechCabal/Kenyan Wallstreet for the one deal that is included.
Not a permanent cron -- uses the same dedup-aware entity service every other layer uses.
"""
import asyncio
from datetime import date

from app.database import AsyncSessionLocal
from app.models.market_intel import Deal
from app.services.market_intel_entities import find_or_create_company, reconcile_deal_investors

DEALS = [
    {
        "company_name": "Chpter",
        "operating_countries": ["Kenya"],
        "amount_usd": 1_200_000,
        "amount_display": "$1.2M",
        "stage": "Pre-Seed",
        "instrument": "Priced Equity",
        "date_announced": date(2024, 9, 2),
        "investor_names": [
            "PANI", "Plesion Capital", "Techstars", "Norrsken", "Renew Capital", "ViKtoria Ventures",
        ],
        "source_url": "https://techcabal.com/2024/09/02/chpter-a-kenyan-e-commerce-startup-raises-1-2-million/",
        "source_name": "techcabal.com",
        "corroborating_url": "https://kenyanwallstreet.com/ai-startup-chpter-raises-us1-2mn-in-pre-seed-funding",
        "corroborating_name": "kenyanwallstreet.com",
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
