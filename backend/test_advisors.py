import asyncio
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from app.database import AsyncSessionLocal
from app.models.users import AdvisorProfile

async def test_advisors():
    async with AsyncSessionLocal() as db:
        try:
            result = await db.execute(select(AdvisorProfile))
            advisors = result.scalars().all()
            print(f"Found {len(advisors)} advisors.")
            for a in advisors:
                print(a.id, a.full_name)
        except Exception as e:
            print("ERROR:")
            print(e)

if __name__ == "__main__":
    asyncio.run(test_advisors())
