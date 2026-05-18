
import asyncio
from sqlalchemy import text
from app.database import engine

async def check_db():
    async with engine.connect() as conn:
        # Check tables
        result = await conn.execute(text("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'"))
        tables = [row[0] for row in result.fetchall()]
        print(f"Tables: {tables}")
        
        # Check agent0_sessions columns
        if 'agent0_sessions' in tables:
            result = await conn.execute(text("SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_name = 'agent0_sessions'"))
            details = [dict(row._mapping) for row in result.fetchall()]
            print(f"agent0_sessions details: {details}")
        
        # Check agent0_answers column nullability
        if 'agent0_answers' in tables:
            result = await conn.execute(text("SELECT column_name, is_nullable FROM information_schema.columns WHERE table_name = 'agent0_answers'"))
            nullability = {row[0]: row[1] for row in result.fetchall()}
            print(f"agent0_answers nullability: {nullability}")
        
        # Check agent0_reports columns
        if 'agent0_reports' in tables:
            result = await conn.execute(text("SELECT column_name FROM information_schema.columns WHERE table_name = 'agent0_reports'"))
            cols = [row[0] for row in result.fetchall()]
            print(f"agent0_reports columns: {cols}")

if __name__ == "__main__":
    asyncio.run(check_db())
