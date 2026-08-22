"""
Round 12 -- FIRST round under the founder's continent-wide scope expansion
(2026-08-22): "add the scope of startups to all of Africa" and "increase scope
of investors to worldwide but investing in Africa". This supersedes the
East-Africa-only geographic discipline that governed rounds 1-11 (documented
extensively in memory/PRD -- SeamlessHR/Nigeria, Vezeeta/Egypt, Complete
Farmer/Ghana, and Moove/Nigeria were all previously found, verified as real,
and explicitly REJECTED purely for being outside East Africa).

This round re-admits three of those real, already-verified, already-cited
companies with their full round histories (a free, no-new-research win since
the underlying research was already done in earlier rounds) -- plus a fresh
sanity check on each since time has passed:

  - SeamlessHR (Nigeria, Enterprise/HR-tech) -- TWO distinct rounds: $10M
    Series A (Jan 12 2022, TLcom/Capria/Lateral Frontiers/Ingressive
    Capital/Enza Capital) + $9M Series A extension (Jan 20 2025, Gates
    Foundation + Helios Digital Ventures). The company already existed as a
    stub in the DB (created by Layer A's TLcom portfolio scrape, 0 deals
    attached) -- both rounds now attached to that existing row.
  - Vezeeta (Egypt, Healthtech) -- $40M Series D, Feb 11 2020, led by Gulf
    Capital with STV, BECO Capital, Silicon Badia, VNV Global, CE-Ventures,
    Endeavor Catalyst. (A separate Oct 2022 round exists but the amount was
    never disclosed in any source -- excluded per the standing precision
    discipline, which loosened to month-level dates, not to undisclosed
    amounts.)
  - Complete Farmer (Ghana, Agritech) -- TWO distinct rounds: $10.4M
    pre-Series A ($7M equity + $3.4M debt, Sep 20 2023, co-led by Acumen
    Resilient Agriculture Fund + Alitheia Capital, with Proparco, Newton
    Partners, VestedWorld, Sahel Capital, Alpha Mundi, Global Social Impact
    Investments) + $5M debt financing (Aug 28 2025, Symbiotics).

Note: Moove (Nigeria) was NOT re-added here -- it already exists in the DB
with real deal data from the automated Layer C news cron (2 deal rows, ~$250M
each, Aug 2026), so no action needed; worth a future look at whether those
two rows are genuine distinct tranches or an accidental near-duplicate from
the cron (same company, 15 days apart, one "Undisclosed" one "Series" --
plausibly a real bridge-then-close pattern, not touched in this round).

Going forward, all rounds should research across all of Africa, not just
East Africa -- HQ-in-Africa and a real, precisely-dated round remain hard
requirements; only the East-Africa-only geographic restriction is lifted.

Not a permanent cron -- uses the same dedup-aware entity service every other layer uses.
"""
import asyncio
from datetime import date

from app.database import AsyncSessionLocal
from app.models.market_intel import Deal
from app.services.market_intel_entities import find_or_create_company, reconcile_deal_investors

DEALS = [
    {
        "company_name": "SeamlessHR",
        "sector": "Enterprise",
        "operating_countries": ["Nigeria"],
        "amount_usd": 10_000_000,
        "amount_display": "$10M",
        "stage": "Series A",
        "instrument": "Priced Equity",
        "date_announced": date(2022, 1, 12),
        "investor_names": ["TLcom Capital", "Capria Ventures", "Lateral Frontiers", "Ingressive Capital", "Enza Capital"],
        "source_url": "https://techcrunch.com/2022/01/12/nigerias-seamlesshr-raises-10m-to-expand-hr-and-payroll-solutions-across-africa/",
        "source_name": "techcrunch.com",
    },
    {
        "company_name": "SeamlessHR",
        "sector": "Enterprise",
        "operating_countries": ["Nigeria"],
        "amount_usd": 9_000_000,
        "amount_display": "$9M (Series A extension)",
        "stage": "Series A",
        "instrument": "Priced Equity",
        "date_announced": date(2025, 1, 20),
        "investor_names": ["Gates Foundation", "Helios Digital Ventures"],
        "source_url": "https://techcabal.com/2025/01/20/seamlesshr-raises-9-million-series-a-extension/",
        "source_name": "techcabal.com",
    },
    {
        "company_name": "Vezeeta",
        "sector": "Healthtech",
        "operating_countries": ["Egypt"],
        "amount_usd": 40_000_000,
        "amount_display": "$40M",
        "stage": "Series D",
        "instrument": "Priced Equity",
        "date_announced": date(2020, 2, 11),
        "investor_names": ["Gulf Capital", "STV", "BECO Capital", "Silicon Badia", "VNV Global", "CE-Ventures", "Endeavor Catalyst"],
        "source_url": "https://www.gulfcapital.com/2020/02/gulf-capital-leads-us-40-million-series-d-investment-round-in-vezeeta",
        "source_name": "gulfcapital.com",
    },
    {
        "company_name": "Complete Farmer",
        "sector": "Agritech",
        "operating_countries": ["Ghana"],
        "amount_usd": 10_400_000,
        "amount_display": "$10.4M ($7M equity + $3.4M debt)",
        "stage": "Pre-Series A",
        "instrument": "Priced Equity",
        "date_announced": date(2023, 9, 20),
        "investor_names": [
            "Acumen Resilient Agriculture Fund", "Alitheia Capital", "Proparco",
            "Newton Partners", "VestedWorld", "Sahel Capital", "Alpha Mundi Group",
            "Global Social Impact Investments",
        ],
        "source_url": "https://techcrunch.com/2023/09/20/ghanas-complete-farmer-which-connects-farmers-to-global-food-buyers-raises-10-4m/",
        "source_name": "techcrunch.com",
    },
    {
        "company_name": "Complete Farmer",
        "sector": "Agritech",
        "operating_countries": ["Ghana"],
        "amount_usd": 5_000_000,
        "amount_display": "$5M (debt)",
        "stage": "Growth",
        "instrument": "Venture Debt",
        "date_announced": date(2025, 8, 28),
        "investor_names": ["Symbiotics"],
        "source_url": "https://techmoran.com/2025/08/28/ghanas-complete-farmer-raises-5-million-to-drive-innovation-productivity/",
        "source_name": "techmoran.com",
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
