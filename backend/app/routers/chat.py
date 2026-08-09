"""
VentureChat — Vee, Your AI Co-Founder

Architecture:
- Model: claude-haiku-4-5 (fast, intelligent, cost-efficient)
- Memory: server-side PostgreSQL per-user conversation history (20 message window)
- RAG: pgvector semantic search over editable knowledge base (rag_service.py)
- Vault: founder DNA context pulled from DB on every request
- WhatsApp escalation: Vee signals [WHATSAPP] when human support is appropriate
- Unauthenticated users: stateless (no DB persistence), same as before
"""

import asyncio
from fastapi import APIRouter, Depends, BackgroundTasks, Request
from pydantic import BaseModel
from typing import List, Optional
from app.auth import optional_user
from app.utils.prompt_loader import load_prompt
from app.limiter import limiter

router = APIRouter()

# ══════════════════════════════════════════════════════════════════════════════
# FILE: chat.py
# PURPOSE: Vee AI Co-Founder chat endpoint — RAG-grounded, memory-persistent, WhatsApp-escalating
# KEY SECTIONS: (grep "SECTION:" to find line numbers)
#   • Request/Response models
#   • Memory helpers (load_user_history, save_exchange)
#   • Chat endpoint function
#   • Context injection (vault + RAG)
#   • WhatsApp escalation detection
# EXTERNAL DEPS: anthropic (claude-haiku-4-5), rag_service, optional_user auth, AsyncSessionLocal
# ══════════════════════════════════════════════════════════════════════════════


# ── SECTION: System prompt ────────────────────────────────────────────────────
BASE_SYSTEM_PROMPT = load_prompt("venturechat_system.txt")


# ── SECTION: Request / Response models ───────────────────────────────────────
class ChatMessage(BaseModel):
    role:    str
    content: str


class ChatRequest(BaseModel):
    messages:   List[ChatMessage]
    session_id: Optional[str]  = None   # client-generated UUID — used for DB conversation grouping
    context:    Optional[dict] = None
    mode:       Optional[str]  = "PASSIVE"


# ── SECTION: Memory helpers ───────────────────────────────────────────────────
HISTORY_WINDOW = 20   # how many past messages to send to Claude


async def _get_or_create_conversation(user_id: str, session_id: str, page_path: str, db):
    """Return existing conversation for this session_id, or create a new one."""
    from app.models.chat import ChatConversation
    from sqlalchemy import select

    result = await db.execute(
        select(ChatConversation).where(
            ChatConversation.user_id    == user_id,
            ChatConversation.session_id == session_id,
        )
    )
    conv = result.scalar_one_or_none()
    if conv:
        return conv

    conv = ChatConversation(
        user_id=user_id,
        session_id=session_id,
        page_path=page_path,
    )
    db.add(conv)
    await db.flush()   # get the ID without committing yet
    return conv


async def load_user_history(user_id: str, session_id: str) -> list[dict]:
    """
    Load the last HISTORY_WINDOW messages for this user's conversation.
    Returns list of {role, content} dicts ready to pass to Claude.
    """
    from app.database import AsyncSessionLocal
    from app.models.chat import ChatConversation, ChatMessage as ChatMessageModel
    from sqlalchemy import select, desc

    async with AsyncSessionLocal() as db:
        # Find the conversation for this session
        result = await db.execute(
            select(ChatConversation).where(
                ChatConversation.user_id    == user_id,
                ChatConversation.session_id == session_id,
            )
        )
        conv = result.scalar_one_or_none()
        if not conv:
            return []

        # Load last N messages ordered oldest-first
        result = await db.execute(
            select(ChatMessageModel)
            .where(ChatMessageModel.conversation_id == conv.id)
            .order_by(desc(ChatMessageModel.created_at))
            .limit(HISTORY_WINDOW)
        )
        msgs = result.scalars().all()
        # Reverse to chronological order
        return [{"role": m.role, "content": m.content} for m in reversed(msgs)]


