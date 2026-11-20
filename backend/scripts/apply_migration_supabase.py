import asyncio
import asyncpg
from app.config import settings

async def apply_sql_migration():
    # Convert asyncpg url format
    db_url = settings.DATABASE_URL.replace("postgresql+asyncpg://", "postgresql://")
    print(f"Connecting to database...")
    try:
        conn = await asyncpg.connect(db_url, timeout=30)
        print("Connected successfully!")

        with open("../supabase/migrations/20261120_canonical_intelligence_network_v2.sql", "r", encoding="utf-8") as f:
            sql_script = f.read()

        print("Executing migration 20261120_canonical_intelligence_network_v2.sql...")
        await conn.execute(sql_script)
        print("Migration executed successfully!")

        # Verify tables
        rows = await conn.fetch("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name;")
        tables = [r["table_name"] for r in rows]
        print(f"Total public tables in Supabase: {len(tables)}")
        new_tables = [
            'investor_orgs', 'funds', 'funding_rounds', 'instruments',
            'investment_tickets', 'instrument_safes', 'canonical_events', 'field_locks'
        ]
        present = [t for t in new_tables if t in tables]
        print(f"Verified newly present tables ({len(present)}/{len(new_tables)}): {present}")

        await conn.close()
    except Exception as e:
        print("Migration execution error:", e)

if __name__ == "__main__":
    asyncio.run(apply_sql_migration())
