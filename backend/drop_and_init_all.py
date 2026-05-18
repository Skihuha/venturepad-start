import asyncio
import sys
import os

sys.path.append(os.getcwd())

from app.database import engine, Base
from sqlalchemy import text

async def main():
    async with engine.begin() as conn:
        print("Dropping all tables to sync fresh schemas...")
        await conn.execute(text("PRAGMA foreign_keys = OFF;"))
        for table in reversed(Base.metadata.sorted_tables):
            print(f"Dropping {table.name}...")
            await conn.execute(text(f"DROP TABLE IF EXISTS {table.name}"))
    
    print("Re-creating all tables...")
    from force_db_init import create_tables
    await create_tables()
    print("All tables synced successfully!")

if __name__ == "__main__":
    asyncio.run(main())
