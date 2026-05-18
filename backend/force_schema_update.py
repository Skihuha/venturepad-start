import asyncio
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool
from app.database import engine as app_engine
from app.config import settings

# Create a specialized engine for migrations that avoids PgBouncer prepared statement errors
migration_engine = create_async_engine(
    settings.DATABASE_URL,
    poolclass=NullPool,
    connect_args={
        "statement_cache_size": 0,
        "prepared_statement_cache_size": 0,
    }
)

async def run_fix():
    sqls = [
        "CREATE EXTENSION IF NOT EXISTS pgcrypto",
        "ALTER TABLE founder_profiles ADD COLUMN IF NOT EXISTS founder_dna JSONB DEFAULT '{}'",
        "ALTER TABLE founder_profiles ADD COLUMN IF NOT EXISTS founder_voice JSONB DEFAULT '{}'",
        "ALTER TABLE founder_profiles ADD COLUMN IF NOT EXISTS author_dna JSONB DEFAULT '{}'",
        "ALTER TABLE founder_profiles ADD COLUMN IF NOT EXISTS credits INTEGER DEFAULT 100",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS organization VARCHAR",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS category VARCHAR",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS website VARCHAR",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS linkedin VARCHAR",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS twitter VARCHAR",
        "ALTER TABLE investor_listings ADD COLUMN IF NOT EXISTS description TEXT",
        """CREATE TABLE IF NOT EXISTS vault_files (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            founder_id UUID REFERENCES founder_profiles(id) ON DELETE CASCADE,
            filename VARCHAR NOT NULL,
            file_type VARCHAR,
            file_size INTEGER,
            file_url VARCHAR NOT NULL,
            category VARCHAR DEFAULT 'general',
            created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
        );""",
        "ALTER TABLE simulation_sessions ADD COLUMN IF NOT EXISTS reasoning_state JSONB DEFAULT '{}'",
        "ALTER TABLE simulation_sessions ADD COLUMN IF NOT EXISTS claims JSONB DEFAULT '[]'",
        "ALTER TABLE simulation_sessions ADD COLUMN IF NOT EXISTS assumptions JSONB DEFAULT '[]'",
        "ALTER TABLE simulation_sessions ADD COLUMN IF NOT EXISTS gaps JSONB DEFAULT '[]'",
        "ALTER TABLE simulation_sessions ADD COLUMN IF NOT EXISTS risk_flags JSONB DEFAULT '[]'",
        "ALTER TABLE simulation_sessions ADD COLUMN IF NOT EXISTS open_loops JSONB DEFAULT '[]'",
        """CREATE TABLE IF NOT EXISTS user_sessions (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            user_id UUID REFERENCES users(id) ON DELETE SET NULL,
            session_token VARCHAR UNIQUE,
            ip_address VARCHAR,
            user_agent VARCHAR,
            referrer VARCHAR,
            entry_page VARCHAR,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
            last_activity TIMESTAMP WITH TIME ZONE DEFAULT now(),
            duration_seconds FLOAT DEFAULT 0.0,
            is_bounce BOOLEAN DEFAULT TRUE
        );""",
        """CREATE TABLE IF NOT EXISTS page_visits (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            session_id UUID REFERENCES user_sessions(id) ON DELETE CASCADE,
            path VARCHAR NOT NULL,
            title VARCHAR,
            time_spent_seconds FLOAT DEFAULT 0.0,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
        );""",
    ]
    
    print("Starting force schema update...")
    for sql in sqls:
        async with migration_engine.begin() as conn:
            try:
                await conn.execute(text(sql))
                print(f"SUCCESS: {sql[:50]}...")
            except Exception as e:
                print(f"SKIPPED/FAILED: {sql[:50]}... | Reason: {str(e)[:100]}")
    
    await migration_engine.dispose()
    print("Done.")

if __name__ == "__main__":
    asyncio.run(run_fix())
