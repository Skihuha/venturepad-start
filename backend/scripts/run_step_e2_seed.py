"""
Step E2: Hand-build ONE investor end to end
Runner for Antler East Africa seed files.
Tests dry-run, live execution, and idempotency (running twice produces 0 new entities).
"""

import asyncio
from pathlib import Path
from app.database import AsyncSessionLocal
from app.services.portfolio_extension_importer import (
    import_investor_profiles_csv,
    import_portfolio_listings_csv,
    import_wide_investments_csv,
)

async def main():
    profile_csv = Path("data/seed/step_e2_antler_profile.csv").read_text(encoding="utf-8-sig")
    listings_csv = Path("data/seed/step_e2_antler_portfolio_listings.csv").read_text(encoding="utf-8-sig")
    investments_csv = Path("data/seed/step_e2_antler_investments.csv").read_text(encoding="utf-8-sig")

    print("=== 1. Dry run profile import ===")
    async with AsyncSessionLocal() as session:
        r1_dry = await import_investor_profiles_csv(session, profile_csv, dry_run=True)
        print("Profile dry-run summary:", r1_dry.summary())

    print("\n=== 2. Live profile import ===")
    async with AsyncSessionLocal() as session:
        r1_live = await import_investor_profiles_csv(session, profile_csv, dry_run=False)
        print("Profile live summary:", r1_live.summary())

    print("\n=== 3. Live portfolio listings import ===")
    async with AsyncSessionLocal() as session:
        r2_live = await import_portfolio_listings_csv(session, listings_csv, dry_run=False)
        print("Listings live summary:", r2_live.summary())

    print("\n=== 4. Live investments import (wide) ===")
    async with AsyncSessionLocal() as session:
        r3_live = await import_wide_investments_csv(session, investments_csv, dry_run=False)
        print("Investments live summary:", r3_live.summary())

    print("\n=== 5. Idempotency check: Run investments again ===")
    async with AsyncSessionLocal() as session:
        r3_repeat = await import_wide_investments_csv(session, investments_csv, dry_run=False)
        print("Investments re-run summary:", r3_repeat.summary())

if __name__ == "__main__":
    asyncio.run(main())
