import asyncio
from sqlalchemy.future import select
from app.database import engine
from sqlalchemy import text

async def force_sync_columns():
    """Manually force-add the phased intelligence columns if they are missing."""
    cols = [
        "ALTER TABLE simulation_sessions ADD COLUMN IF NOT EXISTS current_phase INTEGER DEFAULT 1",
        "ALTER TABLE simulation_sessions ADD COLUMN IF NOT EXISTS founder_segment VARCHAR DEFAULT 'unknown'",
        "ALTER TABLE simulation_sessions ADD COLUMN IF NOT EXISTS understanding_confidence FLOAT DEFAULT 0.0",
        "ALTER TABLE simulation_turns ADD COLUMN IF NOT EXISTS logic_notes JSONB DEFAULT '{}'",
        "ALTER TABLE user_credits ADD COLUMN IF NOT EXISTS tier VARCHAR DEFAULT 'free'"
    ]
    
    async with engine.begin() as conn:
        for sql in cols:
            try:
                print(f"[SYNC] Running: {sql[:40]}...")
                await conn.execute(text(sql))
                print("[OK]")
            except Exception as e:
                print(f"[FAIL] {str(e)[:100]}")

if __name__ == "__main__":
    asyncio.run(force_sync_columns())
