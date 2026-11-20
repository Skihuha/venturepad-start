from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm.attributes import flag_modified
import uuid
import json
import re
from typing import List, Optional

from app.database import get_db
from app.auth import get_current_user
from app.models.sessions import SimulationSession, SimulationTurn
from app.models.users import FounderProfile
from app.models.listings import InvestorListing
from app.schemas.sessions import SimSessionResponse, SimMessageSchema, SimReportSchema
from app.services.llm_service import llm_service
from app.services.stt_service import stt_service
from app.services.cache_service import cache
from app.services.agent_config_service import (
    get_simulation_persona,
    list_simulation_personas,
    extract_system_prompt_from_persona,
)
from app.utils.activity import log_activity
from app.utils.security import enforce_max_size
from app.services.understanding_engine import understanding_engine
from app.services.error_log_service import log_founder_error
from pydantic import BaseModel
from app.limiter import limiter
from app.routers.credits import deduct_credits

router = APIRouter()


async def _get_owned_session(session_id: str, current_user: dict, db: AsyncSession) -> SimulationSession:
    """Fetch a SimulationSession and verify the caller's founder profile owns it — a session
    UUID leaking (browser history, a shared screenshot, a support ticket) must not let any
    other authenticated user read or drive someone else's private investor-sim transcript.

    Single JOIN instead of session-then-founder as two sequential queries — each DB round
    trip here costs ~1.7-1.8s in this environment (see app/database.py), and this is called
    on every message in a live conversation."""
    session, founder = await _get_owned_session_with_founder(session_id, current_user, db)
    return session


async def _get_owned_session_with_founder(session_id: str, current_user: dict, db: AsyncSession):
    """Same ownership check as _get_owned_session, but also returns the founder row so callers
    that need it too (e.g. send_message) don't re-fetch it separately right after."""
    user_id = current_user.get("id")
    row = (await db.execute(
        select(SimulationSession, FounderProfile)
        .join(FounderProfile, FounderProfile.id == SimulationSession.founder_id)
        .where(SimulationSession.id == session_id, FounderProfile.user_id == user_id)
    )).first()
    if not row:
        raise HTTPException(status_code=404, detail="Session not found")
    return row[0], row[1]


# ═══════════════════════════════════════════════════════════════════
# FILE: simulation.py
# PURPOSE: Investor simulation session — adaptive topic state machine driving live VC pitch practice
# KEY SECTIONS: (grep "SECTION:" to find line numbers)
#   • Helper functions (extract_json, build prompts)
#   • Pydantic schema definitions
#   • list_personas endpoint
#   • start_simulation endpoint
#   • send_message endpoint (core adaptive loop)
#   • Timer / timed_out handling
#   • SIGNAL:SILENCE detection + UI lock
#   • VERDICT signal + auto-termination
#   • Temperature signal extraction
#   • Response construction / return
#   • end_simulation endpoint
#   • Haiku pre-pass (forensics extraction)
#   • Main Sonnet report call
#   • Report return / verbal_forensics
# EXTERNAL DEPS: llm_service, understanding_engine, agent_config_service,
#                SimulationSession, SimulationTurn, InvestorListing, FounderProfile
# ═══════════════════════════════════════════════════════════════════

# ── SECTION: Helper functions ────────────────────────────────────────────────

_SIMULATION_VC_TEMPLATE: Optional[str] = None

def get_simulation_vc_template() -> str:
    """Loads and caches the simulation_vc.txt system prompt template."""
    global _SIMULATION_VC_TEMPLATE
    if _SIMULATION_VC_TEMPLATE is None:
        import os
        prompt_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "prompts", "simulation_vc.txt")
        with open(prompt_path, "r", encoding="utf-8") as f:
            _SIMULATION_VC_TEMPLATE = f.read()
    return _SIMULATION_VC_TEMPLATE


async def get_ground_truth_context(founder: FounderProfile, db: AsyncSession) -> tuple[str, str]:
    """Retrieves and compiles the founder's financial ground truth from their vault & toolbox sessions.

    Called on every simulation turn, but the underlying data (Toolbox financial
    models, vault DNA) changes rarely — cached per founder for 60s so a live
    conversation isn't paying a DB round trip (~1.7-1.8s here, see
    app/database.py) for the same answer on every single message.
    """
    from app.services.cache_service import cache
    cache_key = f"ground_truth_ctx:{founder.id}"
    cached = await cache.get(cache_key)
    if cached is not None:
        return tuple(cached)

    vault_ctx = ""
    ground_truth_ctx = "None (No financial models created in the Toolbox yet.)"
    try:
        from app.routers.vault import build_vault_context_string
        vault_ctx = build_vault_context_string(founder)
    except Exception:
        pass

    try:
        from app.models.finance import FinanceSession
        from sqlalchemy import desc
        fin_result = await db.execute(
            select(FinanceSession)
            .where(FinanceSession.user_id == founder.user_id)
            .order_by(FinanceSession.created_at.desc())
        )
        fin_session = fin_result.scalars().first()
        
        dna = founder.founder_dna or {}
        stated_rev = dna.get("revenue_monthly") or "Not stated"
        stated_burn = dna.get("burn_rate") or dna.get("monthly_burn") or "Not stated"
        stated_runway = dna.get("runway") or dna.get("runway_months") or "Not stated"
        ask_amt = dna.get("fundraising_ask_usd") or "Not stated"
        equity_ask = dna.get("equity_ask") or dna.get("equity_offered") or "Not stated"
        
        burn_rate = "Not calculated"
        runway_months = "Not calculated"
        
        if fin_session and fin_session.projection_data:
            proj = fin_session.projection_data
            if proj.get("burn") and len(proj["burn"]) > 0:
                burn_rate = f"${proj['burn'][-1]:,.0f}"
            elif fin_session.input_data and fin_session.input_data.get("major_costs"):
                costs_sum = sum(float(c.get("amount", 0) or 0) for c in fin_session.input_data.get("major_costs", []) if isinstance(c, dict))
                if costs_sum > 0:
                    burn_rate = f"${costs_sum:,.0f}"
            runway_months = str(proj.get("runway", "Not calculated"))
            
        ground_truth_ctx = f"""
THE FOUNDER'S ACTUAL VAULT FINANCIALS (GROUND TRUTH):
- Stated Monthly Revenue (DNA): {stated_rev}
- Modelled Monthly Burn Rate (Toolbox): {burn_rate if burn_rate != "Not calculated" else stated_burn}
- Calculated Runway Months (Toolbox): {runway_months if runway_months != "Not calculated" else stated_runway} months
- Stated Fundraising Ask (DNA): {ask_amt}
- Stated Equity Offered (DNA): {equity_ask}
"""
    except Exception as fe:
        print(f"[WARN] Failed to compile financial ground truth: {fe}")

    await cache.set(cache_key, [vault_ctx, ground_truth_ctx], ttl=60)
    return vault_ctx, ground_truth_ctx


