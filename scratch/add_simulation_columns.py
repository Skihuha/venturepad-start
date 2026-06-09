import asyncio
import sys
import os

sys.path.append(os.path.join(os.path.dirname(__file__), "..", "backend"))

from app.database import engine
from sqlalchemy import text

async def add_columns():
    print("Connecting to DB to add missing columns to investor_listings...")
    queries = [
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS hot_button VARCHAR;",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS scar_tissue VARCHAR;",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS tell VARCHAR;",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS sig_phrases VARCHAR;"
    ]
    try:
        async with engine.begin() as conn:
            for q in queries:
                print(f"Executing: {q}")
                await conn.execute(text(q))
        print("Successfully added simulation attributes to investor_listings table.")
    except Exception as e:
        print("Failed to add columns:")
        import traceback
        traceback.print_exc()

if __name__ == "__main__":
    asyncio.run(add_columns())
