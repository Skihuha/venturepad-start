import asyncio
import sys
import os

sys.path.append(os.getcwd())

from app.database import engine
from sqlalchemy import text

async def main():
    async with engine.begin() as conn:
        print("Dropping advisor_profiles and networking_events tables...")
        await conn.execute(text("DROP TABLE IF EXISTS advisor_profiles CASCADE;"))
        await conn.execute(text("DROP TABLE IF EXISTS networking_events CASCADE;"))
    
    print("Re-creating tables...")
    from force_db_init import create_tables
    await create_tables()
    print("Advisor profiles and networking events tables recreated successfully!")

if __name__ == "__main__":
    asyncio.run(main())
