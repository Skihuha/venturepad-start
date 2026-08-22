"""
Round 14 -- third round under the all-of-Africa scope, targeting Telecom and
Logistics (tied furthest-behind after round 13), plus one Mobility round attached
to an existing company.

4 real, verified deals:
  - Termii (Nigeria, Telecom -- API-based customer engagement/messaging
    infrastructure: SMS, voice, tokens) -- $3.65M, Jun 12 2023, led by Ventures
    Platform with FinTech Collective, Launch Africa Ventures, and a long tail of
    smaller funds/angels.
  - Trella (Egypt, Logistics -- digital freight/trucking marketplace) -- $42M
    ($30M equity + $12M debt), Jun 21 2021, equity led by Maersk Growth + Raed
    Ventures, debt from Lendable.
  - Gozem (Togo, Mobility -- ride-hailing/super-app) -- a SECOND distinct round
    attached to the existing company row: $5M Series A, Dec 1 2021 (the existing
    DB row only had a single $24.5M "Undisclosed" deal dated Apr 2026, which
    doesn't cleanly match either this Series A or the real $30M Feb 2025 Series B
    found this round -- the $30M Series B was deliberately NOT added to avoid
    risking a near-duplicate of that existing row; only the clearly-distinct,
    older Series A was added).
  - Taager (Egypt, E-commerce -- social e-commerce/dropshipping platform) --
    $6.75M pre-Series B, Feb 12 2025, led by Norrsken22 with Endeavor Catalyst,
    Beltone VC, and existing investors 4DX Ventures, RAED Ventures, BECO Capital,
    Breyer Capital. (Found while searching "logistics" -- every source describes
    it as e-commerce/dropshipping, not logistics, so classified honestly rather
    than force-fit into the sector I was searching for.)

Rejected this round: Kobo360's real, well-documented $30M round -- from August
2019, outside the 2020-2026 active range.

Not a permanent cron -- uses the same dedup-aware entity service every other layer uses.
"""
import asyncio
from datetime import date

from app.database import AsyncSessionLocal
from app.models.market_intel import Deal
from app.services.market_intel_entities import find_or_create_company, reconcile_deal_investors

DEALS = [
    {
        "company_name": "Termii",
        "sector": "Telecom",
        "operating_countries": ["Nigeria"],
        "amount_usd": 3_650_000,
        "amount_display": "$3.65M",
        "stage": "Seed",
        "instrument": "Priced Equity",
        "date_announced": date(2023, 6, 12),
        "investor_names": ["Ventures Platform", "FinTech Collective", "Launch Africa Ventures"],
        "source_url": "https://techcrunch.com/2023/06/12/nigerias-termii-to-launch-mobile-app-and-scale-customer-engagement-business-with-new-funding/",
        "source_name": "techcrunch.com",
    },
    {
        "company_name": "Trella",
        "sector": "Logistics",
        "operating_countries": ["Egypt"],
        "amount_usd": 42_000_000,
        "amount_display": "$42M ($30M equity + $12M debt)",
        "stage": "Series A",
        "instrument": "Priced Equity",
        "date_announced": date(2021, 6, 21),
        "investor_names": ["Maersk Growth", "Raed Ventures", "Algebra Ventures", "Vision Ventures", "Next Billion Ventures", "Venture Souq", "Foundation Ventures", "Flexport", "Lendable"],
        "source_url": "https://www.wamda.com/2021/06/egypt-freight-startup-trella-raises-42-million-fund",
        "source_name": "wamda.com",
    },
    {
        "company_name": "Gozem",
        "sector": "Mobility",
        "operating_countries": ["Togo", "Benin", "Gabon", "Cameroon"],
        "amount_usd": 5_000_000,
        "amount_display": "$5M",
        "stage": "Series A",
        "instrument": "Priced Equity",
        "date_announced": date(2021, 12, 1),
        "investor_names": ["AAIC", "Thunes", "Momentum Ventures", "Innoport Ventures", "CMC Ventures", "Liil Ventures"],
        "source_url": "https://techcrunch.com/2021/12/01/francophone-african-super-app-gozem-grabs-5m-to-expand-and-offer-more-services/",
        "source_name": "techcrunch.com",
    },
    {
        "company_name": "Taager",
        "sector": "E-commerce",
        "operating_countries": ["Egypt"],
        "amount_usd": 6_750_000,
        "amount_display": "$6.75M",
        "stage": "Pre-Series B",
        "instrument": "Priced Equity",
        "date_announced": date(2025, 2, 12),
        "investor_names": ["Norrsken22", "Endeavor Catalyst", "Beltone VC", "4DX Ventures", "RAED Ventures", "BECO Capital", "Breyer Capital"],
        "source_url": "https://www.wamda.com/2025/02/67-5-million-pre-series-b-funding-round-taager-sets-sights-mena-growth",
        "source_name": "wamda.com",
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
                if not company.operating_countries:
                    company.operating_countries = item["operating_countries"]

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
