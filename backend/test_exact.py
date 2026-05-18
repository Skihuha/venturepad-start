
import asyncio
import uuid
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import engine, AsyncSessionLocal
from app.models.agent0 import Agent0Session, Agent0Answer

async def test_exact_payload():
    async with AsyncSessionLocal() as db:
        session_id = uuid.uuid4()
        print(f"Testing with session_id: {session_id}")
        
        try:
            # 1. Create session EXACTLY like the screenshot
            new_session = Agent0Session(
                id=session_id,
                user_id=None,
                email="skihuha11@gmail.com",
                status="processing",
                current_level=4,
                score=100.0,
                founder_stage="mvp",
                founder_voice_capture="",
            )
            db.add(new_session)
            print("Added session")
            
            # 2. Add multiple answers (to see if one fails)
            for i in range(5):
                answer = Agent0Answer(
                    session_id=session_id,
                    question_id=i + 1,
                    choice_id="some_choice",
                    text_answer=None,
                )
                db.add(answer)
            print("Added answers")
            
            await db.commit()
            print("Committed successfully")
            
        except Exception as e:
            print(f"Error during test: {type(e)} - {e}")
            import traceback
            traceback.print_exc()
            await db.rollback()

if __name__ == "__main__":
    asyncio.run(test_exact_payload())
