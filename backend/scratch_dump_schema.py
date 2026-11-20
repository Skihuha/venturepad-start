import asyncio
import asyncpg
from app.config import settings

async def main():
    db_url = settings.DATABASE_URL.replace('postgresql+asyncpg://', 'postgresql://')
    conn = await asyncpg.connect(db_url, timeout=15, statement_cache_size=0)
    rows = await conn.fetch('''
        SELECT table_name, column_name, data_type 
        FROM information_schema.columns 
        WHERE table_schema = 'public' 
        ORDER BY table_name, ordinal_position
    ''')
    current_table = None
    cols = []
    for r in rows:
        tname = r['table_name']
        if tname != current_table:
            if current_table is not None:
                print(f"=== {current_table} ===")
                print(", ".join(cols))
            current_table = tname
            cols = []
        cols.append(f"{r['column_name']} ({r['data_type']})")
    if current_table is not None:
        print(f"=== {current_table} ===")
        print(", ".join(cols))
    await conn.close()

if __name__ == '__main__':
    asyncio.run(main())
