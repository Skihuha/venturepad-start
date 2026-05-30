import asyncio
from sqlalchemy import text
from app.database import engine

async def run_crm_sync():
    sqls = [
        # 1. Add relevance score column
        "ALTER TABLE crm_investor_entries ADD COLUMN relevance_score INTEGER",
        
        # 2. Add match rationale column
        "ALTER TABLE crm_investor_entries ADD COLUMN match_rationale TEXT",
        
        # 3. Add email verification status column
        "ALTER TABLE crm_investor_entries ADD COLUMN verification_status VARCHAR DEFAULT 'unverified'",
        
        # 4. Create founder ICP profiles table
        """CREATE TABLE IF NOT EXISTS founder_icp_profiles (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            founder_id UUID NOT NULL UNIQUE,
            target_stages JSONB DEFAULT '[]',
            target_sectors JSONB DEFAULT '[]',
            target_geographies JSONB DEFAULT '[]',
            min_check_size FLOAT,
            max_check_size FLOAT,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
        );"""
    ]
    
    print("[CRM DB SYNC] Starting CRM schema synchronization...")
    async with engine.begin() as conn:
        for sql in sqls:
            try:
                # Clean up gen_random_uuid/now defaults for local SQLite support if they fail
                await conn.execute(text(sql))
                print(f"[OK] Executed: {sql[:60]}...")
            except Exception as e:
                # Swallowing "already exists" errors since SQLite/SQL lacks clean IF NOT EXISTS for ADD COLUMN
                err_msg = str(e).lower()
                if "already exists" in err_msg or "duplicate column" in err_msg:
                    print(f"[EXISTS] Column already present: {sql[:60]}...")
                elif "gen_random_uuid" in err_msg:
                    # SQLite fallback schema for ICP table
                    sqlite_icp = """CREATE TABLE IF NOT EXISTS founder_icp_profiles (
                        id VARCHAR PRIMARY KEY,
                        founder_id VARCHAR NOT NULL UNIQUE,
                        target_stages TEXT DEFAULT '[]',
                        target_sectors TEXT DEFAULT '[]',
                        target_geographies TEXT DEFAULT '[]',
                        min_check_size REAL,
                        max_check_size REAL,
                        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                    );"""
                    try:
                        await conn.execute(text(sqlite_icp))
                        print("[OK] Executed SQLite fallback for founder_icp_profiles...")
                    except Exception as ex:
                        print(f"[FAIL] SQLite fallback failed: {str(ex)[:150]}")
                else:
                    print(f"[INFO] Skipping query: {sql[:60]}... | Reason: {str(e)[:150]}")
                    
    print("[CRM DB SYNC] Finished database synchronization.")

if __name__ == "__main__":
    asyncio.run(run_crm_sync())
