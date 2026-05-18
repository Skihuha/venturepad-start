import asyncio
from app.database import AsyncSessionLocal
from sqlalchemy import text

async def run():
    async with AsyncSessionLocal() as db:
        await db.execute(text('ALTER TABLE credit_transactions ADD COLUMN IF NOT EXISTS mpesa_checkout_id VARCHAR;'))
        await db.commit()
        print('Success!')

if __name__ == '__main__':
    asyncio.run(run())
