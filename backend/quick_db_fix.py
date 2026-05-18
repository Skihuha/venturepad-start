import asyncio
import sys
import os
from sqlalchemy import text

# Add the current directory to sys.path
sys.path.append(os.getcwd())

from app.database import engine

async def quick_init():
    sqls = [
        "CREATE EXTENSION IF NOT EXISTS pgcrypto",
        "DROP TABLE IF EXISTS page_visits CASCADE",
        "DROP TABLE IF EXISTS user_sessions CASCADE",
        """
        CREATE TABLE user_sessions (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            user_id UUID,
            session_token VARCHAR UNIQUE,
            ip_address VARCHAR,
            user_agent VARCHAR,
            referrer VARCHAR,
            entry_page VARCHAR,
            created_at TIMESTAMPTZ DEFAULT now(),
            last_activity TIMESTAMPTZ DEFAULT now(),
            duration_seconds FLOAT DEFAULT 0.0,
            is_bounce BOOLEAN DEFAULT TRUE
        )
        """,
        """
        CREATE TABLE page_visits (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            session_id UUID REFERENCES user_sessions(id) ON DELETE CASCADE,
            path VARCHAR NOT NULL,
            title VARCHAR,
            time_spent_seconds FLOAT DEFAULT 0.0,
            created_at TIMESTAMPTZ DEFAULT now()
        )
        """,
        "ALTER TABLE founder_profiles ADD COLUMN IF NOT EXISTS author_dna JSONB DEFAULT '{}'",
        "ALTER TABLE founder_profiles ADD COLUMN IF NOT EXISTS founder_dna JSONB DEFAULT '{}'",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS organization VARCHAR",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS category VARCHAR",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS website VARCHAR",
    ]
    
    print("Executing quick raw SQL init...")
    async with engine.begin() as conn:
        for sql in sqls:
            try:
                await conn.execute(text(sql))
                print(f"Executed: {sql.strip()[:60]}...")
            except Exception as e:
                print(f"Failed: {sql.strip()[:40]}... error: {e}")
    print("Done.")

if __name__ == "__main__":
    asyncio.run(quick_init())
