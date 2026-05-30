from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
import uuid
import json
import re
from typing import Optional
from pydantic import BaseModel

from app.database import get_db
from app.auth import get_current_user
from app.models.specialized_agents import SpecializedAgentSession, SpecializedAgentTurn
from app.services.llm_service import llm_service
from app.limiter import limiter
from app.routers.credits import deduct_credits

router = APIRouter()

class StartAgentRequest(BaseModel):
    title: Optional[str] = "New Session"
    agent_type: str

class AgentMessageRequest(BaseModel):
    content: str

def extract_json(text: str) -> dict:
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

AGENT_PROMPTS = {
    "gtm": """You are the VenturePrep Growth & Go-To-Market (GTM) Agent.
Your goal is to help founders build an acquisition strategy.

PHASE 1: Ask about target audience, current CAC, LTV, and main acquisition channels.
PHASE 2: Provide a GTM strategy and audit notes.

RULES: Return JSON format:
{
  "spoken_response": "Your message to the founder...",
  "internal_model": {"channels": []},
  "is_ready_to_report": true/false,
  "report": null OR {"strategy": "...", "cac_ltv_analysis": "...", "action_plan": []},
  "audit_notes": []
}""",
    "due_diligence": """You are the VenturePrep Due Diligence (Data Room) Agent.
Your goal is to simulate an aggressive VC associate hunting for red flags.

PHASE 1: Ask about cap table, IP assignments, standard operating procedures, and legal entities.
PHASE 2: Provide a diligence red-flag report.

RULES: Return JSON format:
{
  "spoken_response": "...",
  "internal_model": {},
  "is_ready_to_report": true/false,
  "report": null OR {"red_flags": [], "green_flags": [], "readiness_score": 0},
  "audit_notes": []
}""",
    "grant_writer": """You are the VenturePrep Grant Writer Agent.
Your goal is to help non-profit/social founders draft RFPs and grant proposals.

PHASE 1: Ask about their mission, the specific grant they are targeting, and their impact metrics.
PHASE 2: Draft the proposal outline and impact measurement framework.

RULES: Return JSON format:
{
  "spoken_response": "...",
  "internal_model": {},
  "is_ready_to_report": true/false,
  "report": null OR {"proposal_outline": "...", "impact_framework": []},
  "audit_notes": []
}""",
    "legal": """You are the VenturePrep Legal & Term Sheet Agent.
Your goal is to help founders understand term sheets and structural hygiene.

PHASE 1: Ask about their current term sheet, valuation, option pool, and vesting terms.
PHASE 2: Provide a legal breakdown and dilution model.

RULES: Return JSON format:
{
  "spoken_response": "...",
  "internal_model": {},
  "is_ready_to_report": true/false,
  "report": null OR {"predatory_clauses": [], "dilution_summary": "...", "counter_proposals": []},
  "audit_notes": []
}""",
    "term_sheet": """You are the VenturePrep Term Sheet Interrogator & Dilution Simulator.
Your goal is to act as an aggressive founder-aligned attorney and math-first VC deal specialist.

PHASE 1: Ask the founder about their proposed term sheet deals: the valuation (pre-money), fundraising ask (raise size), liquidation preference terms (e.g. 1x non-participating vs participating), option pool requirement, and anti-dilution style.
PHASE 2: Provide a comprehensive red-flag analysis, a mathematical exit dilution waterfall simulation, and professional negotiation email scripts.

RULES: You must return ONLY a valid JSON object matching this format:
{
  "spoken_response": "Your message to the founder...",
  "internal_model": {
    "valuation_usd": 10000000.0,
    "raise_usd": 2000000.0,
    "option_pool_pct": 10.0,
    "liquidation_preference": "1x participating"
  },
  "is_ready_to_report": true/false,
  "report": null OR {
    "headline_terms": "Pre-money valuation of $X.XM, Raise of $Y.YM, Z% Option Pool.",
    "red_flags": [
      "Detail of predatory or high-risk clauses found (e.g., participating preference, pre-money option pool shuffle, full-ratchet anti-dilution, aggressive board seat splits)."
    ],
    "dilution_sim": {
      "founder_payout_at_10m_exit": "Founder takes home $X.XXM (Y.Y% of exit)",
      "founder_payout_at_50m_exit": "Founder takes home $X.XXM (Y.Y% of exit)",
      "founder_payout_at_100m_exit": "Founder takes home $X.XXM (Y.Y% of exit)",
      "preference_overhang_note": "A highly specific, mathematically grounded warning showing how the liquidation preference and option pool shuffle impact founder cash payout."
    },
    "negotiation_scripts": [
      {
        "term": "Term Name (e.g. Liquidation Preference)",
        "original_clause": "Original wording from input",
        "counter_proposal_email": "Subject: Term Sheet - Alignment on [Term Name]\\n\\nDear [Investor Name],\\n\\nThank you for the partnership offer... [Professional, firm, founder-friendly email counter-wording]"
      }
    ]
  },
  "audit_notes": [
    "Concrete, highly specific legal/financial audit warnings."
  ]
}"""
}

