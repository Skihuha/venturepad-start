import asyncio
from app.database import AsyncSessionLocal
from sqlalchemy.future import select
from sqlalchemy import update
from app.models.users import User

async def make_everyone_admin():
    async with AsyncSessionLocal() as db:
        # Get all users
        result = await db.execute(select(User))
        users = result.scalars().all()
        
        if not users:
            print("No users found! Please create an account in the frontend first.")
            return
            
        for u in users:
            print(f"Upgrading user {u.email} to ADMIN")
            u.role = "admin"
            
        await db.commit()
        print("Successfully upgraded to Admin!")

if __name__ == "__main__":
    asyncio.run(make_everyone_admin())