async def save_exchange(
    user_id: str,
    session_id: str,
    page_path: str,
    user_content: str,
    assistant_content: str,
    escalated: bool = False,
):
    """Persist a user+assistant exchange to the database."""
    from app.database import AsyncSessionLocal
    from app.models.chat import ChatConversation, ChatMessage as ChatMessageModel

    async with AsyncSessionLocal() as db:
        conv = await _get_or_create_conversation(user_id, session_id, page_path, db)

        db.add(ChatMessageModel(
            conversation_id=conv.id,
            role="user",
            content=user_content,
            msg_metadata={"page": page_path},
        ))
        db.add(ChatMessageModel(
            conversation_id=conv.id,
            role="assistant",
            content=assistant_content,
            msg_metadata={"page": page_path, "escalated_to_whatsapp": escalated},
        ))
        await db.commit()


# ── SECTION: Context-loading helpers (run concurrently, not stacked) ──────────
async def _load_vault_context(user_id: Optional[str]) -> tuple[str, list[str]]:
    """Founder DNA + recent Agent0/Simulation/CRM summaries. One DB session, its own task."""
    founder_dna_str = ""
    user_context_enrichment: list[str] = []
    if not user_id:
        return founder_dna_str, user_context_enrichment

    try:
        from app.database import AsyncSessionLocal
        from app.routers.vault import _get_founder, build_vault_context_string
        from app.models.agent0 import Agent0Session, Agent0Report
        from app.models.sessions import SimulationSession
        from app.models.crm import CRMInvestorEntry
        from sqlalchemy import select, desc

        async with AsyncSessionLocal() as db:
            founder = await _get_founder(user_id, db)
            if not founder:
                return founder_dna_str, user_context_enrichment
            founder_dna_str = build_vault_context_string(founder)

            # 1. Fetch latest DNA Report (Agent 0)
            dna_report_result = await db.execute(
                select(Agent0Report)
                .join(Agent0Session, Agent0Report.session_id == Agent0Session.id)
                .where(Agent0Session.user_id == user_id)
                .order_by(desc(Agent0Report.created_at))
                .limit(1)
            )
            dna_report = dna_report_result.scalars().first()
            if dna_report:
                dna_summary = (
                    f"  - Archetype: {dna_report.archetype}\n"
                    f"  - Strengths: {', '.join(dna_report.strengths[:3])}\n"
                    f"  - Weaknesses/Blind Spots: {', '.join(dna_report.weaknesses[:3])}"
                )
                user_context_enrichment.append(f"Founder DNA Report (Agent 0):\n{dna_summary}")

            # 2. Fetch recent simulations (last 2 completed sessions)
            sims_result = await db.execute(
                select(SimulationSession)
                .where(SimulationSession.founder_id == founder.id, SimulationSession.status == "completed")
                .order_by(desc(SimulationSession.created_at))
                .limit(2)
            )
            recent_sims = sims_result.scalars().all()
            if recent_sims:
                sim_summaries = [
                    f"  - Session with {sim.persona_id.replace('_', ' ').title()} - Score: {sim.overall_score}/100"
                    for sim in recent_sims
                ]
                user_context_enrichment.append("Recent Pitch Simulation Runs (Agent 2):\n" + "\n".join(sim_summaries))

            # 3. Fetch active CRM investor conversations
            crm_result = await db.execute(
                select(CRMInvestorEntry)
                .where(CRMInvestorEntry.founder_id == founder.id)
                .order_by(desc(CRMInvestorEntry.created_at))
                .limit(10)
            )
            crm_entries = crm_result.scalars().all()
            if crm_entries:
                crm_summary = [
                    f"  - {entry.investor_name or 'Unnamed Investor'} ({entry.stage_id or 'lead'} stage)"
                    for entry in crm_entries
                ]
                user_context_enrichment.append("Active Investor Pipeline (CRM):\n" + "\n".join(crm_summary))
    except Exception as e:
        print(f"[CHAT] Failed to load founder context: {e}")

    return founder_dna_str, user_context_enrichment


async def _load_message_history(
    user_id: Optional[str],
    session_id: str,
    latest_user_msg: str,
    request_messages: list,
) -> list[dict]:
    """Server-side history for authenticated sessions, else the client-sent window."""
    if user_id and session_id != "anon":
        db_history = await load_user_history(user_id, session_id)
        if db_history:
            if not db_history or db_history[-1]["content"] != latest_user_msg:
                return db_history + [{"role": "user", "content": latest_user_msg}]
            return db_history
    return [{"role": m.role, "content": m.content} for m in request_messages[-12:]]