AGENT_OPENINGS = {
    "gtm": "Hello. I am your Growth & GTM Agent. Let's analyze your acquisition strategy. Who is your primary target audience and what are your main acquisition channels right now?",
    "due_diligence": "I'm the Due Diligence Agent. Let's make sure your data room is bulletproof. Tell me about your legal entity structure and how you manage IP assignments.",
    "grant_writer": "Hi there! I am your Grant Writer Agent. Tell me about the specific grant or RFP you are applying for, and what your core impact mission is.",
    "legal": "Hello. I am your Legal & Term Sheet Agent. Let's review your term sheet or cap table. What is your current pre-money valuation and option pool size?",
    "term_sheet": "Hello! I am your Term Sheet Interrogator & Dilution Simulator. Let's make sure you aren't signing away your company. What is your pre-money valuation, target raise amount, and what liquidation preferences or option pool sizes has the investor requested?"
}

@router.post("/start")
@limiter.limit("5/minute")
async def start_specialized_agent(
    req: StartAgentRequest,
    request: Request,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    user_id = current_user.get("id")
    if req.agent_type not in AGENT_PROMPTS:
        raise HTTPException(status_code=400, detail="Invalid agent_type")

    # Check credits
    await deduct_credits(user_id, f"agent_{req.agent_type}", db)
    
    session_id = uuid.uuid4()
    new_session = SpecializedAgentSession(
        id=session_id,
        user_id=uuid.UUID(user_id),
        agent_type=req.agent_type,
        title=req.title,
        status="active"
    )
    db.add(new_session)
    
    opening = AGENT_OPENINGS[req.agent_type]
    turn = SpecializedAgentTurn(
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
async def send_agent_message(
    session_id: str,
    req: AgentMessageRequest,
    request: Request,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    s_uuid = uuid.UUID(session_id)
    result = await db.execute(select(SpecializedAgentSession).where(SpecializedAgentSession.id == s_uuid))
    session = result.scalars().first()
    
    if not session or str(session.user_id) != current_user.get("id"):
        raise HTTPException(status_code=404, detail="Session not found")
        
    db.add(SpecializedAgentTurn(session_id=s_uuid, speaker="user", content=req.content))
    await db.commit()
    
    turns_res = await db.execute(
        select(SpecializedAgentTurn).where(SpecializedAgentTurn.session_id == s_uuid).order_by(SpecializedAgentTurn.created_at)
    )
    turns = turns_res.scalars().all()
    
    messages = [{"role": "assistant" if t.speaker == "persona" else "user", "content": t.content} for t in turns]
    system_prompt = AGENT_PROMPTS[session.agent_type]
    
    try:
        raw_response = await llm_service.generate_chat_response(
            messages,
            system_prompt=system_prompt,
            model="claude-3-5-sonnet-20240620"
        )
        data = extract_json(raw_response)
        
        spoken = data.get("spoken_response", "I'm analyzing your data. Please tell me more.")
        
        if data.get("is_ready_to_report"):
            session.final_report = data.get("report")
            session.status = "completed"
            
        db.add(SpecializedAgentTurn(session_id=s_uuid, speaker="persona", content=spoken, logic_notes=data))
        await db.commit()
        
        return {
            "id": str(uuid.uuid4()),
            "role": "persona",
            "content": spoken,
            "report": data.get("report") if data.get("is_ready_to_report") else None,
            "audit_notes": data.get("audit_notes") if data.get("is_ready_to_report") else []
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/{session_id}/report")
async def get_agent_report(
    session_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    s_uuid = uuid.UUID(session_id)
    result = await db.execute(select(SpecializedAgentSession).where(SpecializedAgentSession.id == s_uuid))
    session = result.scalars().first()
    
    if not session or str(session.user_id) != current_user.get("id"):
        raise HTTPException(status_code=404, detail="Session not found")
        
    return {
        "session_id": session_id,
        "agent_type": session.agent_type,
        "report": session.final_report,
        "status": session.status
    }