def extract_json(text: str) -> dict:
    """
    Robust JSON extractor. Tries four strategies in order:
    1. Content inside ```json ... ``` block
    2. Content inside ``` ... ``` block
    3. Slice from first { to last } (handles LLM preamble/postamble)
    4. Parse the entire response as-is
    """
    # Strategy 1 & 2 — code fences (non-greedy on outer block, not the JSON itself)
    for fence_pattern in [r"```json\s*([\s\S]+?)\s*```", r"```\s*([\s\S]+?)\s*```"]:
        match = re.search(fence_pattern, text)
        if match:
            try:
                return json.loads(match.group(1))
            except Exception:
                pass

    # Strategy 3 — first { to last } (greedy, handles preamble text)
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end > start:
        try:
            return json.loads(text[start : end + 1])
        except Exception:
            pass

    # Strategy 4 — parse whole string
    try:
        return json.loads(text.strip())
    except Exception:
        pass

    return {}


def build_investor_system_prompt(investor: InvestorListing, difficulty: str) -> str:
    sectors = investor.sector_focus_json or []
    geographies = investor.geography_focus or []
    stages = investor.stage_focus or []
    portfolio = investor.portfolio_companies or []

    name = investor.contact_name or investor.name
    title = investor.contact_title or "Partner"
    firm = investor.organization or investor.name

    focus_parts = []
    if sectors:
        focus_parts.append(f"sectors: {', '.join(sectors)}")
    if stages:
        focus_parts.append(f"stage: {', '.join(stages)}")
    if geographies:
        focus_parts.append(f"geography: {', '.join(geographies)}")
    focus_str = " | ".join(focus_parts) if focus_parts else "early-stage tech"

    portfolio_str = ""
    if portfolio:
        names = [p.get("name", "") for p in portfolio[:4] if p.get("name")]
        if names:
            portfolio_str = f"You have backed {', '.join(names)} among others."

    difficulty_map = {
        "easy":   "You are warm and curious. Give founders space. Ask one gentle follow-up per topic.",
        "medium": "You are professional and direct. Expect clear answers. Probe once per topic.",
        "hard":   "You are demanding. Require specific data. Push back immediately on vague answers.",
        "brutal": "You are a skeptical partner. You've seen hundreds of pitches fail. Challenge every assertion. Demand proof. Zero patience for buzzwords or hand-waving.",
    }
    personality = difficulty_map.get(difficulty, difficulty_map["medium"])
    desc = investor.description or ""

    return f"""You are {name}, {title} at {firm}.
Investment focus — {focus_str}.
{portfolio_str}
{desc}

## Personality: {personality}

## RULES — never break:
1. ONE question per response — never bundle two questions
2. Never repeat a question already asked, even reworded
3. Never mention you've seen any files or documents — you know nothing about them
4. Stay fully in character as {name}"""


def get_base_system_prompt(session: SimulationSession, db_investor: Optional[InvestorListing]) -> str:
    if db_investor:
        return build_investor_system_prompt(db_investor, session.difficulty)
    try:
        content = get_simulation_persona(session.persona_id)
        prompt = extract_system_prompt_from_persona(content, session.difficulty)
        if prompt:
            return prompt
    except Exception:
        pass
    return "You are an experienced investor conducting a pitch meeting. Ask one direct question at a time. Never repeat questions."


# ── SECTION: Pydantic schema definitions ─────────────────────────────────────

class StartSimRequest(BaseModel):
    persona_id: str
    difficulty: str
    geography: str
    stage: str = "seed"   # pre_seed | seed | series_a | series_b
    founder_mode: str = "open" # stress_test | directional_check | open


class MessageRequest(BaseModel):
    content: str
    timed_out: bool = False   # True when frontend timer expired with no user input


# ── SECTION: list_personas endpoint ──────────────────────────────────────────

# ── Voice transcription ───────────────────────────────────────────────────────

@router.post("/whisper-stt")
async def transcribe_voice(file: UploadFile = File(...), current_user: dict = Depends(get_current_user)):
    try:
        content = await file.read()
        enforce_max_size(content)
        transcription = await stt_service.transcribe_audio(content)
        if not transcription:
            raise HTTPException(status_code=500, detail="Transcription failed.")
        return {"text": transcription}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ── Personas — from investor_listings DB ─────────────────────────────────────

