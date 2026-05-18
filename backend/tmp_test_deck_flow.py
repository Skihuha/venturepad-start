from fastapi.testclient import TestClient
from app.main import app
from app.auth import get_current_user
from app.models.users import User, FounderProfile
from app.database import AsyncSessionLocal
import asyncio

async def override_get_current_user():
    return {"id": "12345678-1234-5678-1234-567812345678", "role": "authenticated"}

app.dependency_overrides[get_current_user] = override_get_current_user

client = TestClient(app)

async def setup_db():
    async with AsyncSessionLocal() as db:
        user_id = "12345678-1234-5678-1234-567812345678"
        db.add(User(id=user_id, email="test@test.com", role="authenticated"))
        db.add(FounderProfile(user_id=user_id, full_name="Test founder"))
        try:
            await db.commit()
        except:
            await db.rollback() # User might already exist

asyncio.run(setup_db())

print("Testing Start Deck Build...")
response = client.post("/api/v1/decks/build/start", params={"business_type": "AI EdTech", "investor_type": "Pre-Seed Angels"})
print("Start code:", response.status_code)
if response.status_code == 200:
    data = response.json()
    build_id = data["id"]
    print(f"Session Build ID: {build_id}")
    print(f"Slides Extracted: {len(data.get('slides', []))}")
    if len(data.get('slides', [])) == 0:
        print("NOTE: Mock API key response triggered the fallback empty slide logic.")

    print("\nTesting Export Task...")
    export_res = client.post(f"/api/v1/decks/build/{build_id}/export")
    print("Export Status:", export_res.status_code)
    print("Export Res:", export_res.text)
    
    # Check the PPTX logic using the direct function since the celery route pushes it to bg
    from app.tasks.deck_tasks import async_export_deck
    res = asyncio.run(async_export_deck(build_id))
    print(f"Direct Export Worker Output: {res}")
