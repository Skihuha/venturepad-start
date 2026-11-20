"""List all investor_orgs and whether they have an intel profile."""
import asyncio, asyncpg, os
from dotenv import load_dotenv

load_dotenv()

async def main():
    url = os.environ["DATABASE_URL"].replace("postgresql+asyncpg://", "postgresql://")
    conn = await asyncpg.connect(url, statement_cache_size=0)
    rows = await conn.fetch(
        """
        SELECT io.name, ip.profile_status, ip.investor_type, ip.kenya_active_basis
        FROM investor_orgs io
        LEFT JOIN investor_profile ip ON ip.investor_org_id = io.id
        ORDER BY io.name
        """
    )
    print(f"{'Name':45s} | {'Profile status':18s} | {'Type':12s} | Kenya basis")
    print("-" * 100)
    for r in rows:
        status = r["profile_status"] or "(no intel profile)"
        itype  = r["investor_type"] or "-"
        basis  = r["kenya_active_basis"] or "-"
        print(f"{r['name'][:45]:45s} | {status:18s} | {itype:12s} | {basis}")
    await conn.close()

asyncio.run(main())
