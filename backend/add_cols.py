import asyncio
from sqlalchemy.ext.asyncio import create_async_engine
import os
from dotenv import load_dotenv
from sqlalchemy import text

load_dotenv()
engine = create_async_engine(os.getenv('DATABASE_URL'))

async def run():
    async with engine.begin() as conn:
        try:
            await conn.execute(text("ALTER TABLE agent0_sessions ADD COLUMN IF NOT EXISTS founder_stage VARCHAR DEFAULT 'idea';"))
            print("Added founder_stage")
        except Exception as e:
            print("Error adding founder_stage:", e)
            
        try:
            await conn.execute(text("ALTER TABLE founder_profiles ADD COLUMN IF NOT EXISTS credits INTEGER DEFAULT 100;"))
            print("Added credits")
        except Exception as e:
            print("Error adding credits:", e)

if __name__ == "__main__":
    asyncio.run(run())
