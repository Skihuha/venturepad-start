
import asyncio
from sqlalchemy import text
from app.database import engine

async def fix_db_schema():
    async with engine.begin() as conn:
        try:
            # AdvisorProfile columns
            await conn.execute(text("ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS avatar_url VARCHAR;"))
            await conn.execute(text("ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS linkedin_url VARCHAR;"))
            await conn.execute(text("ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS portfolio_url VARCHAR;"))
            await conn.execute(text("ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS calendar_link VARCHAR;"))
            await conn.execute(text("ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS years_experience INTEGER;"))
            await conn.execute(text("ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS sector_focus JSONB DEFAULT '[]'::jsonb;"))
            await conn.execute(text("ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS stage_focus JSONB DEFAULT '[]'::jsonb;"))
            await conn.execute(text("ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS geography JSONB DEFAULT '[]'::jsonb;"))
            await conn.execute(text("ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS languages JSONB DEFAULT '[\"English\"]'::jsonb;"))
            await conn.execute(text("ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS availability_status VARCHAR DEFAULT 'available';"))
            await conn.execute(text("ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS max_active_jobs INTEGER DEFAULT 5;"))
            await conn.execute(text("ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS avg_rating FLOAT DEFAULT 0.0;"))
            await conn.execute(text("ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS jobs_completed INTEGER DEFAULT 0;"))
            await conn.execute(text("ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS key_win VARCHAR;"))
            await conn.execute(text("ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS advising_style VARCHAR;"))
            await conn.execute(text("ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS notable_alumni JSONB DEFAULT '[]'::jsonb;"))
            await conn.execute(text("ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS min_founder_score INTEGER DEFAULT 0;"))
            await conn.execute(text("ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS packages JSONB DEFAULT '[]'::jsonb;"))

            # Credits tables
            await conn.execute(text("""
                CREATE TABLE IF NOT EXISTS user_credits (
                    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                    user_id UUID REFERENCES users(id) ON DELETE CASCADE UNIQUE,
                    balance INTEGER DEFAULT 100,
                    lifetime_awarded INTEGER DEFAULT 100,
                    lifetime_spent INTEGER DEFAULT 0,
                    created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
                    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now()
                );
            """))
            await conn.execute(text("""
                CREATE TABLE IF NOT EXISTS credit_transactions (
                    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
                    amount INTEGER NOT NULL,
                    transaction_type VARCHAR NOT NULL,
                    feature VARCHAR,
                    description VARCHAR,
                    created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
                );
            """))
            
            print("Database schema manually updated successfully.")
        except Exception as e:
            print(f"Error updating schema: {e}")

if __name__ == "__main__":
    asyncio.run(fix_db_schema())
