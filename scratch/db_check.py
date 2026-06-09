import asyncio
import sys
import os

# Adjust path to import app
sys.path.append(os.path.join(os.path.dirname(__file__), "..", "backend"))

from app.database import engine
from sqlalchemy import text

async def check_db():
    print("Testing DB connection...")
    try:
        async with engine.connect() as conn:
            # Test simple query
            res = await conn.execute(text("SELECT 1"))
            print("DB ping status:", res.scalar() == 1)
            
            # Check existing tables
            res = await conn.execute(text("""
                SELECT table_name 
                FROM information_schema.tables 
                WHERE table_schema = 'public' 
                ORDER BY table_name;
            """))
            tables = [row[0] for row in res.fetchall()]
            print("Public tables in DB:")
            for t in tables:
                print(f" - {t}")
                
    except Exception as e:
        print("DB connection or query failed:")
        import traceback
        traceback.print_exc()

if __name__ == "__main__":
    asyncio.run(check_db())
