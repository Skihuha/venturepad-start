import asyncio
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from app.database import AsyncSessionLocal
from app.models.advisor import AdvisorRequest, AdvisorMessage

async def test_requests():
    async with AsyncSessionLocal() as db:
        try:
            result = await db.execute(select(AdvisorRequest))
            requests = result.scalars().all()
            print(f"Found {len(requests)} requests.")
            for r in requests:
                print(r.id, r.status)
        except Exception as e:
            print("ERROR Requests:")
            print(e)
            
        try:
            result = await db.execute(select(AdvisorMessage))
            messages = result.scalars().all()
            print(f"Found {len(messages)} messages.")
            for m in messages:
                print(m.id)
        except Exception as e:
            print("ERROR Messages:")
            print(e)

if __name__ == "__main__":
    asyncio.run(test_requests())
