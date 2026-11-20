"""
Step E3: Seed intel profiles, stated facts, and portfolio listings for the
next wave of M1 Kenya investors:
  - Novastar Ventures
  - Savannah Fund
  - Catalyst Fund
  - Acumen East Africa
  - Mercy Corps Ventures

Each investor already has an investor_org row in the DB from prior seeding.
This step adds:
  1. investor_profile record per investor
  2. investor_stated_fact records (ticket ranges, sectors, stages, fund size)
  3. investor_portfolio_listing + investor_company_link rows

Usage:
    python -m scripts.run_step_e3_seed
"""

import asyncio
import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession
from sqlalchemy.orm import sessionmaker

load_dotenv()

DATABASE_URL = os.environ["DATABASE_URL"]
DATA_DIR = Path(__file__).parent.parent / "data" / "seed"


async def run_import(import_type: str, csv_file: str, session: AsyncSession, dry_run: bool = False) -> dict:
    from app.services.seed_importer import import_csv
    report = await import_csv(
        session,
        csv_path=str(DATA_DIR / csv_file),
        import_type=import_type,
        dry_run=dry_run,
    )
    return report.summary() if hasattr(report, "summary") else vars(report)


async def main():
    engine = create_async_engine(DATABASE_URL, connect_args={"statement_cache_size": 0})
    Session = sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    print("=" * 70)
    print("STEP E3: Seed profiles/facts/listings for 5 M1 Kenya investors")
    print("=" * 70)

    # --- 1. Dry-run profile import ---
    print("\n=== 1. Dry run profile import ===")
    async with Session() as session:
        summary = await run_import("investor_profiles", "step_e3_profiles.csv", session, dry_run=True)
    print(f"Profile dry-run summary: {summary}")

    # --- 2. Live profile import ---
    print("\n=== 2. Live profile import ===")
    async with Session() as session:
        summary = await run_import("investor_profiles", "step_e3_profiles.csv", session, dry_run=False)
    print(f"Profile live summary: {summary}")

    # --- 3. Live stated facts import ---
    print("\n=== 3. Live stated facts import ===")
    async with Session() as session:
        summary = await run_import("stated_facts", "step_e3_stated_facts.csv", session, dry_run=False)
    print(f"Stated facts live summary: {summary}")

    # --- 4. Live portfolio listings import ---
    print("\n=== 4. Live portfolio listings import ===")
    async with Session() as session:
        summary = await run_import("portfolio_listings", "step_e3_portfolio_listings.csv", session, dry_run=False)
    print(f"Listings live summary: {summary}")

    # --- 5. Idempotency check ---
    print("\n=== 5. Idempotency check: re-run profiles ===")
    async with Session() as session:
        summary = await run_import("investor_profiles", "step_e3_profiles.csv", session, dry_run=False)
    print(f"Profile re-run summary: {summary}")

    print("\n=== 5b. Idempotency check: re-run stated facts ===")
    async with Session() as session:
        summary = await run_import("stated_facts", "step_e3_stated_facts.csv", session, dry_run=False)
    print(f"Facts re-run summary: {summary}")

    print("\n=== 5c. Idempotency check: re-run portfolio listings ===")
    async with Session() as session:
        summary = await run_import("portfolio_listings", "step_e3_portfolio_listings.csv", session, dry_run=False)
    print(f"Listings re-run summary: {summary}")

    print("\nStep E3 complete.")
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
