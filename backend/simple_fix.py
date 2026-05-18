import asyncio
import asyncpg

async def run():
    dsn = "postgresql://postgres.eeojaflzjrnsqmnqbzgg:Gracenjoki_2026@aws-1-eu-west-1.pooler.supabase.com:6543/postgres?sslmode=require"
    try:
        conn = await asyncpg.connect(dsn)
        print("Connected to database.")
        result = await conn.fetchval("""
            SELECT column_name 
            FROM information_schema.columns 
            WHERE table_name='founder_profiles' AND column_name='credits';
        """)
        
        if not result:
            print("Adding 'credits' column...")
            await conn.execute("ALTER TABLE founder_profiles ADD COLUMN credits INTEGER DEFAULT 100;")
            print("Successfully added 'credits' column.")
        else:
            print("Column 'credits' already exists.")
        await conn.close()
    except Exception as e:
        print(f"Error: {e}")

if __name__ == "__main__":
    asyncio.run(run())
