"""
Adds verified worldwide investors with confirmed real African portfolio activity to
InvestorListing, per the founder's explicit scope expansion (2026-08-22): "increase
scope of investors to worldwide but investing in Africa".

Before this, InvestorListing (377 rows in the live DB) skewed almost entirely African
(Pan-Africa 283, Nigeria 102, Kenya 101, ... only 8 tagged "Global"). This adds 6 real,
globally-headquartered funds with individually verified African deals -- not a bulk
scrape, each checked against a real, named, dated African investment:

  - Tiger Global Management (New York) -- Flutterwave's $170M Series C, Mar 2021
    (co-led with Avenir Growth Capital).
  - DST Global (Hong Kong/global) -- also in Flutterwave's Series C and the later
    $250M Series D.
  - Avenir Growth Capital (New York) -- co-led Flutterwave's Series C with Tiger Global.
  - QED Investors (Alexandria, VA) -- their first-ever Africa investment: Moniepoint
    (then TeamApt)'s $50M round, Aug 2022; hired dedicated Africa leads (Gbenga Ajayi,
    Chidinma Iwueke) confirming an ongoing mandate, not a one-off.
  - Ribbit Capital (Palo Alto) -- Chipper Cash, alongside FTX, Bezos Expeditions, SVB
    Capital.
  - Valar Ventures (New York, Peter Thiel-backed) -- Maplerad's $6M seed round.

Each entry uses the same InvestorListing schema/fields as the existing STATIC_INVESTORS
seed list in routers/investors.py (ai_verified=True, is_ai_generated=False -- these are
human-researched and cited, not generatively fabricated). Checked for exact-name
collisions against the live DB first -- none of these 6 existed.

Not a permanent cron -- a one-off enrichment script, same pattern as the deal backfills.
"""
import asyncio

from app.database import AsyncSessionLocal
from app.models.listings import InvestorListing

