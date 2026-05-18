"""
Migration script — Advisor marketplace Sprint 1
Adds new columns to existing tables and creates new tables.
Safe to run multiple times (uses IF NOT EXISTS / ADD COLUMN IF NOT EXISTS).
"""
import asyncio
import sys
sys.path.insert(0, ".")

from sqlalchemy import text
from app.database import engine, Base
import app.models  # ensures all models are registered


# Each statement is executed individually (asyncpg limitation)
STATEMENTS = [
    # ── advisor_requests ──────────────────────────────────────────────────
    "ALTER TABLE advisor_requests ADD COLUMN IF NOT EXISTS base_price_usd FLOAT",
    "ALTER TABLE advisor_requests ADD COLUMN IF NOT EXISTS turnaround_tier VARCHAR DEFAULT 'standard'",
    "ALTER TABLE advisor_requests ADD COLUMN IF NOT EXISTS tier_multiplier FLOAT DEFAULT 1.0",
    "ALTER TABLE advisor_requests ADD COLUMN IF NOT EXISTS revision_count INTEGER DEFAULT 0",
    "ALTER TABLE advisor_requests ADD COLUMN IF NOT EXISTS max_revisions INTEGER DEFAULT 2",
    "ALTER TABLE advisor_requests ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW()",

    # ── advisor_messages ──────────────────────────────────────────────────
    "ALTER TABLE advisor_messages ADD COLUMN IF NOT EXISTS message_type VARCHAR DEFAULT 'text'",
    "ALTER TABLE advisor_messages ADD COLUMN IF NOT EXISTS is_read_by_advisor BOOLEAN DEFAULT FALSE",
    "ALTER TABLE advisor_messages ADD COLUMN IF NOT EXISTS is_read_by_founder BOOLEAN DEFAULT FALSE",

    # ── advisor_deliverables ──────────────────────────────────────────────
    "ALTER TABLE advisor_deliverables ADD COLUMN IF NOT EXISTS title VARCHAR",
    "ALTER TABLE advisor_deliverables ADD COLUMN IF NOT EXISTS description TEXT",
    "ALTER TABLE advisor_deliverables ADD COLUMN IF NOT EXISTS deliverable_type VARCHAR DEFAULT 'document'",
    "ALTER TABLE advisor_deliverables ADD COLUMN IF NOT EXISTS loom_url VARCHAR",
    "ALTER TABLE advisor_deliverables ADD COLUMN IF NOT EXISTS voice_url VARCHAR",
    "ALTER TABLE advisor_deliverables ADD COLUMN IF NOT EXISTS video_url VARCHAR",
    "ALTER TABLE advisor_deliverables ADD COLUMN IF NOT EXISTS thumbnail_url VARCHAR",
    "ALTER TABLE advisor_deliverables ADD COLUMN IF NOT EXISTS duration_seconds INTEGER",
    "ALTER TABLE advisor_deliverables ADD COLUMN IF NOT EXISTS status VARCHAR DEFAULT 'submitted'",
    "ALTER TABLE advisor_deliverables ADD COLUMN IF NOT EXISTS revision_notes TEXT",
    "ALTER TABLE advisor_deliverables ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ DEFAULT NOW()",

    # ── advisor_transactions ──────────────────────────────────────────────
    "ALTER TABLE advisor_transactions ADD COLUMN IF NOT EXISTS paystack_reference VARCHAR",
    "ALTER TABLE advisor_transactions ADD COLUMN IF NOT EXISTS paystack_transfer_code VARCHAR",
    "ALTER TABLE advisor_transactions ADD COLUMN IF NOT EXISTS platform_fee_usd FLOAT",
    "ALTER TABLE advisor_transactions ADD COLUMN IF NOT EXISTS advisor_payout_usd FLOAT",
    "ALTER TABLE advisor_transactions ADD COLUMN IF NOT EXISTS payout_status VARCHAR DEFAULT 'pending'",

    # ── advisor_profiles ──────────────────────────────────────────────────
    "ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS avatar_url VARCHAR",
    "ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS linkedin_url VARCHAR",
    "ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS portfolio_url VARCHAR",
    "ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS calendar_link VARCHAR",
    "ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS years_experience INTEGER",
    "ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS sector_focus JSONB DEFAULT '[]'",
    "ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS stage_focus JSONB DEFAULT '[]'",
    "ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS geography JSONB DEFAULT '[]'",
    "ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS languages JSONB DEFAULT '[\"English\"]'",
    "ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS availability_status VARCHAR DEFAULT 'available'",
    "ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS max_active_jobs INTEGER DEFAULT 5",
    "ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS avg_rating FLOAT DEFAULT 0.0",
    "ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS jobs_completed INTEGER DEFAULT 0",

    # ── notifications ─────────────────────────────────────────────────────
    "ALTER TABLE notifications ADD COLUMN IF NOT EXISTS entity_type VARCHAR",
    "ALTER TABLE notifications ADD COLUMN IF NOT EXISTS entity_id VARCHAR",
    "ALTER TABLE notifications ADD COLUMN IF NOT EXISTS email_sent BOOLEAN DEFAULT FALSE",

    # ── articles ──────────────────────────────────────────────────────────
    "ALTER TABLE articles ADD COLUMN IF NOT EXISTS body TEXT",
    "ALTER TABLE articles ADD COLUMN IF NOT EXISTS is_native BOOLEAN DEFAULT FALSE",
    "ALTER TABLE articles ADD COLUMN IF NOT EXISTS category VARCHAR DEFAULT 'general'",
    "ALTER TABLE articles ADD COLUMN IF NOT EXISTS views_count INTEGER DEFAULT 0",
    "ALTER TABLE articles ADD COLUMN IF NOT EXISTS likes_count INTEGER DEFAULT 0",
    "ALTER TABLE articles ADD COLUMN IF NOT EXISTS read_time_minutes INTEGER",
    "ALTER TABLE articles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW()",

    # Convert articles.tags from VARCHAR to JSONB (safe: only if still varchar)
    """
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name='articles' AND column_name='tags' AND data_type='character varying'
      ) THEN
        ALTER TABLE articles ALTER COLUMN tags TYPE JSONB USING
          CASE WHEN tags IS NULL OR tags = '' THEN '[]'::jsonb
               ELSE to_jsonb(string_to_array(tags, ','))
          END;
      END IF;
    END$$
    """,

    # ── New tables ────────────────────────────────────────────────────────
    """
    CREATE TABLE IF NOT EXISTS advisor_reviews (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        request_id UUID REFERENCES advisor_requests(id) ON DELETE CASCADE,
        founder_id UUID REFERENCES founder_profiles(id) ON DELETE CASCADE,
        advisor_id UUID REFERENCES advisor_profiles(id) ON DELETE CASCADE,
        rating INTEGER NOT NULL,
        review_text TEXT,
        is_public BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        CONSTRAINT uq_advisor_review_request UNIQUE (request_id)
    )
    """,

    """
    CREATE TABLE IF NOT EXISTS vault_access_grants (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        vault_file_id UUID REFERENCES vault_files(id) ON DELETE CASCADE,
        advisor_id UUID REFERENCES advisor_profiles(id) ON DELETE CASCADE,
        request_id UUID REFERENCES advisor_requests(id) ON DELETE CASCADE,
        granted_by_founder_id UUID REFERENCES founder_profiles(id) ON DELETE CASCADE,
        access_level VARCHAR DEFAULT 'view',
        expires_at TIMESTAMPTZ,
        revoked_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW()
    )
    """,

    """
    CREATE TABLE IF NOT EXISTS article_likes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        article_id UUID REFERENCES articles(id) ON DELETE CASCADE,
        user_id UUID REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        CONSTRAINT uq_article_like UNIQUE (article_id, user_id)
    )
    """,

    """
    CREATE TABLE IF NOT EXISTS group_sessions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        advisor_id UUID REFERENCES advisor_profiles(id) ON DELETE CASCADE,
        title VARCHAR NOT NULL,
        description VARCHAR,
        session_type VARCHAR DEFAULT 'office_hours',
        max_attendees INTEGER DEFAULT 10,
        price_usd FLOAT DEFAULT 0.0,
        scheduled_at TIMESTAMPTZ NOT NULL,
        duration_minutes INTEGER DEFAULT 60,
        meeting_link VARCHAR,
        recording_url VARCHAR,
        status VARCHAR DEFAULT 'scheduled',
        tags JSONB DEFAULT '[]',
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
    )
    """,

    """
    CREATE TABLE IF NOT EXISTS group_session_attendees (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        session_id UUID REFERENCES group_sessions(id) ON DELETE CASCADE,
        founder_id UUID REFERENCES founder_profiles(id) ON DELETE CASCADE,
        payment_reference VARCHAR,
        attended BOOLEAN DEFAULT FALSE,
        joined_at TIMESTAMPTZ DEFAULT NOW(),
        CONSTRAINT uq_group_session_attendee UNIQUE (session_id, founder_id)
    )
    """,

    """
    CREATE TABLE IF NOT EXISTS referral_codes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID REFERENCES users(id) ON DELETE CASCADE,
        code VARCHAR NOT NULL,
        credits_per_referral INTEGER DEFAULT 50,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        CONSTRAINT uq_referral_code_user UNIQUE (user_id),
        CONSTRAINT uq_referral_code_value UNIQUE (code)
    )
    """,

    """
    CREATE TABLE IF NOT EXISTS referrals (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        referrer_id UUID REFERENCES users(id) ON DELETE CASCADE,
        referred_id UUID REFERENCES users(id) ON DELETE CASCADE,
        code VARCHAR NOT NULL,
        status VARCHAR DEFAULT 'pending',
        credits_awarded BOOLEAN DEFAULT FALSE,
        credits_amount INTEGER DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        CONSTRAINT uq_referral_referred_user UNIQUE (referred_id)
    )
    """,

    # ── Indexes ───────────────────────────────────────────────────────────
    "CREATE INDEX IF NOT EXISTS idx_advisor_reviews_advisor ON advisor_reviews(advisor_id)",
    "CREATE INDEX IF NOT EXISTS idx_vault_access_grants_advisor ON vault_access_grants(advisor_id)",
    "CREATE INDEX IF NOT EXISTS idx_article_likes_article ON article_likes(article_id)",
    "CREATE INDEX IF NOT EXISTS idx_group_sessions_advisor ON group_sessions(advisor_id)",
    "CREATE INDEX IF NOT EXISTS idx_referral_codes_code ON referral_codes(code)",
]


async def migrate():
    print("Starting advisor marketplace migration...")
    async with engine.begin() as conn:
        total = len(STATEMENTS)
        for i, stmt in enumerate(STATEMENTS, 1):
            stmt = stmt.strip()
            if not stmt:
                continue
            # Print a short label
            label = stmt[:60].replace("\n", " ").strip() + ("..." if len(stmt) > 60 else "")
            try:
                await conn.execute(text(stmt))
                print(f"  [{i}/{total}] OK: {label}")
            except Exception as e:
                err = str(e).split("\n")[0]
                print(f"  [{i}/{total}] SKIP ({err[:80]}): {label}")

    print("\nMigration complete ✅")


if __name__ == "__main__":
    asyncio.run(migrate())