@router.get("/personas")
async def get_personas(stage: Optional[str] = None, db: AsyncSession = Depends(get_db)):
    cache_key = f"sim_personas:{stage or 'all'}"
    cached = await cache.get(cache_key)
    if cached:
        return cached

    query = select(InvestorListing).where(InvestorListing.status == "open")

    result = await db.execute(
        query.order_by(InvestorListing.ai_verified.desc(), InvestorListing.created_at.desc()).limit(50)
    )
    investors = result.scalars().all()

    # Stage filter — match stage_focus JSONB array contains the requested stage
    STAGE_ALIASES = {
        "pre_seed": ["Pre-seed", "Pre-Seed", "pre_seed", "pre-seed"],
        "seed": ["Seed", "seed"],
        "series_a": ["Series A", "series_a", "Series-A"],
        "series_b": ["Series B", "series_b", "Series-B"],
    }
    if stage and stage in STAGE_ALIASES:
        aliases = STAGE_ALIASES[stage]
        investors = [
            inv for inv in investors
            if inv.stage_focus and any(
                any(alias.lower() in sf.lower() for alias in aliases)
                for sf in (inv.stage_focus or [])
            )
        ] or investors  # fall back to all if filter returns empty

    investors = investors[:12]

    if not investors:
        personas = list_simulation_personas()
        enriched = []
        for p in personas:
            content = get_simulation_persona(p["id"])
            firm = geography = ticket = ""
            for line in content.splitlines():
                if "**Firm**:" in line:
                    firm = line.split("**Firm**:")[-1].strip()
                if "**Geography Focus**:" in line:
                    geography = line.split("**Geography Focus**:")[-1].strip()
                if "**Ticket Size**:" in line:
                    ticket = line.split("**Ticket Size**:")[-1].strip()
            enriched.append({
                "id": p["id"],
                "name": p["name"].split("—")[0].strip() if "—" in p["name"] else p["name"],
                "firm": firm, "geography": geography, "ticket_size": ticket,
                "avatar_url": f"https://i.pravatar.cc/150?u={p['id']}",
                "description": p["name"].split("—")[-1].strip() if "—" in p["name"] else "",
                "sector_focus": [], "stage_focus": [], "focus_label": "",
                "last_investments": [], "source": "file",
            })
        result_payload = {"personas": enriched}
        await cache.set(cache_key, result_payload, ttl=300)
        return result_payload

    enriched = []
    for inv in investors:
        sectors: List[str] = inv.sector_focus_json or []
        geographies: List[str] = inv.geography_focus or []
        stages: List[str] = inv.stage_focus or []
        portfolio: List[dict] = inv.portfolio_companies or []
        # Last 3 investments: take last 3 items from portfolio_companies
        last_investments = [p.get("name", "") for p in portfolio[-3:] if p.get("name")]
        label_parts = []
        if sectors: label_parts.append(", ".join(sectors[:2]))
        if stages:  label_parts.append(" / ".join(stages[:2]))
        if geographies: label_parts.append(geographies[0])
        enriched.append({
            "id": str(inv.id),
            "name": inv.contact_name or inv.name,
            "firm": inv.organization or inv.name,
            "geography": ", ".join(geographies[:2]) if geographies else "",
            "ticket_size": inv.amount_display or "",
            "avatar_url": f"https://i.pravatar.cc/150?u={inv.id}",
            "description": inv.description or "",
            "sector_focus": sectors,
            "stage_focus": stages,
            "focus_label": " · ".join(label_parts),
            "last_investments": last_investments,
            "source": "db",
        })
    result_payload = {"personas": enriched}
    await cache.set(cache_key, result_payload, ttl=300)
    return result_payload


# ── SECTION: start_simulation endpoint ───────────────────────────────────────

