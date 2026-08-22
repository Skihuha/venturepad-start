"""
Round 13 -- second round under the all-of-Africa scope, targeting E-commerce and AI
(still two of the furthest-behind sectors). Sourced via open WebSearch (not the 3
newsletters the founder flagged this round -- see below), now unrestricted to East
Africa.

4 real, verified deals across 3 companies:
  - Cartona (Egypt, E-commerce, B2B FMCG marketplace) -- TWO rounds: $12M Series A
    (Jul 25 2022, led by Silicon Badia + SANAD Fund for MSME) + $8.1M Series A
    extension (Jul 30 2024, led by Algebra Ventures, debt from Camel Ventures +
    GlobalCorp).
  - OmniRetail (Nigeria, E-commerce, B2B retail infrastructure) -- $20M Series A,
    Apr 28 2025, co-led by Norfund (its first-ever direct African equity investment)
    + Timon Capital, with Ventures Platform, Aruwa Capital, Alitheia Capital, Flour
    Mills of Nigeria.
  - InfiniLink (Egypt, AI -- optical connectivity chips for AI data centers) -- $10M
    seed, Mar 31 2025, led by MediaTek with Sukna Ventures, Egypt Ventures, M Empire
    Angels.

Rejected this round: Cerebrium (real, well-documented $8.5M seed, Jul 2025, AI
serverless infra) -- multiple sources describe it as "Cape Town-born" but now
headquartered in New York; excluded on the same HQ-must-be-genuinely-African
discipline that excluded Angaza (San Francisco) and Renewvia (Atlanta), "born in
Africa" isn't the same as "HQ'd in Africa." Curacel (Nigeria, $3M seed, Feb 2023) --
real and AI-powered, but every source's own description calls it an "insurtech"
startup, i.e. Fintech; declined to relabel it AI just to pad that sector's count,
same discipline as excluding Kwara/Numida from Enterprise in earlier rounds --
Fintech is already well past its own line and doesn't need the padding either.

Also checked this round, per the founder's request, three newsletter/news sources:
africaprivateequitynews.com (real itemized deals, but its current visible archive
--Aug 17-21 2026-- entirely overlaps with what the automated Layer C news cron
already captured, confirmed by checking Jem, Yellow, Pouchers, Spiro all already in
the DB with matching dates; Genser Energy was the one new name but is Washington
DC-HQ'd and a mature 2006 infrastructure company, not an African startup -- excluded
on both counts), builderscabal.substack.com (pure founder-advice content, zero
funding data), afrobility.substack.com (podcast-transcript company profiles with only
vague aggregate funding figures, e.g. Moove's "$300-500M over 4 years" -- not usable
for dated per-round backfill).

Not a permanent cron -- uses the same dedup-aware entity service every other layer uses.
"""
import asyncio
from datetime import date

from app.database import AsyncSessionLocal
from app.models.market_intel import Deal
from app.services.market_intel_entities import find_or_create_company, reconcile_deal_investors

DEALS = [
    {
        "company_name": "Cartona",
        "sector": "E-commerce",
        "operating_countries": ["Egypt"],
        "amount_usd": 12_000_000,
        "amount_display": "$12M",
        "stage": "Series A",
        "instrument": "Priced Equity",
        "date_announced": date(2022, 7, 25),
        "investor_names": ["Silicon Badia", "SANAD Fund for MSME"],
        "source_url": "https://techcrunch.com/2022/07/25/egyptian-b2b-e-commerce-player-cartona-raises-12m-to-scale-and-explore-new-verticals",
        "source_name": "techcrunch.com",
    },
    {
        "company_name": "Cartona",
        "sector": "E-commerce",
        "operating_countries": ["Egypt"],
        "amount_usd": 8_100_000,
        "amount_display": "$8.1M (Series A extension)",
        "stage": "Series A",
        "instrument": "Priced Equity",
        "date_announced": date(2024, 7, 30),
        "investor_names": ["Algebra Ventures", "Silicon Badia", "SANAD Fund for MSME", "Camel Ventures", "GlobalCorp"],
        "source_url": "https://techpoint.africa/news/egypts-cartona-raises-series-a-extension/",
        "source_name": "techpoint.africa",
    },
    {
        "company_name": "OmniRetail",
        "sector": "E-commerce",
        "operating_countries": ["Nigeria", "Ghana", "Ivory Coast"],
        "amount_usd": 20_000_000,
        "amount_display": "$20M",
        "stage": "Series A",
        "instrument": "Priced Equity",
        "date_announced": date(2025, 4, 28),
        "investor_names": ["Norfund", "Timon Capital", "Ventures Platform", "Aruwa Capital", "Alitheia Capital", "Flour Mills of Nigeria"],
        "source_url": "https://techcrunch.com/2025/04/28/omniretail-shakes-up-africas-b2b-e-commerce-market-with-20m-series-a",
        "source_name": "techcrunch.com",
    },
    {
        "company_name": "InfiniLink",
        "sector": "AI",
        "operating_countries": ["Egypt"],
        "amount_usd": 10_000_000,
        "amount_display": "$10M",
        "stage": "Seed",
        "instrument": "Priced Equity",
        "date_announced": date(2025, 3, 31),
        "investor_names": ["MediaTek", "Sukna Ventures", "Egypt Ventures", "M Empire Angels"],
        "source_url": "https://www.wamda.com/2025/03/egypt-infinilink-raises-10-million-seed-round",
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