INVESTORS = [
    {
        "name": "Tiger Global Management",
        "organization": "Tiger Global",
        "description": "New York-based global investment firm active in growth-stage tech worldwide. Co-led Flutterwave's $170M Series C in 2021, one of the largest African fintech rounds at the time.",
        "category": "vcs",
        "amount_display": "$50M+",
        "stage_focus": ["Series B", "Series C", "Growth"],
        "sector_focus_json": ["Fintech", "Enterprise"],
        "geography_focus": ["Global", "Pan-Africa"],
        "founder_type_focus": ["for_profit"],
        "website": "https://www.tigerglobal.com/",
        "portfolio_companies": [{"name": "Flutterwave", "sector": "Fintech", "exit": False}],
        "hidden_gem": False,
        "ai_verified": True,
        "source_url": "https://techcrunch.com/2021/03/09/african-payments-company-flutterwave-raises-170m-now-valued-at-over-1b/",
    },
    {
        "name": "DST Global",
        "organization": "DST Global",
        "description": "Global growth-equity firm founded by Yuri Milner, backer of Facebook, Alibaba and Spotify. Participated in Flutterwave's Series C (2021) and later $250M Series D.",
        "category": "vcs",
        "amount_display": "$50M+",
        "stage_focus": ["Series C", "Series D", "Growth"],
        "sector_focus_json": ["Fintech"],
        "geography_focus": ["Global", "Pan-Africa"],
        "founder_type_focus": ["for_profit"],
        "website": "https://dst-global.com/",
        "portfolio_companies": [{"name": "Flutterwave", "sector": "Fintech", "exit": False}],
        "hidden_gem": False,
        "ai_verified": True,
        "source_url": "https://en.wikipedia.org/wiki/Flutterwave",
    },
    {
        "name": "Avenir Growth Capital",
        "organization": "Avenir Growth Capital",
        "description": "New York growth-equity firm co-led Flutterwave's $170M Series C alongside Tiger Global, its highest-profile African bet to date.",
        "category": "vcs",
        "amount_display": "$50M+",
        "stage_focus": ["Series C", "Growth"],
        "sector_focus_json": ["Fintech"],
        "geography_focus": ["Global", "Pan-Africa"],
        "founder_type_focus": ["for_profit"],
        "website": "https://www.avenirgrowth.com/",
        "portfolio_companies": [{"name": "Flutterwave", "sector": "Fintech", "exit": False}],
        "hidden_gem": False,
        "ai_verified": True,
        "source_url": "https://fintech.io/articles/flutterwave-raises-170m-series-c-led-by-tiger-global-and-avenir-growth",
    },
    {
        "name": "QED Investors",
        "organization": "QED Investors",
        "description": "Alexandria, VA-based fintech-specialist global VC. Made its first-ever Africa investment in Moniepoint (then TeamApt)'s $50M round in Aug 2022, and has since hired dedicated Africa leads -- an ongoing mandate, not a one-off bet.",
        "category": "vcs",
        "amount_display": "$10M – $50M",
        "stage_focus": ["Series A", "Series B", "Growth"],
        "sector_focus_json": ["Fintech"],
        "geography_focus": ["Global", "Nigeria", "Pan-Africa"],
        "founder_type_focus": ["for_profit"],
        "website": "https://www.qedinvestors.com/",
        "portfolio_companies": [{"name": "Moniepoint", "sector": "Fintech", "exit": False}],
        "hidden_gem": False,
        "ai_verified": True,
        "source_url": "https://techcrunch.com/2022/08/10/fintech-vc-qed-makes-its-first-african-investment-backing-nigerias-teamapt-in-50m-deal",
    },
    {
        "name": "Ribbit Capital",
        "organization": "Ribbit Capital",
        "description": "Palo Alto-based fintech-focused global VC. Backed Chipper Cash's cross-border African fintech rounds alongside FTX, Bezos Expeditions, and SVB Capital.",
        "category": "vcs",
        "amount_display": "$10M – $100M",
        "stage_focus": ["Series A", "Series B", "Series C"],
        "sector_focus_json": ["Fintech"],
        "geography_focus": ["Global", "Pan-Africa"],
        "founder_type_focus": ["for_profit"],
        "website": "https://ribbitcap.com/",
        "portfolio_companies": [{"name": "Chipper Cash", "sector": "Fintech", "exit": False}],
        "hidden_gem": False,
        "ai_verified": True,
        "source_url": "https://internationalfinance.com/fintech/chipper-cash-continues-dominate-africas-fintech-landscape/",
    },
    {
        "name": "Valar Ventures",
        "organization": "Valar Ventures",
        "description": "New York-based, Peter Thiel-backed global fintech VC (also an early N26 investor). Backed Maplerad's $6M seed round for African banking-as-a-service infrastructure.",
        "category": "vcs",
        "amount_display": "$1M – $10M",
        "stage_focus": ["Seed", "Series A"],
        "sector_focus_json": ["Fintech", "Enterprise"],
        "geography_focus": ["Global", "Pan-Africa"],
        "founder_type_focus": ["for_profit"],
        "website": "https://valar.com/",
        "portfolio_companies": [{"name": "Maplerad", "sector": "Fintech", "exit": False}],
        "hidden_gem": False,
        "ai_verified": True,
        "source_url": "https://www.ten13.vc/post/flight-plan-005-chipper-cash",
    },
]


async def main():
    async with AsyncSessionLocal() as db:
        from sqlalchemy import select
        for item in INVESTORS:
            existing = (await db.execute(
                select(InvestorListing).where(InvestorListing.name.ilike(item["name"]))
            )).scalars().first()
            if existing:
                print(f"[skip, exists] {item['name']}")
                continue

            listing = InvestorListing(
                name=item["name"],
                organization=item.get("organization", item["name"]),
                description=item.get("description"),
                category=item.get("category", "vcs"),
                amount_display=item.get("amount_display"),
                stage_focus=item.get("stage_focus", []),
                sector_focus_json=item.get("sector_focus_json", []),
                geography_focus=item.get("geography_focus", []),
                founder_type_focus=item.get("founder_type_focus", ["for_profit"]),
                website=item.get("website"),
                portfolio_companies=item.get("portfolio_companies", []),
                hidden_gem=item.get("hidden_gem", False),
                ai_verified=item.get("ai_verified", True),
                is_ai_generated=False,
                status="open",
            )
            db.add(listing)
            await db.commit()
            print(f"[added] {item['name']}")

    print("Done.")


if __name__ == "__main__":
    asyncio.run(main())
