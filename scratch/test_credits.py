import asyncio
import os
import sys

sys.path.append(os.path.join(os.path.dirname(__file__), "backend"))

async def test_credits():
    from backend.app.database import AsyncSessionLocal
    from backend.app.routers.credits import deduct_credits
    from backend.app.models.credits import UserCredits
    from sqlalchemy.future import select
    import uuid

    user_id = str(uuid.uuid4())
    print(f"Testing with dummy user {user_id}")

    db = AsyncSessionLocal()
    try:
        # First call, should create profile with 50 credits and deduct cost
        print("First call (simulation - 10 credits)...")
        res = await deduct_credits(user_id, "simulation", db)
        print("Success:", res)

        # Manually set credits to 0 to test failure
        result = await db.execute(select(UserCredits).where(UserCredits.user_id == uuid.UUID(user_id)))
        user_credits = result.scalars().first()
        user_credits.balance = 0
        await db.commit()

        print("Testing with 0 balance (simulation - 10 credits)...")
        try:
            await deduct_credits(user_id, "simulation", db)
            print("FAILED: Did not raise 402 error!")
        except Exception as e:
            print("SUCCESS: Blocked execution. Error:", e)

    finally:
        await db.close()

if __name__ == "__main__":
    asyncio.run(test_credits())
