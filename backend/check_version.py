
import asyncio
from sqlalchemy import text
from app.database import engine

async def check_version():
    async with engine.connect() as conn:
        try:
            result = await conn.execute(text("SELECT version_num FROM alembic_version"))
            row = result.fetchone()
            if row:
                print(f"Current Alembic version: {row[0]}")
            else:
                print("alembic_version table is empty.")
        except Exception as e:
            print(f"Error checking version: {e}")

if __name__ == "__main__":
    asyncio.run(check_version())
