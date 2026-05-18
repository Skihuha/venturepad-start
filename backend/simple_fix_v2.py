import asyncio
import asyncpg
import sys

async def run():
    with open("migration_log.txt", "w") as f:
        f.write("Migration started...\n")
        dsn = "postgresql://postgres.eeojaflzjrnsqmnqbzgg:Gracenjoki_2026@aws-1-eu-west-1.pooler.supabase.com:6543/postgres?sslmode=require"
        try:
            conn = await asyncpg.connect(dsn)
            f.write("Connected to database.\n")
            result = await conn.fetchval("""
                SELECT column_name 
                FROM information_schema.columns 
                WHERE table_name='founder_profiles' AND column_name='credits';
            """)
            
            if not result:
                f.write("Adding 'credits' column...\n")
                await conn.execute("ALTER TABLE founder_profiles ADD COLUMN credits INTEGER DEFAULT 100;")
                f.write("Successfully added 'credits' column.\n")
            else:
                f.write("Column 'credits' already exists.\n")
            await conn.close()
        except Exception as e:
            f.write(f"Error: {e}\n")
        f.write("Migration finished.\n")

if __name__ == "__main__":
    asyncio.run(run())
