import asyncio
import sys
import os

# Add the current directory to the path so we can import the app
sys.path.append(os.getcwd())

from sqlalchemy import text
from app.database import engine

async def run_migration():
    print("Checking for 'credits' column in 'founder_profiles' table...")
    async with engine.begin() as conn:
        try:
            # Check if column exists
            query = text("""
                SELECT column_name 
                FROM information_schema.columns 
                WHERE table_name='founder_profiles' AND column_name='credits';
            """)
            result = await conn.execute(query)
            column_exists = result.scalar()
            
            if not column_exists:
                print("Column 'credits' does not exist. Adding it...")
                await conn.execute(text("ALTER TABLE founder_profiles ADD COLUMN credits INTEGER DEFAULT 100;"))
                print("Successfully added 'credits' column.")
            else:
                print("Column 'credits' already exists.")
        except Exception as e:
            print(f"Error during migration: {e}")

if __name__ == "__main__":
    asyncio.run(run_migration())
