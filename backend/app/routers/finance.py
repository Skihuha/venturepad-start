from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import desc
import uuid
import json
import re
from typing import List, Optional
from pydantic import BaseModel

from app.database import get_db
from app.auth import get_current_user
from app.models.finance import FinanceSession, FinanceTurn
from app.models.users import FounderProfile
from app.services.llm_service import llm_service
from app.limiter import limiter
from app.routers.credits import deduct_credits

router = APIRouter()

# ── Schemas ───────────────────────────────────────────────────────────────────

class StartFinanceRequest(BaseModel):
    title: Optional[str] = "New Financial Model"

class FinanceMessageRequest(BaseModel):
    content: str

class FinanceProjectionResponse(BaseModel):
    session_id: str
    projection: dict
    audit_notes: list
    status: str

# ── Helpers ───────────────────────────────────────────────────────────────────

def extract_json(text: str) -> dict:
    """Robust JSON extractor for LLM responses."""
    for fence_pattern in [r"```json\s*([\s\S]+?)\s*```", r"```\s*([\s\S]+?)\s*```"]:
        match = re.search(fence_pattern, text)
        if match:
            try: return json.loads(match.group(1))
            except: pass
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end > start:
        try: return json.loads(text[start : end + 1])
        except: pass
    return {}

FINANCE_SYSTEM_PROMPT = """You are the VenturePrep Financial Controller Agent.
Your goal is to help founders build a robust, investor-ready financial model.

PHASE 1: DATA GATHERING
Ask about:
- Revenue streams (Product price, volumes)
- Growth rates (MoM or YoY)
- Cost of Goods Sold (COGS)
- Operating Expenses (Team, Marketing, Infrastructure)
- Current Cash in Bank

PHASE 2: PROJECTION & AUDIT
Once you have enough data, generate a 12-month projection and provide an "Audit" identifying logic gaps (e.g., 'Your marketing spend is too low to support that growth rate').

RULES:
1. Speak as a sharp, data-driven CFO.
2. Be skeptical of overly optimistic projections.
3. Always return your response in this JSON format:
{
  "spoken_response": "Your message to the founder...",
  "internal_model": {
    "revenue_streams": [],
    "growth_assumptions": {},
    "major_costs": []
  },
  "is_ready_to_project": true/false,
  "projection": null OR { "months": [], "revenue": [], "burn": [], "runway": 0 },
  "audit_notes": []
}
"""

# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.post("/start")
@limiter.limit("5/minute")
async def start_finance_session(
    req: StartFinanceRequest,
    request: Request,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    user_id = current_user.get("id")
    
    # Check credits
    await deduct_credits(user_id, "finance_modeler", db)
    
    session_id = uuid.uuid4()
    new_session = FinanceSession(
        id=session_id,
        user_id=uuid.UUID(user_id),
        title=req.title,
        status="active"
    )
    db.add(new_session)
    
    # Opening message
    opening = "Hello. I am your Financial Controller. To build your 12-month projection, let's start with your revenue. What is your primary product and what do you charge for it?"
    
    turn = FinanceTurn(
        session_id=session_id,
        speaker="persona",
        content=opening
    )
    db.add(turn)
    await db.commit()
    
    return {
        "session_id": str(session_id),
        "message": opening,
        "status": "active"
    }

@router.post("/{session_id}/message")
@limiter.limit("10/minute")
async def send_finance_message(
    session_id: str,
    req: FinanceMessageRequest,
    request: Request,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    s_uuid = uuid.UUID(session_id)
    result = await db.execute(select(FinanceSession).where(FinanceSession.id == s_uuid))
    session = result.scalars().first()
    
    if not session or str(session.user_id) != current_user.get("id"):
        raise HTTPException(status_code=404, detail="Session not found")
        
    # Save user turn
    db.add(FinanceTurn(session_id=s_uuid, speaker="user", content=req.content))
    await db.commit()
    
    # Get conversation history
    turns_res = await db.execute(
        select(FinanceTurn).where(FinanceTurn.session_id == s_uuid).order_by(FinanceTurn.created_at)
    )
    turns = turns_res.scalars().all()
    
    messages = [{"role": "assistant" if t.speaker == "persona" else "user", "content": t.content} for t in turns]
    
    # LLM Call
    try:
        raw_response = await llm_service.generate_chat_response(
            messages,
            system_prompt=FINANCE_SYSTEM_PROMPT,
            model="claude-3-5-sonnet-20241022"
        )
        data = extract_json(raw_response)
        
        spoken = data.get("spoken_response", "I'm analyzing your data. Could you tell me more about your growth assumptions?")
        
        # Update session data if we have a projection
        if data.get("is_ready_to_project"):
            session.projection_data = data.get("projection")
            session.audit_notes = data.get("audit_notes")
            session.input_data = data.get("internal_model")
            
        # Save persona turn
        db.add(FinanceTurn(session_id=s_uuid, speaker="persona", content=spoken, logic_notes=data))
        await db.commit()
        
        return {
            "id": str(uuid.uuid4()),
            "role": "persona",
            "content": spoken,
            "projection": data.get("projection") if data.get("is_ready_to_project") else None,
            "audit_notes": data.get("audit_notes") if data.get("is_ready_to_project") else []
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/{session_id}/projection")
async def get_finance_projection(
    session_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    s_uuid = uuid.UUID(session_id)
    result = await db.execute(select(FinanceSession).where(FinanceSession.id == s_uuid))
    session = result.scalars().first()
    
    if not session or str(session.user_id) != current_user.get("id"):
        raise HTTPException(status_code=404, detail="Session not found")
        
    return {
        "session_id": session_id,
        "projection": session.projection_data,
        "audit_notes": session.audit_notes,
        "status": session.status
    }
