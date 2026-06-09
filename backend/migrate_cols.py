import asyncio, ssl

async def run():
    try:
        import asyncpg
        ctx = ssl.create_default_context()
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
        conn = await asyncpg.connect(
            host="aws-1-eu-west-1.pooler.supabase.com",
            port=6543,
            user="postgres.eeojaflzjrnsqmnqbzgg",
            password="Gracenjoki_2026",
            database="postgres",
            ssl=ctx,
            statement_cache_size=0,
        )
        await conn.execute("ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS extra_data JSONB DEFAULT '{}'")
        print("advisor_profiles.extra_data: OK")
        await conn.execute("ALTER TABLE advisor_requests ADD COLUMN IF NOT EXISTS extra_data JSONB DEFAULT '{}'")
        print("advisor_requests.extra_data: OK")
        await conn.close()
    except Exception as e:
        print(f"ERROR: {e}")

asyncio.run(run())
