"""Inspect investor views and counts."""
import asyncio, asyncpg, os
from dotenv import load_dotenv

load_dotenv()

async def main():
    url = os.environ["DATABASE_URL"].replace("postgresql+asyncpg://", "postgresql://")
    conn = await asyncpg.connect(url, statement_cache_size=0)

    print("\n--- v_investor_portfolio_by_year ---")
    rows = await conn.fetch(
        """
        SELECT investor_name, count(*) as count
        FROM v_investor_portfolio_by_year
        GROUP BY investor_name
        ORDER BY count DESC
        """
    )
    for r in rows:
        print(f"  {r['investor_name']:35s} : {r['count']} entries")

    print("\n--- investor_stated_fact counts ---")
    rows = await conn.fetch(
        """
        SELECT io.name, count(isf.id) as count
        FROM investor_orgs io
        JOIN investor_stated_fact isf ON isf.investor_org_id = io.id
        GROUP BY io.name
        ORDER BY count DESC
        """
    )
    for r in rows:
        print(f"  {r['name']:35s} : {r['count']} stated facts")

    print("\n--- investor_company_link counts ---")
    rows = await conn.fetch(
        """
        SELECT io.name, count(icl.id) as count,
               count(*) FILTER (WHERE icl.listed_only) as listed_only_n,
               count(*) FILTER (WHERE NOT icl.listed_only) as deals_n
        FROM investor_orgs io
        JOIN investor_company_link icl ON icl.investor_org_id = io.id
        GROUP BY io.name
        ORDER BY count DESC
        """
    )
    for r in rows:
        print(f"  {r['name']:35s} : {r['count']} total ({r['deals_n']} confirmed deals, {r['listed_only_n']} listed-only)")

    await conn.close()

if __name__ == "__main__":
    asyncio.run(main())
