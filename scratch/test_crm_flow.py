import asyncio
import sys
import os
import uuid
from httpx import AsyncClient

# Adjust path to import app
sys.path.append(os.path.join(os.path.dirname(__file__), "..", "backend"))

from app.main import app
from app.auth import get_current_user
from app.database import get_db, engine
from sqlalchemy.future import select
from app.models import FounderProfile, User
from sqlalchemy.ext.asyncio import AsyncSession

# Mock user info
MOCK_USER_ID = "00000000-0000-0000-0000-000000000001"
MOCK_EMAIL = "mockfounder@test.com"

async def mock_get_current_user():
    return {
        "id": MOCK_USER_ID,
        "role": "founder",
        "email": MOCK_EMAIL,
        "full_name": "Mock Founder",
    }

async def run_async_tests():
    # Setup database helper to provision mock user and founder profile
    from app.database import AsyncSessionLocal
    async with AsyncSessionLocal() as db:
        user_uuid = uuid.UUID(MOCK_USER_ID)
        user = (await db.execute(select(User).where(User.id == user_uuid))).scalars().first()
        if not user:
            user = User(id=user_uuid, email=MOCK_EMAIL, role="founder")
            db.add(user)
            await db.flush()
        
        founder = (await db.execute(select(FounderProfile).where(FounderProfile.user_id == user_uuid))).scalars().first()
        if not founder:
            founder = FounderProfile(
                user_id=user_uuid,
                full_name="Mock Founder",
                startup_name="TestCo",
                sector="Fintech",
                stage="Seed",
                funding_target="$500k",
                founder_dna={"problem": "Payment friction", "solution": "API-first payments", "traction": "10k MRR"}
            )
            db.add(founder)
        else:
            founder.startup_name = "TestCo"
            founder.sector = "Fintech"
            founder.stage = "Seed"
            founder.founder_dna = {"problem": "Payment friction", "solution": "API-first payments", "traction": "10k MRR"}
            
        await db.commit()
    print("Test user and founder profile successfully provisioned.")

    # Setup dependency override
    app.dependency_overrides[get_current_user] = mock_get_current_user
    
    print("\n--- Running Async CRM Integration Tests ---")
    
    async with AsyncClient(app=app, base_url="http://test") as client:
        # 1. Fetch investors list
        print("Testing GET /api/v1/crm/investors...")
        res = await client.get("/api/v1/crm/investors")
        assert res.status_code == 200, f"Expected 200, got {res.status_code}: {res.text}"
        investors = res.json()
        print(f"Passed. Found {len(investors)} investors.")
        
        # 2. Create an investor entry
        print("Testing POST /api/v1/crm/investors...")
        payload = {
            "name": "Sarah Jenkins",
            "organization": "Accel Partners",
            "stageId": "lead",
            "amount": "$250,000",
            "email": "sarah@accel.com",
            "website": "https://accel.com",
            "notes": "Met at pizza mixer, interested in Fintech"
        }
        res = await client.post("/api/v1/crm/investors", json=payload)
        assert res.status_code == 200, f"Expected 200, got {res.status_code}: {res.text}"
        created_investor = res.json()
        investor_id = created_investor["id"]
        print(f"Passed. Created investor with ID: {investor_id}")
        
        # 3. Test matching thesis (RAG)
        print(f"Testing POST /api/v1/crm/investors/{investor_id}/match...")
        res = await client.post(f"/api/v1/crm/investors/{investor_id}/match")
        assert res.status_code == 200, f"Expected 200, got {res.status_code}: {res.text}"
        match_data = res.json()
        print(f"Passed. Match score: {match_data.get('relevanceScore')}%")
        print(f"Rationale: {match_data.get('matchRationale')}")
        
        # 4. Test generate outreach (bespoke copywriter)
        print(f"Testing POST /api/v1/crm/investors/{investor_id}/outreach...")
        res = await client.post(f"/api/v1/crm/investors/{investor_id}/outreach")
        assert res.status_code == 200, f"Expected 200, got {res.status_code}: {res.text}"
        outreach_data = res.json()
        print(f"Passed. LinkedIn note length: {len(outreach_data.get('linkedin_note', ''))} chars.")
        
        # 5. Test email verification
        print(f"Testing POST /api/v1/crm/investors/{investor_id}/verify...")
        res = await client.post(f"/api/v1/crm/investors/{investor_id}/verify")
        assert res.status_code == 200, f"Expected 200, got {res.status_code}: {res.text}"
        verify_data = res.json()
        print(f"Passed. Verification status: {verify_data.get('verificationStatus')}")
        
        # 6. Test post-call debrief (LLM feedback parsing)
        print(f"Testing POST /api/v1/crm/investors/{investor_id}/debrief...")
        debrief_payload = {
            "notes": "Had a 30m call. Sarah liked our growth rate of 15% MoM but was concerned about the competitive landscape in East Africa. Next steps: send deck, follow up in 2 weeks.",
            "call_date": "2026-06-05",
            "duration": 30
        }
        res = await client.post(f"/api/v1/crm/investors/{investor_id}/debrief", json=debrief_payload)
        assert res.status_code == 200, f"Expected 200, got {res.status_code}: {res.text}"
        debrief_data = res.json()
        print(f"Passed. Extracted objections: {debrief_data.get('objections')}")
        print(f"Extracted next steps: {debrief_data.get('next_steps')}")
        print(f"Suggested stage: {debrief_data.get('suggested_stage')}")
        
        # 7. Test fetch interactions history
        print(f"Testing GET /api/v1/crm/investors/{investor_id}/interactions...")
        res = await client.get(f"/api/v1/crm/investors/{investor_id}/interactions")
        assert res.status_code == 200, f"Expected 200, got {res.status_code}: {res.text}"
        interactions = res.json()
        print(f"Passed. Found {len(interactions)} logged interactions.")
        
        # 8. Test objection handler standalone endpoint
        print("Testing POST /api/v1/crm/objection-handler...")
        objection_payload = {"objection": "The African market is too small and fragmented for a venture-scale company."}
        res = await client.post("/api/v1/crm/objection-handler", json=objection_payload)
        assert res.status_code == 200, f"Expected 200, got {res.status_code}: {res.text}"
        objection_data = res.json()
        print(f"Passed. Handles: {list(objection_data.keys())}")
        
        # 9. Test investor updates writer
        print("Testing POST /api/v1/crm/generate-update...")
        update_payload = {
            "progress_bullets": [
                "Hit $15k MRR, growing at 12% MoM",
                "Launched our API integration with Stripe for African cards",
                "Added 2 new senior developers to the team"
            ],
            "target_crm_stage": "due-diligence",
            "tone": "professional"
        }
        res = await client.post("/api/v1/crm/generate-update", json=update_payload)
        assert res.status_code == 200, f"Expected 200, got {res.status_code}: {res.text}"
        update_data = res.json()
        print(f"Passed. Generated update: {update_data.get('subject')}")
        
        # 10. Clean up test investor
        print(f"Testing DELETE /api/v1/crm/investors/{investor_id}...")
        res = await client.delete(f"/api/v1/crm/investors/{investor_id}")
        assert res.status_code == 200, f"Expected 200, got {res.status_code}: {res.text}"
        print("Passed. Deleted test investor.")
        
    print("\nALL CRM INTEGRATION TESTS PASSED SUCCESSFULLY! 🎉")

if __name__ == "__main__":
    asyncio.run(run_async_tests())
