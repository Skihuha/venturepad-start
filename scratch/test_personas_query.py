import asyncio
import sys
import os

# Adjust path to import app
sys.path.append(os.path.join(os.path.dirname(__file__), "..", "backend"))

from app.database import engine
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import sessionmaker
from app.models.listings import InvestorListing

async def test_query():
    print("Initializing async session...")
    async_session = sessionmaker(
        engine, class_=AsyncSession, expire_on_commit=False
    )
    async with async_session() as db:
        print("Running select query on InvestorListing...")
        try:
            query = select(InvestorListing).where(InvestorListing.status == "open")
            result = await db.execute(
                query.order_by(InvestorListing.ai_verified.desc(), InvestorListing.created_at.desc()).limit(50)
            )
            investors = result.scalars().all()
            print("Successfully retrieved investors count:", len(investors))
            if investors:
                print("First investor name:", investors[0].name)
                # print first investor stage focus to see if there is any mapping issue
                print("First investor stage_focus:", investors[0].stage_focus)
        except Exception as e:
            print("Query failed with exception:")
            import traceback
            traceback.print_exc()

if __name__ == "__main__":
    asyncio.run(test_query())
