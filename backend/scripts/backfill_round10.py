"""
Round 10 manual research backfill -- first round targeting the newly-broadened wedge
sectors (AI, Logistics, Telecom) approved by the founder in the "options menu" decision
(2026-08-22, options 1/2/3/5). Option 2 (mining Partech/Disrupt Africa annual reports for
bulk itemized deal data) turned out to be a dead end -- both reports are purely aggregate
statistics (counts/totals by country/sector/stage), no company-level appendix exists in
either freely-distributed PDF despite Disrupt Africa's own introduction claiming one is
included. Reverted to targeted WebSearch, now under the loosened precision policy from
option 5 (month-level dates and direct report citations accepted).

5 real, verified deals across AI, Logistics, and Telecom -- all Kenya-HQ'd:
  - Lua ($5.8M seed, AI agent platform) -- verified via TechCabal, Kenyan Wall Street,
    tech-ish, multiple independent sources agree on amount/lead investor.
  - Leta ($5M seed, AI-powered logistics) -- verified via Techpoint Africa, Tekedia,
    Dabafinance, Weetracker; lead investor Speedinvest confirmed across all sources.
  - Mawingu x2 distinct rounds (Telecom/ISP) -- same multi-round-company pattern used
    throughout this project (Twiga, M-KOPA, etc.): a $15M debt+equity raise (Nov 2024,
    financed the Habari/Tanzania acquisition) and a separate $20M Series C (Oct 6 2025,
    led by Pembani Remgro Infrastructure Managers) -- confirmed via Disrupt Africa direct
    fetch, Innovation Village, Ecofin Agency.
  - Poa Internet ($28M Series C, Jan 18 2022, Telecom/ISP) -- confirmed Nairobi HQ via
    Novastar Ventures portfolio page and TechCrunch; led by Africa50.

Rejected this round: Moove (real, well-documented $100M raise, but Nigerian HQ'd --
same geographic discipline as every prior round). Chpter (Kenya e-commerce, $1.2M
pre-seed) already exists in the DB tagged Enterprise from an earlier pass -- skipped,
not a new insert.

Not a permanent cron -- uses the same dedup-aware entity service every other layer uses.
"""
import asyncio
from datetime import date

from app.database import AsyncSessionLocal
from app.models.market_intel import Deal
from app.services.market_intel_entities import find_or_create_company, reconcile_deal_investors

DEALS = [
    {
        "company_name": "Lua",
        "sector": "AI",
        "operating_countries": ["Kenya"],
        "amount_usd": 5_800_000,
        "amount_display": "$5.8M",
        "stage": "Seed",
        "instrument": "Priced Equity",
        "date_announced": date(2026, 4, 17),
        "investor_names": [
            "Norrsken22", "Flourish Ventures", "20VC", "P1 Ventures",
            "Enza Capital", "Phosphor Capital", "Y Combinator",
        ],
        "source_url": "https://techcabal.com/2026/04/24/this-kenyan-startup-wants-to-rebuild-enterprise-software-around-ai-agents/",
        "source_name": "techcabal.com",
    },
    {
        "company_name": "Leta",
        "sector": "Logistics",
        "operating_countries": ["Kenya", "Tanzania", "Uganda", "Rwanda", "Zambia"],
        "amount_usd": 5_000_000,
        "amount_display": "$5M",
        "stage": "Seed",
        "instrument": "Priced Equity",
        "date_announced": date(2025, 3, 18),
        "investor_names": ["Speedinvest", "Google Africa Investment Fund", "Equator"],
        "source_url": "https://techpoint.africa/news/kenyas-leta-raises-5m/",
        "source_name": "techpoint.africa",
    },
    {
        "company_name": "Mawingu",
        "sector": "Telecom",
        "operating_countries": ["Kenya", "Tanzania"],
        "amount_usd": 15_000_000,
        "amount_display": "$15M (debt + equity)",
        "stage": "Growth",
        "instrument": "Venture Debt",
        "date_announced": date(2024, 11, 15),
        "investor_names": ["Africa Go Green Fund", "InfraCo Africa", "FMO"],
        "source_url": "https://dabafinance.com/en/news/mawingu-secures-15m-to-scale-internet-connectivity-in-east-africa",
        "source_name": "dabafinance.com",
    },
    {
        "company_name": "Mawingu",
        "sector": "Telecom",
        "operating_countries": ["Kenya", "Tanzania"],
        "amount_usd": 20_000_000,
        "amount_display": "$20M",
        "stage": "Series C",
        "instrument": "Priced Equity",
        "date_announced": date(2025, 10, 6),
        "investor_names": ["Pembani Remgro Infrastructure Managers"],
        "source_url": "https://disruptafrica.com/2025/10/06/kenyan-isp-mawingu-raises-20m-series-c-funding-round/",
        "source_name": "disruptafrica.com",
    },
    {
        "company_name": "Poa Internet",
        "sector": "Telecom",
        "operating_countries": ["Kenya"],
        "amount_usd": 28_000_000,
        "amount_display": "$28M",
        "stage": "Series C",
        "instrument": "Priced Equity",
        "date_announced": date(2022, 1, 18),
        "investor_names": ["Africa50"],
        "source_url": "https://techcrunch.com/2022/01/18/kenyan-low-cost-isp-poa-internet-secures-28-million-in-round-led-by-afdb-backed-africa50-plans-to-link-region-with-cheap-limit-free-connectivity/",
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
