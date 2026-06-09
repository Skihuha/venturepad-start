"""
Simulation Report Generator — Celery task.

Runs the two-pass LLM report (Haiku forensics + Sonnet analysis) in the
background so the frontend is never blocked waiting 40 seconds.

Result is stored in two places:
  1. Redis: sim_report:{session_id}  (TTL 24h) — for fast polling
  2. DB:    session.reasoning_state["_report"] — durable fallback
"""
import asyncio
import json
import re
import uuid
from celery import shared_task
from sqlalchemy.future import select
from sqlalchemy.orm.attributes import flag_modified

from app.database import AsyncSessionLocal
from app.models.sessions import SimulationSession
from app.services.llm_service import llm_service
from app.services.cache_service import cache


REPORT_CACHE_TTL = 86_400  # 24 hours


def _extract_json(text: str) -> dict:
    """Best-effort JSON extraction from an LLM response."""
    try:
        return json.loads(text)
    except Exception:
        pass
    start = text.find("{")
    end = text.rfind("}") + 1
    if start != -1 and end > start:
        try:
            return json.loads(text[start:end])
        except Exception:
            pass
    return {}


async def _run_report(session_id: str):
    cache_key = f"sim_report:{session_id}"

    async with AsyncSessionLocal() as db:
        result = await db.execute(
            select(SimulationSession).where(SimulationSession.id == session_id)
        )
        session = result.scalars().first()
        if not session:
            await cache.set(cache_key, {"status": "error", "detail": "Session not found"}, ttl=3600)
            return

        from app.models.sessions import SimulationTurn
        turns_result = await db.execute(
            select(SimulationTurn)
            .where(SimulationTurn.session_id == session.id)
            .order_by(SimulationTurn.created_at)
        )
        turns = turns_result.scalars().all()

    transcript = "\n".join([f"{t.speaker.upper()}: {t.content}" for t in turns])
    founder_turns = [t.content for t in turns if t.speaker == "founder"]
    founder_exchange_count = len(founder_turns)

    reasoning = session.reasoning_state or {}
    avoided_log = reasoning.get("avoided_log", [])
    topic_insights = reasoning.get("topic_insights", {})

    context_lines = []
    if topic_insights:
        for topic, insight in topic_insights.items():
            context_lines.append(f"  - {topic}: {insight}")
    if avoided_log:
        avoided = [a["topic"] for a in avoided_log]
        context_lines.append(f"  - Topics founder avoided/was vague on: {', '.join(avoided)}")
    context_summary = "\n".join(context_lines) if context_lines else "  - Limited context — short session"

    report_system = f"""You are a brutally honest post-pitch analyst. Your job is to tell the founder exactly what happened in this conversation — no sugar-coating.

Read the full transcript below, then write a 4-part analysis PLUS a trust audit.

PART 1 — REAL TALK (field: step1_real_talk):
What was the founder ACTUALLY communicating, underneath the surface-level answers?
Name the real story. If they're describing a business they don't fully understand yet, say so.
2-3 sentences. Be direct.

PART 2 — BROKEN LOGIC (field: step2_broken_logic):
List the specific moments where their reasoning failed.
For each one: state the claim they made, the assumption behind it, and what happens when that assumption is wrong.
Return as a list of 2-4 items.

PART 3 — AVOIDANCE COST (field: step3_avoidance_cost):
What questions did they dodge or answer vaguely? What is that evasion costing them RIGHT NOW?
Make the cost tangible and specific to their business. 2-3 sentences.

PART 4 — EXPERT GAP (field: step4_expert_gap):
What would a founder who has actually done this before do differently?
Give 2-3 specific, operational actions — not generic advice.
Return as a list.

TRUST AUDIT (field: trust_loss_moments):
Identify up to 3 specific moments in the conversation where the founder LOST the investor's trust.
For each moment provide:
  - trigger: the exact quote or close paraphrase from the FOUNDER that caused the trust loss (in their words)
  - reason: one sentence explaining why that specific statement undermined credibility
Only include moments where trust was genuinely damaged — do not invent them if the session was clean.
If no trust was lost, return an empty array.

SCORING (field: overall_score):
Score 0-100 based on clarity, logic, specificity, and ability to handle questions.
- 80+: Ready to pitch investors
- 60-79: Strong foundation, needs sharpening
- 40-59: Core idea exists but pitch needs significant work
- Below 40: Too early or too vague for investor conversations

## What we tracked during this session:
{context_summary}
- Session exchanges: {founder_exchange_count}

## CRITICAL INSTRUCTION:
You MUST populate all 5 main fields with specific content from THIS conversation.
Do NOT return empty strings or empty arrays for the 5 main fields.
If the session was short, say what you CAN observe from the exchanges that did happen.

Return ONLY this JSON — no other text:
{{
  "overall_score": 55,
  "step1_real_talk": "2-3 sentence paragraph about what was really being communicated",
  "step2_broken_logic": ["Claim X rests on assumption Y — when Y fails, Z happens", "Second specific flaw"],
  "step3_avoidance_cost": "Specific cost of what they dodged",
  "step4_expert_gap": ["Specific action 1", "Specific action 2"],
  "next_session_focus": "The single most important thing to work on",
  "trust_loss_moments": [
    {{"trigger": "exact quote from founder", "reason": "why this lost trust"}}
  ]
}}"""

    # ── Haiku pre-pass (timeout 8s — forensics only) ─────────────────────────
    quote_context = ""
    try:
        haiku_system = """You are a transcript forensics tool. Extract specific evidence from this pitch transcript.

Return ONLY a JSON object with these fields:
{
  "founder_quotes": ["exact quote 1", "exact quote 2", ...],
  "trust_loss_candidates": [
    {"quote": "exact founder quote", "why_risky": "one sentence on why this is a red flag"}
  ],
  "best_moment": "the single best thing the founder said — exact quote",
  "worst_moment": "the single worst thing the founder said — exact quote",
  "filler_count": 0,
  "hedge_count": 0,
  "numbers_cited": ["list of any numbers mentioned by the founder"]
}

Extract EXACT quotes only — do not paraphrase. Include every founder statement that reveals clarity or weakness."""

        haiku_raw = await llm_service.generate_chat_response(
            [{"role": "user", "content": f"Extract evidence from this transcript:\n\n{transcript}"}],
            system_prompt=haiku_system,
            model="claude-haiku-4-5",
            timeout=8.0,
        )
        haiku_data = _extract_json(haiku_raw)
        if haiku_data:
            quote_context = f"""
## QUOTE EVIDENCE (extracted by forensics tool — use these exact quotes in your analysis):
Best moment: "{haiku_data.get('best_moment', '')}"
Worst moment: "{haiku_data.get('worst_moment', '')}"
Key founder quotes: {json.dumps(haiku_data.get('founder_quotes', [])[:6])}
Trust loss candidates: {json.dumps(haiku_data.get('trust_loss_candidates', [])[:4])}
Numbers cited: {json.dumps(haiku_data.get('numbers_cited', []))}
Filler density: {haiku_data.get('filler_count', 0)} fillers, {haiku_data.get('hedge_count', 0)} hedges
"""
    except Exception as e:
        print(f"[SIM_REPORT] Haiku pre-pass failed (non-fatal): {e}", flush=True)

    # ── Main Sonnet report call ───────────────────────────────────────────────
    report_data = {}
    try:
        raw_response = await llm_service.generate_chat_response(
            [{"role": "user", "content": f"Analyze this pitch simulation transcript:\n\n{transcript}\n\n{quote_context}"}],
            system_prompt=report_system,
            model="claude-sonnet-4-5",
            timeout=45.0,
        )
        report_data = _extract_json(raw_response)
    except Exception as e:
        print(f"[SIM_REPORT] Sonnet call failed: {e}", flush=True)

    # ── Build context-aware fallbacks ────────────────────────────────────────
    business_context = "; ".join(list(topic_insights.values())[:3]) if topic_insights else "the business described in this session"
    avoided_str = ", ".join([a["topic"] for a in avoided_log]) if avoided_log else "some key questions"

    def _s(val, fallback):
        return val.strip() if isinstance(val, str) and val.strip() else fallback

    def _l(val, fallback):
        if isinstance(val, list) and val:
            return [str(i) for i in val if i]
        if isinstance(val, str) and val.strip():
            return [val.strip()]
        return fallback

    step1 = _s(report_data.get("step1_real_talk"),
        f"The founder described {business_context}. After {founder_exchange_count} exchanges, "
        "the core business model still lacked specifics — the answers were directionally right but not investor-ready.")
    step2 = _l(report_data.get("step2_broken_logic"),
        ["The business description assumed demand exists without showing evidence — needs real customer data.",
         "The revenue model was stated but not proven — investors need to see the actual transaction, not the concept."])
    step3 = _s(report_data.get("step3_avoidance_cost"),
        f"The founder was vague or evasive on: {avoided_str}. "
        "Every week these questions go unanswered is another week without investor validation.")
    step4 = _l(report_data.get("step4_expert_gap"),
        ["Prepare one specific customer story: name, problem, how you solved it, what they paid.",
         "Know your one best metric cold — the number that proves this is working.",
         "Answer 'who is your real competition and why do you win' in 30 seconds."])
    trust_loss = report_data.get("trust_loss_moments", [])
    if not isinstance(trust_loss, list):
        trust_loss = []
    overall_score = report_data.get("overall_score", 50)
    next_focus = report_data.get("next_session_focus", "Sharpen your core metrics and be specific.")

    final_report = {
        "overall_score": overall_score,
        "step1_real_talk": step1,
        "step2_broken_logic": step2,
        "step3_avoidance_cost": step3,
        "step4_expert_gap": step4,
        "next_session_focus": next_focus,
        "trust_loss_moments": trust_loss,
        "verbal_forensics": None,
    }

    # ── Persist to DB and Redis ───────────────────────────────────────────────
    async with AsyncSessionLocal() as db:
        result = await db.execute(
            select(SimulationSession).where(SimulationSession.id == session_id)
        )
        session = result.scalars().first()
        if session:
            session.overall_score = float(overall_score)
            reasoning = session.reasoning_state or {}
            reasoning["_report"] = final_report
            reasoning["_report_status"] = "completed"
            session.reasoning_state = reasoning
            flag_modified(session, "reasoning_state")
            await db.commit()

    await cache.set(cache_key, {"status": "completed", "report": final_report}, ttl=REPORT_CACHE_TTL)
    print(f"[SIM_REPORT] Report completed for {session_id}", flush=True)


@shared_task(name="generate_sim_report_task")
def generate_sim_report_task(session_id: str):
    try:
        asyncio.run(_run_report(session_id))
        return f"Sim report generated for {session_id}"
    except Exception as e:
        asyncio.run(cache.set(
            f"sim_report:{session_id}",
            {"status": "error", "detail": str(e)},
            ttl=3600,
        ))
        print(f"[SIM_REPORT] Task failed for {session_id}: {e}", flush=True)
        return f"Sim report failed for {session_id}: {e}"
