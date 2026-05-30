
import asyncio
import uuid
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import engine, AsyncSessionLocal
from app.models.agent0 import Agent0Session, Agent0Answer

async def test_complete_assessment():
    async with AsyncSessionLocal() as db:
        # Create a dummy user first
        user_id = uuid.uuid4()
        from app.models.users import User
        db.add(User(id=user_id, email=f"test_{uuid.uuid4()}@example.com", role="founder"))
        await db.flush()
        
        session_id = uuid.uuid4()
        print(f"Testing with session_id: {session_id} and user_id: {user_id}")
        
        try:
            # 1. Create session
            new_session = Agent0Session(
                id=session_id,
                user_id=user_id,
                email="test@example.com",
                current_level=4,
                score=100.0,
                founder_stage="traction",
                founder_voice_capture="",
                status="processing",
            )
            db.add(new_session)
            print("Added session")
            
            # 2. Save an answer
            answer = Agent0Answer(
                session_id=session_id,
                question_id=1,
                choice_id="A",
                text_answer=None,
            )
            db.add(answer)
            print("Added answer")
            
            await db.commit()
            print("Committed successfully")
            
        except Exception as e:
            print(f"Error during test: {type(e)} - {e}")
            await db.rollback()

if __name__ == "__main__":
    asyncio.run(test_complete_assessment())
