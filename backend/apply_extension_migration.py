import asyncio
import asyncpg
from app.config import settings

async def main():
    db_url = settings.DATABASE_URL.replace('postgresql+asyncpg://', 'postgresql://')
    conn = await asyncpg.connect(db_url, timeout=30, statement_cache_size=0)
    with open('../supabase/migrations/20261120_investor_portfolio_tree_extension.sql', 'r', encoding='utf-8') as f:
        sql = f.read()
    print("Applying migration...")
    await conn.execute(sql)
    print("Migration applied successfully!")
    await conn.close()

if __name__ == '__main__':
    asyncio.run(main())