# ── SECTION: Chat endpoint ────────────────────────────────────────────────────
# Intentionally open to anonymous visitors (see module docstring) as a pre-signup
# sales/support hook — but that must not mean unlimited free LLM calls per IP.
@router.post("/ventureprep")
@limiter.limit("20/minute")
async def chat_with_venturebot(
    body: ChatRequest,
    background_tasks: BackgroundTasks,
    request: Request,
    current_user: dict = Depends(optional_user),
):
    """Vee — AI Co-Founder. Context-aware, memory-persistent, RAG-grounded, WhatsApp-escalating."""
    try:
        from app.services.llm_service import llm_service
        from app.services.rag_service import get_rag_context_for_query

        ctx      = body.context or {}
        page     = ctx.get("current_page", "/")
        user_id  = current_user.get("id") if current_user else None
        session_id = body.session_id or "anon"

        # The latest user message (used for RAG query)
        latest_user_msg = next(
            (m.content for m in reversed(body.messages) if m.role == "user"), ""
        )

        # ── Vault context, RAG search, and history load are independent of each
        # other — run them concurrently instead of stacking three sequential
        # round-trips (each doing its own DB session / external API call).
        (founder_dna_str, user_context_enrichment), rag, history = await asyncio.gather(
            _load_vault_context(user_id),
            get_rag_context_for_query(latest_user_msg, page),
            _load_message_history(user_id, session_id, latest_user_msg, body.messages),
        )

        # ── SECTION: Session/user context ────────────────────────────────────
        user_context_parts = []
        if ctx.get("session_count"):
            s = ctx["session_count"]
            user_context_parts.append(
                f"Session number: {s} ({'first session' if s <= 1 else f'returning user — {s} sessions'})"
            )
        if ctx.get("completed_modules"):
            mods = ctx["completed_modules"]
            user_context_parts.append(f"Completed modules: {', '.join(mods) if mods else 'none yet'}")
        if ctx.get("current_page"):
            user_context_parts.append(f"Currently on: {ctx.get('page_label', ctx['current_page'])}")
        if ctx.get("user_goal"):
            user_context_parts.append(f"Inferred goal: {ctx['user_goal']}")
        if ctx.get("is_first_session"):
            user_context_parts.append("Status: First session — may need orientation")
        if founder_dna_str:
            user_context_parts.append(f"\nSTARTUP DNA CONTEXT:\n{founder_dna_str}")
        if user_context_enrichment:
            user_context_parts.append("\n" + "\n\n".join(user_context_enrichment))

        user_context_str = "\n".join(user_context_parts) or "No session context available."

        # ── Final system prompt ───────────────────────────────────────────────
        final_system = BASE_SYSTEM_PROMPT.format(
            rag_context=rag.strip(),
            user_context=user_context_str,
        )

        # ── Call Claude Haiku ────────────────────────────────────────────────
        reply = await llm_service.generate_chat_response(
            messages=history,
            system_prompt=final_system,
            model="claude-haiku-4-5",
            max_tokens=600,
        )

        # ── SECTION: WhatsApp escalation ──────────────────────────────────────
        escalate  = "[WHATSAPP]" in reply
        clean_reply = reply.replace("[WHATSAPP]", "").strip()

        # ── SECTION: Persist exchange to DB ───────────────────────────────────
        # Fire-and-forget: the user already has their reply, no reason to make them
        # wait on two more DB writes before the response goes out.
        if user_id and session_id != "anon" and latest_user_msg:
            background_tasks.add_task(
                save_exchange,
                user_id=user_id,
                session_id=session_id,
                page_path=page,
                user_content=latest_user_msg,
                assistant_content=clean_reply,
                escalated=escalate,
            )

        return {"reply": clean_reply, "ok": True, "escalate_whatsapp": escalate}

    except Exception as e:
        print(f"[CHAT] Endpoint error: {e}")
        # ── Intelligent keyword fallback ──────────────────────────────────────
        ctx      = body.context or {}
        page     = ctx.get("current_page", "")
        last_msg = body.messages[-1].content.lower() if body.messages else ""

        if "agent" in last_msg or "agent0" in page:
            reply = "Agent 0 is your 7-minute Founder DNA assessment (3 credits). It produces a full character document — your archetype, fractures, famous mirror, and investor lens. Start it from the Agents menu."
        elif "deck" in last_msg or "deck" in page:
            reply = "Deck Master has two modes: Deck Doctor (upload your deck for AI review — 4 credits) and Deck Architect (build from scratch — 8 credits). For pre-revenue founders, start with Story First template."
        elif "investor" in last_msg or "investor" in page:
            reply = "The Investor Database has 400+ matched investors. Use the Hidden Gem filter to find funds with fewer active applicants. Your DNA report from Agent 0 personalises the matches."
        elif "credit" in last_msg or "price" in last_msg:
            reply = "The Toolbox calculators and DIY King are completely free. Credits are used for Agent 0 (3), Deck Doctor (4), Deck Architect (8), Simulation (6), Voice Analysis (3), and Video Analysis (5). Top up via Paystack."
        elif "vault" in last_msg or "project" in page:
            reply = "The Founder Vault is your knowledge base. Fill in your identity, traction, team, and fundraise sections — every AI agent reads this and becomes more specific to you."
        else:
            reply = "I'm having trouble connecting right now. For immediate help, reach our team directly on WhatsApp — they respond within the hour. [WHATSAPP]"

        return {
            "reply":             reply.replace("[WHATSAPP]", "").strip(),
            "ok":                True,
            "escalate_whatsapp": "[WHATSAPP]" in reply,
        }


