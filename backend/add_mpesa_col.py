import asyncio
from sqlalchemy import text
from app.database import engine

async def run_sync():
    async with engine.begin() as conn:
        try:
            await conn.execute(text("ALTER TABLE advisor_transactions ADD COLUMN mpesa_checkout_id VARCHAR"))
            print("[OK] Added mpesa_checkout_id to advisor_transactions table!")
        except Exception as e:
            print(f"[FAIL/INFO] Column might already exist: {e}")

if __name__ == "__main__":
    asyncio.run(run_sync())
