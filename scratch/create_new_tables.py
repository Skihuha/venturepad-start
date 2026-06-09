import asyncio
import sys
import os

sys.path.append(os.path.join(os.path.dirname(__file__), "..", "backend"))

from app.database import engine
from sqlalchemy import text

async def create_tables():
    print("Connecting to DB to create new tables...")
    queries = [
        # 1. crm_investor_interactions
        """
        CREATE TABLE IF NOT EXISTS crm_investor_interactions (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            entry_id UUID REFERENCES crm_investor_entries(id) ON DELETE CASCADE,
            interaction_type VARCHAR NOT NULL,
            interaction_date TIMESTAMP WITH TIME ZONE DEFAULT now(),
            notes TEXT,
            next_follow_up TIMESTAMP WITH TIME ZONE,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
        );
        """,
        # Index for performance
        "CREATE INDEX IF NOT EXISTS ix_crm_investor_interactions_entry_id ON crm_investor_interactions(entry_id);",
        
        # 2. crm_outreach_templates
        """
        CREATE TABLE IF NOT EXISTS crm_outreach_templates (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            founder_id UUID REFERENCES founder_profiles(id) ON DELETE CASCADE,
            name VARCHAR NOT NULL,
            channel VARCHAR NOT NULL,
            subject VARCHAR,
            body TEXT NOT NULL,
            variables JSONB DEFAULT '{}'::jsonb,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
        );
        """,
        # Index
        "CREATE INDEX IF NOT EXISTS ix_crm_outreach_templates_founder_id ON crm_outreach_templates(founder_id);",
        
        # 3. investor_connections
        """
        CREATE TABLE IF NOT EXISTS investor_connections (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            investor_listing_id UUID REFERENCES investor_listings(id) ON DELETE CASCADE,
            advisor_id UUID REFERENCES advisor_profiles(id) ON DELETE CASCADE,
            founder_id UUID REFERENCES founder_profiles(id) ON DELETE CASCADE,
            connection_strength VARCHAR DEFAULT 'medium',
            context TEXT,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
        );
        """,
        # Indexes
        "CREATE INDEX IF NOT EXISTS ix_investor_connections_investor_listing_id ON investor_connections(investor_listing_id);",
        "CREATE INDEX IF NOT EXISTS ix_investor_connections_advisor_id ON investor_connections(advisor_id);",
        "CREATE INDEX IF NOT EXISTS ix_investor_connections_founder_id ON investor_connections(founder_id);"
    ]
    
    try:
        async with engine.begin() as conn:
            for q in queries:
                print(f"Executing: {q.strip().splitlines()[0]}...")
                await conn.execute(text(q))
        print("Successfully verified/created CRM tables manually.")
    except Exception as e:
        print("Failed to run DDL scripts manually:")
        import traceback
        traceback.print_exc()

if __name__ == "__main__":
    asyncio.run(create_tables())