# ── SECTION: History endpoint (for admin / debugging) ─────────────────────────
@router.get("/history/{session_id}")
async def get_chat_history(
    session_id: str,
    current_user: dict = Depends(optional_user),
):
    """Return the full conversation history for a session (authenticated users only)."""
    if not current_user:
        return {"messages": [], "error": "Authentication required"}

    user_id = current_user.get("id")
    history = await load_user_history(user_id, session_id)
    return {"messages": history, "count": len(history)}


# ── SECTION: Knowledge base management endpoints (admin only) ─────────────────
@router.post("/knowledge/seed")
async def seed_knowledge(
    force_reembed: bool = False,
    current_user: dict = Depends(optional_user),
):
    """Seed the knowledge base from static definitions. Admin only."""
    if not current_user or current_user.get("role") != "admin":
        return {"error": "Admin access required"}

    from app.services.rag_service import seed_knowledge_base
    result = await seed_knowledge_base(force_reembed=force_reembed)
    return {"ok": True, **result}


@router.post("/knowledge/add")
async def add_knowledge(
    namespace: str,
    title: str,
    content: str,
    tags: Optional[List[str]] = None,
    current_user: dict = Depends(optional_user),
):
    """Add a new knowledge chunk. Admin only."""
    if not current_user or current_user.get("role") != "admin":
        return {"error": "Admin access required"}

    from app.services.rag_service import add_knowledge_chunk
    chunk_id = await add_knowledge_chunk(namespace, title, content, tags)
    return {"ok": True, "id": chunk_id}


@router.get("/knowledge/list")
async def list_knowledge(
    namespace: Optional[str] = None,
    current_user: dict = Depends(optional_user),
):
    """List all knowledge chunks. Admin only."""
    if not current_user or current_user.get("role") != "admin":
        return {"error": "Admin access required"}

    from app.database import AsyncSessionLocal
    from app.models.chat import KnowledgeChunk
    from sqlalchemy import select

    async with AsyncSessionLocal() as db:
        stmt = select(KnowledgeChunk).where(KnowledgeChunk.is_active == True)
        if namespace:
            stmt = stmt.where(KnowledgeChunk.namespace == namespace)
        result = await db.execute(stmt)
        chunks = result.scalars().all()

    return {
        "chunks": [
            {
                "id": str(c.id),
                "namespace": c.namespace,
                "title": c.title,
                "content": c.content[:200] + "..." if len(c.content) > 200 else c.content,
                "tags": c.tags,
                "source": c.source,
                "created_at": c.created_at.isoformat() if c.created_at else None,
            }
            for c in chunks
        ],
        "count": len(chunks),
    }
