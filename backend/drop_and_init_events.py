import asyncio
import sys
import os

# Add the current directory to sys.path so we can import 'app'
sys.path.append(os.getcwd())

from app.database import engine
from sqlalchemy import text

async def main():
    async with engine.begin() as conn:
        print("Dropping networking_events table...")
        await conn.execute(text("DROP TABLE IF EXISTS networking_events"))
    
    print("Re-creating tables...")
    from force_db_init import create_tables
    await create_tables()
    print("Success ✅")

if __name__ == "__main__":
    asyncio.run(main())
