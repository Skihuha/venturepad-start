"""
Tests for Canonical Intelligence Router & Manual Research Path C
"""
import pytest
from httpx import AsyncClient, ASGITransport
from app.main import app


@pytest.mark.asyncio
async def test_canonical_api_suite():
    """Combined suite to test canonical intelligence API endpoints within single loop."""
    from app.database import engine
    transport = ASGITransport(app=app)
    try:
        async with AsyncClient(transport=transport, base_url="http://test") as ac:
            # 1. Test summary endpoint
            res = await ac.get("/api/v1/canonical/summary")
            assert res.status_code == 200
            data = res.json()
            assert data["investor_orgs"] >= 10
            assert data["funding_rounds"] >= 30
            assert data["investment_tickets"] >= 14
            assert data["kenya_preseed_m1_active"] is True
            assert data["network_status"] == "healthy"

            # 2. Test manual research submission (Path C)
            payload = {
                "canonical_name": "Nairobi Pre-Seed Syndicate",
                "hq_country": "KE",
                "website": "https://nairobipreseed.ke",
                "org_type": "angel_network",
                "operating_markets": ["KE"],
                "kenya_active_basis": "K1_OBSERVED_DEAL",
                "source_url": "https://nairobipreseed.ke/portfolio",
                "evidence_excerpt": "Nairobi Pre-Seed Syndicate deployed pre-seed checks in Kenyan logistics startups.",
                "researcher": "researcher:lead_auditor",
                "description": "Verified pre-seed syndicate in Nairobi",
                "lock_fields": True,
            }
            res2 = await ac.post("/api/v1/canonical/research/investor", json=payload)
            assert res2.status_code == 201
            data2 = res2.json()
            assert data2["status"] == "success"
            assert "investor_id" in data2
    finally:
        await engine.dispose()