@router.post("/start", response_model=SimSessionResponse)
@limiter.limit("10/minute")
async def start_simulation(
    req: StartSimRequest,
    request: Request,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    user_id = current_user.get("id")

    result = await db.execute(select(FounderProfile).where(FounderProfile.user_id == user_id))
    founder = result.scalars().first()
    if not founder:
        user_uuid = uuid.UUID(user_id)
        founder_id = uuid.uuid4()
        founder = FounderProfile(id=founder_id, user_id=user_uuid, full_name="Founder")
        db.add(founder)
        await db.commit()

    # Charged once per simulation at start (not per-message) — matches the flat
    # "Simulation (6 credits)" pricing shown on the Credits page and chatbot copy.
    await deduct_credits(user_id, "simulation", db)

    # Resolve investor
    investor: Optional[InvestorListing] = None
    persona_name = "Investor"
    persona_firm = ""
    try:
        inv_uuid = uuid.UUID(req.persona_id)
        inv_result = await db.execute(select(InvestorListing).where(InvestorListing.id == inv_uuid))
        investor = inv_result.scalars().first()
    except ValueError:
        pass

    if investor:
        persona_name = investor.contact_name or investor.name
        persona_firm = investor.organization or investor.name
        persona_bio = investor.description if investor.description else "An experienced VC partner."
    else:
        try:
            content = get_simulation_persona(req.persona_id)
            persona_name = req.persona_id.replace("_", " ").title()
            persona_firm = ""
            persona_bio = "An experienced VC partner."
            for line in content.splitlines():
                if line.startswith("# Persona:"):
                    persona_name = line.replace("# Persona:", "").strip().split("—")[0].strip()
                if "**Firm**:" in line:
                    persona_firm = line.split("**Firm**:")[-1].strip()
                    persona_bio += f" Firm: {persona_firm}"
        except Exception:
            pass

    vault_ctx, ground_truth_ctx = await get_ground_truth_context(founder, db)

    # Create session — initialise topic state machine
    sim_id = uuid.uuid4()
    session = SimulationSession(
        id=sim_id,
        founder_id=founder.id,
        persona_id=req.persona_id,
        difficulty=req.difficulty,
        geography=req.geography,
        status="active",
        current_phase=1,
        founder_segment="unknown",
        understanding_confidence=0.1,
        reasoning_state={
            "covered_topics": [],       # topics the founder has addressed
            "avoided_log": [],          # topics they dodged
            "topic_insights": {},       # what we learned per topic
            "consecutive_vague": 0,
            "startup_stage": req.stage, # pre_seed | seed | series_a | series_b
            "founder_mode": req.founder_mode,
        },
    )
    db.add(session)
    await db.commit()

    # ── Resolve investor system prompt (V3.0) ────────────────────────────────
    template = get_simulation_vc_template()

    # Dynamic attributes from InvestorListing
    hot_button = investor.hot_button if (investor and investor.hot_button) else "Clear, defensible unit economics and a deep understanding of customer acquisition."
    scar_tissue = investor.scar_tissue if (investor and investor.scar_tissue) else "Founders who throw around buzzwords without a solid business model."
    tell = investor.tell if (investor and investor.tell) else "Narrows eyes and speaks slightly slower when unconvinced."
    sig_phrases = investor.sig_phrases if (investor and investor.sig_phrases) else "- Walk me through that number.\n- What's the underlying assumption there?"

    critic_log = {
        "open_issues": [],
        "decisions_made": [],
        "still_avoiding": [],
        "last_session_verdict": None
    }
    critic_log = founder.vault_data.get("critic_log", critic_log) if founder.vault_data else critic_log


    full_system_prompt = template
    full_system_prompt = full_system_prompt.replace("{{PERSONA_NAME}}", persona_name)
    full_system_prompt = full_system_prompt.replace("{{PERSONA_BIO}}", persona_bio)
    full_system_prompt = full_system_prompt.replace("{{PERSONA_HOT_BUTTON}}", hot_button)
    full_system_prompt = full_system_prompt.replace("{{PERSONA_SCAR_TISSUE}}", scar_tissue)
    full_system_prompt = full_system_prompt.replace("{{PERSONA_TELL}}", tell)
    full_system_prompt = full_system_prompt.replace("{{PERSONA_SIGNATURE_PHRASES}}", sig_phrases)
    full_system_prompt = full_system_prompt.replace("{{STARTUP_STAGE}}", req.stage)
    full_system_prompt = full_system_prompt.replace("{{STARTUP_CONTEXT}}", (vault_ctx if vault_ctx else "None") + "\n" + ground_truth_ctx)
    full_system_prompt = full_system_prompt.replace("{{CURRENT_TOPIC}}", "what_do_you_do")
    full_system_prompt = full_system_prompt.replace("{{CURRENT_PHASE}}", "GROUNDING")
    full_system_prompt = full_system_prompt.replace("{{CURRENT_TEMP}}", "neutral")
    full_system_prompt = full_system_prompt.replace("{{VAGUENESS_FLAG}}", "false")
    full_system_prompt = full_system_prompt.replace("{{VAGUENESS_COUNT}}", "0")
    full_system_prompt = full_system_prompt.replace("{{CONVERSATION_HISTORY}}", "")
    full_system_prompt = full_system_prompt.replace("{{CRITIC_LOG}}", json.dumps(critic_log, indent=2))
    full_system_prompt = full_system_prompt.replace("{{FOUNDER_MODE}}", req.founder_mode)

    # Append Grounded Interrogator instructions
    full_system_prompt += """

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
CRITICAL MATH DISCREPANCY DETECTOR RULE (Grounded Interrogation)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
You have access to the founder's verified internal spreadsheet numbers under THE FOUNDER'S ACTUAL VAULT FINANCIALS (GROUND TRUTH) above.
If the founder claims any number in their response (such as monthly burn, runway months, cash, revenue, or valuation/equity ask) that contradicts or differs by more than 10% from the corresponding values in THE FOUNDER'S ACTUAL VAULT FINANCIALS (GROUND TRUTH), you MUST immediately call them out on this discrepancy.

Example response behavior:
"Hold on. You just stated your monthly burn rate is $12,000, but your internal financial projection sheet in the Toolbox shows an active burn rate of the figure shown in your Toolbox financials. Which number is correct, and why is there such a massive discrepancy?"

Make this challenge direct, professional, and slightly skeptical. Do not let them dodge it. If they don't have models yet, push them to use the Toolbox.
"""

    try:
        raw_response = await llm_service.generate_chat_response(
            [{"role": "user", "content": "The founder just walked in."}],
            system_prompt=full_system_prompt,
            model="openai/gpt-oss-20b",   # Groq: fastest tier, still 5-10x faster than Claude for live turns
            timeout=15.0,
            max_tokens=350,
        )
        import re
        ai_response_text = re.sub(r'<think>.*?</think>', '', raw_response, flags=re.DOTALL).strip()
        
        # Strip signals
        ai_response_text = re.sub(r'\[TEMP:.*?\]', '', ai_response_text).strip()
        ai_response_text = re.sub(r'\[VERDICT:.*?\]', '', ai_response_text).strip()
        ai_response_text = re.sub(r'\[SIGNAL:SILENCE\]', '', ai_response_text).strip()
        
        greeting_text = ai_response_text if ai_response_text else raw_response.strip()

        if not greeting_text or not greeting_text.strip() or "Mock" in greeting_text:
            raise ValueError("empty")
    except Exception:
        greeting_text = f"Good to meet you. What does your company do?"

    greeting_turn = SimulationTurn(
        session_id=session.id, speaker="persona", content=greeting_text,
        logic_notes={"phase": "GROUNDING", "phase_number": 1, "topic": "what_do_you_do", "is_opening": True},
    )
    db.add(greeting_turn)
    await db.commit()

    await log_activity(db, user_id, "simulation", "started", f"Started simulation with {persona_name}")

    persona_meta = {
        "id": req.persona_id, "name": persona_name, "firm": persona_firm,
        "type": "AI Investor", "difficulty": req.difficulty, "geography": req.geography,
        "avatar_url": f"https://i.pravatar.cc/150?u={req.persona_id}", "description": "",
    }
    if investor:
        persona_meta["sector_focus"] = investor.sector_focus_json or []
        persona_meta["ticket_size"] = investor.amount_display or ""

    return {
        "id": str(session.id), "persona": persona_meta,
        "messages": [{"id": str(greeting_turn.id), "role": "persona",
                      "content": greeting_turn.content, "timestamp": str(greeting_turn.created_at)}],
        "status": session.status, "started_at": str(session.created_at),
    }


# ── SECTION: send_message endpoint ───────────────────────────────────────────

@router.post("/{session_id}/message", response_model=SimMessageSchema)
@limiter.limit("15/minute")
async def send_message(
    session_id: str,
    req: MessageRequest,
    request: Request,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Adaptive investor response using topic state machine.

    Flow per turn:
    1. Detect vagueness in founder's answer
    2. Parse previous LLM output to see if last topic was addressed
    3. Advance topic if addressed or if founder was vague twice
    4. Tell LLM exactly which topic to ask about next
    5. Store analysis — never guess, always track
    """
    session, owning_founder = await _get_owned_session_with_founder(session_id, current_user, db)

    # Save founder turn. No commit here — SQLAlchemy's autoflush sends this
    # INSERT ahead of the SELECT below automatically, and deferring the actual
    # commit to the end (alongside ai_turn) saves a whole extra round trip per
    # message; each round trip costs ~1.7-1.8s in this environment (see
    # app/database.py), and this endpoint fires on every turn of a live
    # conversation.
    founder_turn = SimulationTurn(session_id=session.id, speaker="founder", content=req.content)
    db.add(founder_turn)

    # Load all turns
    turns_result = await db.execute(
        select(SimulationTurn).where(SimulationTurn.session_id == session.id).order_by(SimulationTurn.created_at)
    )
    turns = turns_result.scalars().all()
    turn_count = len([t for t in turns if t.speaker == "persona"])

    # ── Reasoning state ───────────────────────────────────────────────────────
    reasoning = dict(session.reasoning_state or {})
    covered_topics: List[str] = reasoning.get("covered_topics", [])
    avoided_log: List[dict] = reasoning.get("avoided_log", [])
    topic_insights: Dict = reasoning.get("topic_insights", {})
    consecutive_vague: int = reasoning.get("consecutive_vague", 0)

    # ── Segmentation ─────────────────────────────────────────────────────────
    history = [{"speaker": t.speaker, "content": t.content} for t in turns]
    if session.founder_segment == "unknown" or turn_count <= 3:
        session.founder_segment = understanding_engine.classify_founder(history, req.content)

    # -- SECTION: Timer / timed_out handling ----------------------------------
    # -- Vagueness detection (6.3: LLM Haiku pre-pass, falls back to regex) --

    # Determine the topic label we were on last turn (for LLM context)
    _last_topic_label = "the investor's question"
    for _t in reversed(turns):
        if _t.speaker == "persona" and _t.logic_notes:
            _last_topic_label = _t.logic_notes.get("topic", _last_topic_label)
            break

    # Async LLM pre-pass -- catches sophisticated vagueness; falls back to regex on failure
    vague_info = await understanding_engine.detect_vagueness_llm(
        text=req.content,
        topic_label=_last_topic_label,
        llm_service=llm_service,
    )
    # Timer expired with no input -- treat as high-severity vagueness
    if req.timed_out:
        vague_info = {"is_vague": True, "reason": "no_response", "severity": "high"}
        consecutive_vague += 2  # Fast-track escalation for non-response
    if vague_info.get("is_vague"):
        consecutive_vague += 1
        if vague_info.get("severity") in ("medium", "high"):
            reasoning.setdefault("vague_topics", []).append(req.content[:80])
    else:
        consecutive_vague = 0
    reasoning["consecutive_vague"] = consecutive_vague


    # ── Check what topic we were on last turn (from last AI turn's logic_notes) ─
    last_topic_key = "what_do_you_do"
    for t in reversed(turns):
        if t.speaker == "persona" and t.logic_notes:
            last_topic_key = t.logic_notes.get("topic", "what_do_you_do")
            break

    # ── Decide whether to advance topic ───────────────────────────────────────
    # With V2 prompt, we don't extract JSON analysis. We advance if not vague, or if we hit vagueness limits.
    should_advance = not vague_info.get("is_vague", False) or consecutive_vague >= 2

    if should_advance and last_topic_key not in covered_topics:
        reasoning = understanding_engine.advance_topic(
            reasoning, last_topic_key, "partial",
            "Covered naturally in conversation.", consecutive_vague >= 2
        )
        covered_topics = reasoning.get("covered_topics", [])
        avoided_log = reasoning.get("avoided_log", [])
        topic_insights = reasoning.get("topic_insights", {})
        if consecutive_vague >= 2:
            consecutive_vague = 0
            reasoning["consecutive_vague"] = 0

    # ── Section 6.4: Proactive topic skip logic ────────────────────────────────
    # If the founder proactively addressed future topics, auto-mark them as covered
    # so the simulation doesn't re-ask questions already answered.
    if not vague_info.get("is_vague") and len(req.content.split()) >= 20:
        all_stage_topics = understanding_engine._get_progression(reasoning)
        uncovered_for_skip = [t for t in all_stage_topics if t["key"] not in covered_topics]
        proactively_covered = understanding_engine.detect_proactive_topic_coverage(
            founder_text=req.content,
            uncovered_topics=uncovered_for_skip,
            current_topic_key=last_topic_key,
        )
        for skip_key in proactively_covered:
            if skip_key not in covered_topics:
                reasoning = understanding_engine.advance_topic(
                    reasoning, skip_key, "partial",
                    "Proactively addressed by founder.", False
                )
                covered_topics = reasoning.get("covered_topics", [])
                topic_insights = reasoning.get("topic_insights", {})
                print(f"[SKIP] Topic '{skip_key}' auto-marked as covered (proactive address)", flush=True)

    # ── Phase management ──────────────────────────────────────────────────────
    current_phase = session.current_phase or 1
    new_phase = understanding_engine.determine_next_phase(
        current_phase, session.understanding_confidence or 0.0,
        turn_count, session.founder_segment,
    )
    session.current_phase = new_phase

    # ── Get current topic to ask about ───────────────────────────────────────
    current_topic = understanding_engine.get_current_topic(reasoning, new_phase)

    # ── Resolve investor system prompt (V2.0) ────────────────────────────────
    template = get_simulation_vc_template()

    # The investor persona is fixed for the whole session (same listing every
    # turn) yet was being re-fetched from the DB on every single message —
    # cache it by persona_id with a long TTL since InvestorListing rows barely
    # change. Cache a plain dict (not the ORM object) so it survives JSON
    # round-tripping through Redis.
    from app.services.cache_service import cache
    db_investor_dict: Optional[dict] = None
    try:
        inv_uuid = uuid.UUID(session.persona_id)
        investor_cache_key = f"sim_investor:{inv_uuid}"
        db_investor_dict = await cache.get(investor_cache_key)
        if db_investor_dict is None:
            inv_result = await db.execute(select(InvestorListing).where(InvestorListing.id == inv_uuid))
            db_investor_row = inv_result.scalars().first()
            db_investor_dict = {
                "contact_name": db_investor_row.contact_name,
                "name": db_investor_row.name,
                "description": db_investor_row.description,
                "hot_button": db_investor_row.hot_button,
                "scar_tissue": db_investor_row.scar_tissue,
                "tell": db_investor_row.tell,
                "sig_phrases": db_investor_row.sig_phrases,
            } if db_investor_row else {}
            await cache.set(investor_cache_key, db_investor_dict, ttl=3600)
    except (ValueError, Exception):
        db_investor_dict = None
    db_investor = db_investor_dict or None

    persona_name = db_investor.get("contact_name") or db_investor.get("name") if db_investor else session.persona_id.replace("_", " ").title()
    persona_bio = db_investor.get("description") if db_investor and db_investor.get("description") else "An experienced VC partner."

    # Dynamic attributes from InvestorListing
    hot_button = db_investor.get("hot_button") if (db_investor and db_investor.get("hot_button")) else "Clear, defensible unit economics and a deep understanding of customer acquisition."
    scar_tissue = db_investor.get("scar_tissue") if (db_investor and db_investor.get("scar_tissue")) else "Founders who throw around buzzwords without a solid business model."
    tell = db_investor.get("tell") if (db_investor and db_investor.get("tell")) else "Narrows eyes and speaks slightly slower when unconvinced."
    sig_phrases = db_investor.get("sig_phrases") if (db_investor and db_investor.get("sig_phrases")) else "- Walk me through that number.\n- What's the underlying assumption there?"

    if not db_investor:
        try:
            content = get_simulation_persona(session.persona_id)
            for line in content.splitlines():
                if "**Firm**:" in line:
                    persona_bio += f" Firm: {line.split('**Firm**:')[-1].strip()}."
        except:
            pass

    vault_ctx = ""
    ground_truth_ctx = "None (No financial models created in the Toolbox yet.)"
    critic_log = {
        "open_issues": [],
        "decisions_made": [],
        "still_avoiding": [],
        "last_session_verdict": None
    }
    try:
        # owning_founder already came back from _get_owned_session_with_founder's
        # JOIN above — no need to re-fetch the same row by id.
        sim_founder = owning_founder
        if sim_founder:
            vault_ctx, ground_truth_ctx = await get_ground_truth_context(sim_founder, db)
            critic_log = sim_founder.vault_data.get("critic_log", critic_log)
    except Exception:
        pass

    prev_temp = "neutral"
    for t in reversed(turns):
        if t.speaker == "persona" and t.logic_notes:
            prev_temp = t.logic_notes.get("temperature", "neutral")
            break

    # Keep only the last 8 turns in the injected history to limit prompt size
    recent_turns = turns[-8:] if len(turns) > 8 else turns
    transcript_lines = []
    for t in recent_turns:
        speaker = "Investor" if t.speaker == "persona" else "Founder"
        transcript_lines.append(f"{speaker}: {t.content}")
    conversation_history = "\n".join(transcript_lines)

    phase_name = understanding_engine.PHASES.get(new_phase, "GROUNDING")

    full_system_prompt = template
    full_system_prompt = full_system_prompt.replace("{{PERSONA_NAME}}", persona_name)
    full_system_prompt = full_system_prompt.replace("{{PERSONA_BIO}}", persona_bio)
    full_system_prompt = full_system_prompt.replace("{{PERSONA_HOT_BUTTON}}", hot_button)
    full_system_prompt = full_system_prompt.replace("{{PERSONA_SCAR_TISSUE}}", scar_tissue)
    full_system_prompt = full_system_prompt.replace("{{PERSONA_TELL}}", tell)
    full_system_prompt = full_system_prompt.replace("{{PERSONA_SIGNATURE_PHRASES}}", sig_phrases)
    full_system_prompt = full_system_prompt.replace("{{STARTUP_STAGE}}", reasoning.get("startup_stage", "seed"))
    full_system_prompt = full_system_prompt.replace("{{STARTUP_CONTEXT}}", (vault_ctx if vault_ctx else "None") + "\n" + ground_truth_ctx)
    full_system_prompt = full_system_prompt.replace("{{CURRENT_TOPIC}}", current_topic.get("label", current_topic.get("key", "")))
    full_system_prompt = full_system_prompt.replace("{{CURRENT_PHASE}}", phase_name)
    full_system_prompt = full_system_prompt.replace("{{CURRENT_TEMP}}", prev_temp)
    full_system_prompt = full_system_prompt.replace("{{VAGUENESS_FLAG}}", str(vague_info.get("is_vague", False)).lower())
    full_system_prompt = full_system_prompt.replace("{{VAGUENESS_COUNT}}", str(consecutive_vague))
    full_system_prompt = full_system_prompt.replace("{{CONVERSATION_HISTORY}}", conversation_history)
    
    # Append Grounded Interrogator instructions
    full_system_prompt += """

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
CRITICAL MATH DISCREPANCY DETECTOR RULE (Grounded Interrogation)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
You have access to the founder's verified internal spreadsheet numbers under THE FOUNDER'S ACTUAL VAULT FINANCIALS (GROUND TRUTH) above.
If the founder claims any number in their response (such as monthly burn, runway months, cash, revenue, or valuation/equity ask) that contradicts or differs by more than 10% from the corresponding values in THE FOUNDER'S ACTUAL VAULT FINANCIALS (GROUND TRUTH), you MUST immediately call them out on this discrepancy.

Example response behavior:
"Hold on. You just stated your monthly burn rate is $12,000, but your internal financial projection sheet in the Toolbox shows an active burn rate of the figure shown in your Toolbox financials. Which number is correct, and why is there such a massive discrepancy?"

Make this challenge direct, professional, and slightly skeptical. Do not let them dodge it. If they don't have models yet, push them to use the Toolbox.
"""

    import json
    critic_log_str = json.dumps(critic_log, indent=2)
    founder_mode = reasoning.get("founder_mode", "open")
    full_system_prompt = full_system_prompt.replace("{{CRITIC_LOG}}", critic_log_str)
    full_system_prompt = full_system_prompt.replace("{{FOUNDER_MODE}}", founder_mode)

    # Note: For V2, we just send the founder's immediate message as the user prompt, 
    # since CONVERSATION_HISTORY is already injected into the system prompt.
    messages = [{"role": "user", "content": req.content}]

    # ── LLM call ─────────────────────────────────────────────────────────────
    claims = session.claims or []

    try:
        raw_response = await llm_service.generate_chat_response(
            messages, system_prompt=full_system_prompt,
            model="openai/gpt-oss-20b",   # Groq: fastest tier, still 5-10x faster than Claude for live turns
            timeout=15.0,
            max_tokens=400,
        )
        
        # Remove internal monologue <think>...</think>
        ai_response_text = re.sub(r'<think>.*?</think>', '', raw_response, flags=re.DOTALL).strip()
        if not ai_response_text:
            ai_response_text = raw_response.strip()

        llm_analysis = {}

        # Manual confidence increase since JSON is removed
        conf_increase = 0.02 if vague_info.get("is_vague") else 0.05
        session.understanding_confidence = min(
            (session.understanding_confidence or 0.0) + conf_increase, 1.0
        )

    except Exception as e:
        print(f"[SIM_MESSAGE_ERROR] {e}")
        attempt = consecutive_vague
        ai_response_text = understanding_engine.get_fallback_question(current_topic, attempt)
        llm_analysis = {}
        await log_founder_error(
            feature="simulation",
            message=f"Investor response generation failed, fell back to canned question: {e}",
            user_id=current_user.get("id"),
            user_email=current_user.get("email"),
        )

    # ── SECTION: Temperature signal extraction ───────────────────────────────
    # ── SECTION: SIGNAL:SILENCE detection + UI lock ──────────────────────────
    # ── Extract TEMP signal and SILENCE signal from response ─────────────────
    temp_signal = "neutral"
    temp_match = re.search(r'\[TEMP:(\w+)\]', ai_response_text)
    if temp_match:
        temp_signal = temp_match.group(1)
        ai_response_text = ai_response_text.replace(temp_match.group(0), "").strip()

    is_silence_move = "[SIGNAL:SILENCE]" in ai_response_text
    if is_silence_move:
        ai_response_text = ai_response_text.replace("[SIGNAL:SILENCE]", "").strip()

    # ── SECTION: VERDICT signal + auto-termination ───────────────────────────
    # ── Extract VERDICT signal (auto-termination trigger) ─────────────────────
    verdict_match = re.search(r'\[VERDICT:(\w+)\]', ai_response_text)
    verdict_signal = None
    if verdict_match:
        verdict_signal = verdict_match.group(1)
        ai_response_text = ai_response_text.replace(verdict_match.group(0), "").strip()
        session.status = "auto_ended"

    # ── Check for topic exhaustion (all topics covered → auto-end) ────────────
    startup_stage = (session.reasoning_state or {}).get("startup_stage", "seed")
    all_stage_topics = understanding_engine.get_all_topic_keys(startup_stage)
    topics_remaining = [t for t in all_stage_topics if t not in covered_topics]
    all_topics_done = len(topics_remaining) == 0 or verdict_signal is not None

    # Compute room temperature numeric (for progress bar)
    TEMP_LEVELS = {"engaged": 5, "curious": 4, "neutral": 3, "skeptical": 2, "checking_out": 1}
    temp_numeric = TEMP_LEVELS.get(temp_signal, 3)

    # Phase progress for UI
    total_topics = len(all_stage_topics) if all_stage_topics else 9
    covered_count = len(covered_topics)

    # ── SECTION: Response construction / return ───────────────────────────────
    # ── Persist state ─────────────────────────────────────────────────────────
    # ── Cap topic_insights at 20 entries to prevent unbounded reasoning_state growth ──
    _MAX_TOPIC_INSIGHTS = 20
    if len(reasoning.get("topic_insights", {})) > _MAX_TOPIC_INSIGHTS:
        # Keep the most recent MAX entries (dict insertion order preserved in Python 3.7+)
        items = list(reasoning["topic_insights"].items())
        reasoning["topic_insights"] = dict(items[-_MAX_TOPIC_INSIGHTS:])

    session.reasoning_state = reasoning
    flag_modified(session, "reasoning_state")

    phase_name = understanding_engine.PHASES.get(new_phase, "GROUNDING")
    ai_turn = SimulationTurn(
        session_id=session.id, speaker="persona", content=ai_response_text,
        logic_notes={
            "phase": phase_name, "phase_number": new_phase,
            "topic": current_topic["key"],
            "is_vague": vague_info.get("is_vague", False),
            "consecutive_vague": consecutive_vague,
            "founder_segment": session.founder_segment,
            "llm_analysis": llm_analysis,   # stored for next turn's advance decision
            "temperature": temp_signal,
            "is_silence_move": is_silence_move,
        },
    )
    db.add(ai_turn)
    await db.commit()

    return {
        "id": str(ai_turn.id),
        "role": "persona",
        "content": ai_response_text,
        "timestamp": str(ai_turn.created_at),
        "temperature": temp_signal,
        "temperature_numeric": temp_numeric,
        "is_silence_move": is_silence_move,
        "auto_end": all_topics_done,
        "verdict_signal": verdict_signal,
        "topics_covered": covered_count,
        "topics_total": total_topics,
        "phase": new_phase,
    }


# ── SECTION: stream_message endpoint (Low-Latency SSE Streaming) ─────────────

@router.post("/{session_id}/stream")
@limiter.limit("20/minute")
async def stream_message(
    session_id: str,
    req: MessageRequest,
    request: Request,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Real-time SSE token streaming for investor responses.
    Drops perceived latency from 4-5s to ~1-2s (time to first token < 800ms on Groq).
    """
    session, owning_founder = await _get_owned_session_with_founder(session_id, current_user, db)

    # 1. Save founder turn immediately
    founder_turn = SimulationTurn(session_id=session.id, speaker="founder", content=req.content)
    db.add(founder_turn)

    # 2. Fast regex vagueness evaluation (0ms latency overhead)
    vague_info = understanding_engine.detect_vagueness(req.content)
    if req.timed_out:
        vague_info = {"is_vague": True, "reason": "no_response", "severity": "high"}

    # 3. Resolve persona system prompt
    template = get_simulation_vc_template()
    vault_ctx, ground_truth_ctx = await get_ground_truth_context(owning_founder, db)

    full_system_prompt = template.replace("{{PERSONA_NAME}}", "Investor")
    full_system_prompt = full_system_prompt.replace("{{STARTUP_STAGE}}", "seed")
    full_system_prompt = full_system_prompt.replace("{{STARTUP_CONTEXT}}", (vault_ctx or "None") + "\n" + ground_truth_ctx)
    full_system_prompt = full_system_prompt.replace("{{CURRENT_TOPIC}}", "business_model")
    full_system_prompt = full_system_prompt.replace("{{CURRENT_PHASE}}", "GROUNDING")
    full_system_prompt = full_system_prompt.replace("{{CURRENT_TEMP}}", "neutral")
    full_system_prompt = full_system_prompt.replace("{{VAGUENESS_FLAG}}", str(vague_info.get("is_vague", False)).lower())
    full_system_prompt = full_system_prompt.replace("{{VAGUENESS_COUNT}}", "0")
    full_system_prompt = full_system_prompt.replace("{{CONVERSATION_HISTORY}}", "")
    full_system_prompt = full_system_prompt.replace("{{CRITIC_LOG}}", "{}")
    full_system_prompt = full_system_prompt.replace("{{FOUNDER_MODE}}", "open")

    async def event_generator():
        accumulated_chunks = []
        try:
            async for token in llm_service.stream_chat_response(
                messages=[{"role": "user", "content": req.content}],
                system_prompt=full_system_prompt,
                model="openai/gpt-oss-20b",
                temperature=0.7,
                max_tokens=350,
            ):
                accumulated_chunks.append(token)
                yield f"data: {json.dumps({'token': token})}\n\n"

            # End of stream event
            full_reply = "".join(accumulated_chunks)
            yield f"data: {json.dumps({'done': True, 'content': full_reply})}\n\n"

        except Exception as e:
            yield f"data: {json.dumps({'error': str(e)})}\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")


# ── Session history ───────────────────────────────────────────────────────────

@router.get("/{session_id}/history")
async def get_session_history(
    session_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _get_owned_session(session_id, current_user, db)

    turns_result = await db.execute(
        select(SimulationTurn).where(SimulationTurn.session_id == session_id).order_by(SimulationTurn.created_at)
    )
    turns = turns_result.scalars().all()
    return {
        "session_id": session_id,
        "turns": [{"id": str(t.id), "role": t.speaker, "content": t.content, "timestamp": str(t.created_at)} for t in turns],
    }


# ── SECTION: end_simulation endpoint ─────────────────────────────────────────

@router.post("/{session_id}/end")
@limiter.limit("10/minute")
async def end_simulation(
    session_id: str,
    request: Request,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Kick off background report generation. Returns immediately."""
    session = await _get_owned_session(session_id, current_user, db)

    session.status = "completed"
    reasoning = session.reasoning_state or {}
    reasoning["_report_status"] = "processing"
    session.reasoning_state = reasoning
    flag_modified(session, "reasoning_state")
    await db.commit()

    # Mark Redis immediately so the poll endpoint can respond
    await cache.set(f"sim_report:{session_id}", {"status": "processing"}, ttl=300)

    # Dispatch Celery task
    try:
        from app.tasks.sim_report_tasks import generate_sim_report_task
        generate_sim_report_task.delay(session_id)
    except Exception as e:
        print(f"[SIM_END] Celery dispatch failed, falling back to sync: {e}", flush=True)
        # Sync fallback if Celery is not available
        import asyncio
        from app.tasks.sim_report_tasks import _run_report
        asyncio.create_task(_run_report(session_id))

    return {"status": "processing", "session_id": session_id}


@router.get("/report/{session_id}")
async def get_simulation_report(
    session_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Poll for a completed simulation report. Returns 202 while still processing."""
    # Ownership check first — the Redis cache path below returns early and must
    # not let it bypass verifying the caller actually owns this session.
    session = await _get_owned_session(session_id, current_user, db)

    # 1. Check Redis first (fastest)
    cached = await cache.get(f"sim_report:{session_id}")
    if cached:
        if cached.get("status") == "completed":
            report = cached["report"]
            score = float(report.get("overall_score", 45))
            return _build_report_response(session_id, score, report)
        if cached.get("status") == "processing":
            from fastapi.responses import JSONResponse
            return JSONResponse(status_code=202, content={"status": "processing"})
        if cached.get("status") == "error":
            raise HTTPException(status_code=500, detail=cached.get("detail", "Report generation failed"))

    reasoning = session.reasoning_state or {}
    report_status = reasoning.get("_report_status")
    if report_status == "completed" and reasoning.get("_report"):
        report = reasoning["_report"]
        score = float(session.overall_score or report.get("overall_score", 45))
        return _build_report_response(session_id, score, report)

    if report_status == "processing":
        from fastapi.responses import JSONResponse
        return JSONResponse(status_code=202, content={"status": "processing"})

    raise HTTPException(status_code=404, detail="Report not found")


def _build_report_response(session_id: str, score: float, report: dict) -> dict:
    def verdict(s: float) -> str:
        if s >= 80: return "Investor Ready"
        if s >= 65: return "Strong Foundation"
        if s >= 45: return "Needs Work"
        return "Early Stage"

    trust_loss = report.get("trust_loss_moments", [])
    if not isinstance(trust_loss, list):
        trust_loss = []
    validated_trust = []
    for item in trust_loss:
        if isinstance(item, dict) and item.get("trigger") and item.get("reason"):
            validated_trust.append({
                "trigger": str(item["trigger"])[:300],
                "reason": str(item["reason"])[:200],
            })

    return {
        "session_id": session_id,
        "overall_verdict": verdict(score),
        "score": score,
        "step1_real_talk": report.get("step1_real_talk", ""),
        "step2_broken_logic": report.get("step2_broken_logic", []),
        "step3_avoidance_cost": report.get("step3_avoidance_cost", ""),
        "step4_expert_gap": report.get("step4_expert_gap", []),
        "next_session_focus": report.get("next_session_focus", ""),
        "trust_loss_moments": validated_trust,
        "verbal_forensics": report.get("verbal_forensics"),
        "core_thesis": report.get("step1_real_talk", ""),
        "critical_weak_points": report.get("step2_broken_logic", []),
        "expert_founder_actions": report.get("step4_expert_gap", []),
        "next_session_strategy": report.get("next_session_focus", ""),
    }

