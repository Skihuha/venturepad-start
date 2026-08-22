"""
One-off data-quality pass over deal flow ALREADY in the DB (sourced by the automated
Layer C news cron, not manual research) that wasn't counting toward any wedge sector --
per the founder's request to "add" whatever real deal flow was already in the system
before moving to V2.

Queried every deal row whose company had no sectors, or sectors that don't map to any
of the 10 wedge sectors via normalize_sector(). Found 17 such rows. Investigated each:

REAL FIX APPLIED:
  - Orca (South Africa) -- a real, well-documented $2.35M seed round (anti-fraud for
    emerging-market payment rails) with NO sectors tag at all, so it wasn't counting
    anywhere. This is genuinely Fintech. Fixed directly (see below).

CORRECTLY EXCLUDED (out-of-scope sectors, not a bug -- these are real African startups,
just not one of the 10 wedge sectors, same as "Media"/"Government" always being
deliberately excluded per normalize_sector()'s own docstring):
  - Terra Industries (Defense Tech, 3 rounds) -- Africa's largest funded rounds are
    defense-tech, genuinely outside every wedge sector.
  - Business For Teens, Codar (Edtech) -- not a wedge sector.
  - Agenz (Proptech/Real Estate) -- not a wedge sector.
  - Rafa Corporation (Manufacturing/Consumer Goods) -- not a wedge sector.

DATA-QUALITY BUGS FOUND IN THE AUTOMATED LAYER (flagged, NOT fixed here -- these are
cron/scraping bugs, not sector-tagging gaps, and fixing the cron itself is out of scope
for this pass):
  - Mono ($30M, Jan 2026) -- the cron recorded Flutterwave's ACQUISITION of Mono (an
    M&A transaction, not a funding round) as if it were a Deal. Source URL is literally
    titled "flutterwave-acquires-mono". This Deal row should probably be deleted or
    recategorized as an acquisition, not tagged into any wedge sector -- an acquisition
    isn't a funding round.
  - Semafor ($30M, Jan 2026) -- this is the well-known US media startup (Ben Smith /
    Justin Smith's news company, headquartered in New York), not an African company at
    all. Clear cron scraping error, most likely picked up from an article that
    mentioned Semafor in an Africa-adjacent context. Should likely be deleted.
  - Delta40 ($20M, Feb 2026) and Revego ($62M, Jan 2026) -- both are FUND-level capital
    raises (Delta40 is a venture studio+fund; Revego is a renewable-energy investment
    fund raising capital to deploy into projects), not startup portfolio companies
    being funded. Correctly excluded via their "Venture Capital" tag (Delta40) / no tag
    (Revego), consistent with the standing discipline of not counting VC/fund closes as
    startup deals (see: AgDevCo Ventures, Ninety One fund close, both found and
    correctly NOT added during the Africa Private Equity News check in round 13).

Net result: 1 real deal recovered into the wedge count (Orca -> Fintech), 16 rows
correctly remain uncounted for legitimate reasons (12 genuinely out-of-scope sector,
4 cron data-quality issues worth a future cleanup pass on cron_deals.py itself).
"""
import asyncio

from app.database import AsyncSessionLocal
from app.models.market_intel import Company
from sqlalchemy import select


async def main():
    async with AsyncSessionLocal() as db:
        c = (await db.execute(select(Company).where(Company.name.ilike("Orca")))).scalars().first()
        if c and c.sectors != ["Fintech"]:
            c.sectors = ["Fintech"]
            c.operating_countries = c.operating_countries or ["South Africa"]
            await db.commit()
            print(f"[fixed] Orca -> sectors={c.sectors}, countries={c.operating_countries}")
        else:
            print("[already fixed or not found] Orca")


if __name__ == "__main__":
    asyncio.run(main())
