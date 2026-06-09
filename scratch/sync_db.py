import asyncio
import sys
import os

# Adjust path to import app
sys.path.append(os.path.join(os.path.dirname(__file__), "..", "backend"))

from app.database import engine, Base
import app.models  # Load all models

async def sync_db():
    print("Connecting to DB and running create_all...")
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        print("Database sync complete. Tables verified/created successfully.")
    except Exception as e:
        print("Database sync failed:")
        import traceback
        traceback.print_exc()

if __name__ == "__main__":
    asyncio.run(sync_db())
