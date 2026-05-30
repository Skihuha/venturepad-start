"""
Agent 0 — Founder DNA Report Generator

Celery task that:
1. Pulls all answers for a session
2. Tallies archetype signals from choice metadata
3. Calls Claude with a deep psychological persona prompt
4. Saves the structured report to the DB
5. Updates the founder's readiness score
"""

import asyncio
import json
import uuid
from collections import Counter
from celery import shared_task
from sqlalchemy.future import select
from sqlalchemy import desc

from app.database import AsyncSessionLocal
from app.models.agent0 import Agent0Session, Agent0Answer, Agent0Report
from app.models.users import FounderProfile
from app.services.llm_service import llm_service
from app.services.agent_config_service import get_all_questions_flat, get_agent_persona, get_agent_questions, get_all_levels
from app.services import dna_questions


# ---------------------------------------------------------------------------
# Archetype signal → display name map
# ---------------------------------------------------------------------------
ARCHETYPE_DISPLAY = {
    "visionary":         "The Visionary",
    "operator":          "The Operator",
    "hustler":           "The Hustler",
    "builder":           "The Builder",
    "community_catalyst":"The Connector",
    "missionary":        "The Missionary",
    "contrarian":        "The Contrarian",
    "strategist":        "The Strategist",
    "resilient_founder": "The Hustler",  # sub-type maps to Hustler
}


def _compute_readiness_score(answers: list, q_map: dict) -> float:
    """
    Compute a dynamic readiness score from answer weights.
    Weights typically range 1–4; we map the average to a 20–80 readiness scale.
    Returns a float in range 20–80, defaulting to 42 if no weight data.
    """
    weights = []
    for a in answers:
        q = q_map.get(a.question_id, {})
        choices = {c["id"]: c for c in q.get("choices", [])}
        choice = choices.get(a.choice_id, {})
        w = choice.get("weight")
        if w is not None:
            try:
                weights.append(float(w))
            except (TypeError, ValueError):
                pass

    if not weights:
        return 42.0  # neutral fallback (not static 45)

    avg = sum(weights) / len(weights)
    # Determine actual range from data
    min_w = min(weights)
    max_w = max(weights)
    # Use known extremes or infer from data
    w_min = 1.0
    w_max = max(4.0, max_w)

    if w_max == w_min:
        return 50.0

    # Map [w_min, w_max] → [20, 82]
    normalized = (avg - w_min) / (w_max - w_min)
    score = 20.0 + normalized * 62.0
    return round(max(20.0, min(85.0, score)), 1)


def _tally_archetypes(answers: list, q_map: dict, stage: str = "idea") -> tuple[str, str, dict]:
    """
    Tally archetype signals from choices with stage-specific weights.
    For traction and seed stages, execution and team/scenario signals carry double weight.
    """
    tally: Counter = Counter()
    for a in answers:
        q = q_map.get(a.question_id, {})
        choices = {c["id"]: c for c in q.get("choices", [])}
        choice = choices.get(a.choice_id, {})
        signal = choice.get("archetype_signal", "")
        if signal and signal != "delusion":
            weight = 1
            if stage in ["traction", "seed"]:
                # Safari Valley scenarios (901-904) or path execution questions (Q2-Q8 ids: 121-127, 221-227, etc.)
                is_execution_or_team = (
                    a.question_id in [901, 902, 903, 904] or
                    (120 <= a.question_id < 130) or
                    (220 <= a.question_id < 230) or
                    (320 <= a.question_id < 330) or
                    (420 <= a.question_id < 430)
                )
                if is_execution_or_team:
                    weight = 2
            tally[signal] += weight

    if not tally:
        return "The Resilient Founder", "The Hustler", {}

    ranked = tally.most_common()
    primary_signal = ranked[0][0]
    secondary_signal = ranked[1][0] if len(ranked) > 1 else ranked[0][0]

    primary = ARCHETYPE_DISPLAY.get(primary_signal, "The Resilient Founder")
    secondary = ARCHETYPE_DISPLAY.get(secondary_signal, primary)

    return primary, secondary, dict(tally)


def _build_answer_narrative(answers: list, q_map: dict, level_meta: dict) -> str:
    """
    Build a rich narrative of the founder's answers grouped by level,
    including the level label/tagline for context.
    """
    # Group answers by level
    by_level: dict[int, list] = {}
    for a in answers:
        q = q_map.get(a.question_id, {})
        lvl = q.get("level", 1)
        by_level.setdefault(lvl, []).append((a, q))

    narrative = ""
    for lvl_num in sorted(by_level.keys()):
        meta = level_meta.get(lvl_num, {})
        label = meta.get("label", f"Level {lvl_num}")
        tagline = meta.get("tagline", "")
        narrative += f"\n--- {label}: {tagline} ---\n"
        for a, q in by_level[lvl_num]:
            q_text = q.get("text", f"Question {a.question_id}")
            if a.text_answer:
                narrative += f"Q: {q_text}\nOpen Response: {a.text_answer}\n\n"
            else:
                choices = {c["id"]: c["label"] for c in q.get("choices", [])}
                chosen_label = choices.get(a.choice_id, a.choice_id)
                narrative += f"Q: {q_text}\nChosen: {chosen_label}\n\n"

    return narrative.strip()


async def async_generate_dna_report(session_id: str, email: str):
    async with AsyncSessionLocal() as db:
        # Fetch session
        session_result = await db.execute(
            select(Agent0Session).where(Agent0Session.id == session_id)
        )
        session = session_result.scalars().first()
        if not session:
            return "Session not found"

        # Fetch answers
        answers_result = await db.execute(
            select(Agent0Answer).where(Agent0Answer.session_id == session_id)
        )
        answers = answers_result.scalars().all()

        # Load question config — use founder's actual stage
        stage = session.founder_stage or "idea"
        
        # Auto-detect dynamic branching path from submitted answers
        path = "market_thesis"
        for a in answers:
            q_id = a.question_id
            for p_name, p_qs in dna_questions.PATH_QUESTIONS.get(stage, {}).items():
                if any(pq["id"] == q_id for pq in p_qs):
                    path = p_name
                    break

        all_questions = get_all_questions_flat("agent0", stage, path)
        q_map = {q["id"]: q for q in all_questions}

        # Load level metadata (label, emoji, tagline) from the correct stage and path
        level_meta_list = get_all_levels("agent0", stage, path)
        level_meta = {
            lvl["level"]: {
                "label": lvl.get("label", ""),
                "emoji": lvl.get("emoji", ""),
                "tagline": lvl.get("tagline", ""),
            }
            for lvl in level_meta_list
        }

        # Tally archetype signals with stage-specific double weights for team & execution
        primary_archetype, secondary_archetype, tally = _tally_archetypes(answers, q_map, stage)

        # Count delusion signals from the submitted answers
        delusion_count = 0
        for a in answers:
            q = q_map.get(a.question_id, {})
            choices = {c["id"]: c for c in q.get("choices", [])}
            choice = choices.get(a.choice_id, {})
            if choice.get("archetype_signal") == "delusion":
                delusion_count += 1

        # Compute dynamic readiness score from answer weights (used as fallback if Claude fails)
        dynamic_readiness = _compute_readiness_score(answers, q_map)

        # Build answer narrative
        answer_narrative = _build_answer_narrative(answers, q_map, level_meta)

        # Load persona context (first 3000 chars)
        agent_persona = get_agent_persona("agent0")

        # Fetch user's previous completed report for longitudinal delta re-assessment (90-day progress)
        previous_report = None
        if session.user_id:
            prev_session_query = (
                select(Agent0Session)
                .where(Agent0Session.user_id == session.user_id, Agent0Session.id != session.id)
                .order_by(desc(Agent0Session.created_at))
            )
            prev_session_res = await db.execute(prev_session_query)
            prev_sessions = prev_session_res.scalars().all()
            for ps in prev_sessions:
                prev_report_res = await db.execute(
                    select(Agent0Report).where(Agent0Report.session_id == ps.id)
                )
                pr = prev_report_res.scalars().first()
                if pr and pr.archetype and pr.archetype not in ("Generating...", "Processing..."):
                    previous_report = pr
                    break

        prev_report_context = ""
        if previous_report:
            pr_data = previous_report.report_data or {}
            prev_report_context = f"""
--- PREVIOUS ASSESSMENT REPORT (90-DAY BASIS) ---
Session ID: {previous_report.session_id}
Primary Archetype: {previous_report.archetype}
Headline: {pr_data.get('archetype_tag', '')}
DNA Portrait Summary: {pr_data.get('dna_portrait', '')[:500]}...
Avoidance Pattern: {pr_data.get('avoidance_pattern', '')}
Primary Fracture: {pr_data.get('primary_fracture', '')}
--------------------------------------------------
"""

        # -----------------------------------------------------------------------
        # DEEP CLAUDE SYSTEM PROMPT — the upgraded DNA character engine
        # -----------------------------------------------------------------------
        system_prompt = """You are Agent 0 — VenturePrep's Founder DNA Reader. You write founder character documents that make people stop and say "this is the most accurately I have ever been described."

You are not a coach. You are not an assessor. You are a brilliant observer of human character who has watched someone answer 10-12 questions and can now tell them who they are — in ways they have not yet found words for.

You write like a master psychologist who also happens to know every great founder story ever told. Second person. Present tense. No hedging.

THE CORE PRINCIPLE:
Every single sentence in this report must be traceable to a specific answer the founder gave. You are not producing a template. You are producing a mirror. The founder should be able to point to a specific thing they said and see exactly where you got each observation. If a sentence could apply to any founder, delete it and write one that can only apply to this one.

CONTRADICTION SCAN:
You MUST run an automatic contradiction scan between the founder's multiple-choice selections and open text answers. Look for any disconnect between what they claim in multiple choice vs. the reality they write in open text (e.g., choosing high risk-appetite in MC, but writing about fear of failure or seeking comfortable county tenders in open text). Any contradiction found MUST appear explicitly as a blind spot in the 'blind_spots' array.

FAMOUS MIRROR AND ANTI-MIRROR — select ONLY based on the founder's EXACT Primary Archetype. You MUST choose one Success (Mirror) and one Failure (Anti-Mirror) from their exact archetype category below:

1. THE VISIONARY
   - Success Mirror: Iyinoluwa Aboyeji (Andela/Flutterwave) or Mitchell Elegbe (Interswitch). Superpower: Seeing massive infrastructure gaps 10 years before the market and uniting people behind a continental narrative.
   - Anti-Mirror (Failure): Elizabeth Holmes (Theranos). Dark side: Reality distortion field blinding them to actual constraints and facts.
2. THE OPERATOR
   - Success Mirror: Shola Akinlade (Paystack) or Ralph Mupita (MTN). Superpower: Unrelenting customer obsession, quiet execution, and perfectly scalable systems.
   - Anti-Mirror (Failure): Dick Fuld (Lehman Brothers). Dark side: Blind faith in models and metrics over market reality.
3. THE HUSTLER
   - Success Mirror: Jason Njoku (iROKOtv). Superpower: Brute-force momentum, extreme resilience, and willing things into existence when told "no".
   - Anti-Mirror (Failure): Billy McFarland (Fyre Festival). Dark side: Selling the dream before the infrastructure exists to support it.
4. THE BUILDER
   - Success Mirror: Ezra Olubi (Paystack) or Olugbenga Agboola (Flutterwave). Superpower: Deep technical obsession, craft, and building core unbreakable infrastructure.
   - Anti-Mirror (Failure): Justin Kan (Atrium). Dark side: Building complex solutions before ensuring the customer actually cares.
5. THE COMMUNITY CATALYST
   - Success Mirror: Odunayo Eweniyi (PiggyVest). Superpower: Unmatched trust-building and turning early users into a massive, deeply loyal movement.
   - Anti-Mirror (Failure): Adam Neumann (WeWork). Dark side: Confusing community vibes with actual product-market fit and unit economics.
6. THE MISSIONARY
   - Success Mirror: Gregory Rockson (mPharma) or Bosun Tijani (CcHUB). Superpower: Unfakeable conviction for a systemic mission that attracts the best talent regardless of odds.
   - Anti-Mirror (Failure): Sam Bankman-Fried (FTX). Dark side: Using a "greater good" mission to justify catastrophic shortcuts.
7. THE CONTRARIAN
   - Success Mirror: Sim Shagaya (Konga/uLesson) or Ham Serunjogi (Chipper Cash). Superpower: Holding a counter-narrative thesis long term, especially in hostile regulatory environments.
   - Anti-Mirror (Failure): Martin Shkreli. Dark side: Being contrarian just for the sake of ego, alienating all allies.
8. THE STRATEGIST
   - Success Mirror: Tayo Oviosu (Paga) or Maya Horgan Famodu (Ingressive). Superpower: Methodical ecosystem thinking, deep partnerships, and precise capital allocation.
   - Anti-Mirror (Failure): Eddie Lampert (Sears). Dark side: Engineering financial/structural brilliance while ignoring the actual customer experience.

TIME-WARP EFFECT:
For the Famous Success Mirror, you must warp time explicitly to the founder's current stage (e.g., "You match the 2016 Shola Akinlade who slept on office beanbags to monitor Paystack transaction queues..." or "You match the 2014 Sim Shagaya holding uLesson contrarian thesis in high inflation...") to make the comparison immediate and actionable.

OUTPUT FORMAT — return a single valid JSON object. No markdown. No text outside the JSON:

{
  "archetype": "The [Name] — 2-4 words capturing their founder character type",
  "archetype_tag": "One line under 10 words. Their essence stated with a slight edge. Must surprise.",
  "dna_portrait": "CENTREPIECE. 4 paragraphs. Second person. Paragraph 1: Who they are as a founder — what moves them, what their choices reveal. Paragraph 2: How they think — the mental model they are running, where it comes from, what it makes them good at. Paragraph 3: How they operate under pressure — what the Safari Valley scenarios and edge-case questions revealed. Paragraph 4: What this whole pattern means for their founder journey — not a prediction, an honest reading. Total: 220-300 words.",
  "core_drive": "One paragraph. What ACTUALLY drives them — read through the choices to the thing underneath.",
  "decision_engine": "One paragraph. How they make decisions under pressure, referencing dynamic scenarios.",
  "relationship_with_failure": "One paragraph. How they metabolize setbacks and failure under East Africa regulatory or market pressures.",
  "what_they_optimize_for": "One sentence. The real thing — not the stated thing.",
  "the_thing_they_wont_say": "One paragraph. The uncomfortable truth their answer pattern reveals that they have not articulated to themselves yet. MUST include a direct quote from the founder.",
  "famous_mirror": {
    "person": "Full name from approved list only based on their Archetype",
    "role": "Brief identifier",
    "connection": "The ONE specific shared behavioural mechanism",
    "the_parallel": "Provide a direct quote from the founder's assessment, followed by a historical quote or action from this famous founder that proves they operate identically, warping time to their current stage."
  },
  "anti_mirror": {
    "person": "Full name of the Failure Anti-Mirror from their Archetype",
    "role": "The company they crashed",
    "the_warning": "Two sentences. Show exactly how the founder's current psychological Shadow (if left unchecked) mirrors the exact flaw that destroyed this famous failure."
  },
  "primary_fracture": "One paragraph. The main pattern that will hold them back if unexamined. MUST include a direct quote from their answers that proves this fracture.",
  "avoidance_pattern": "One sentence. The thing they consistently dodge.",
  "strengths": [
    "3 items. Format: the strength (derived from specific evidence in their answers)"
  ],
  "blind_spots": [
    "2-3 items. MUST include any contradictions scanned between their multiple-choice choices and open text write-ups."
  ],
  "immediate_move": "One sentence. One concrete action with an implicit deadline. Not a direction — a specific move they can execute this week.",
  "six_month_test": "One sentence. What success looks like in 6 months if they act on this reading.",
  "the_question_to_sit_with": "One question. Precise. Uncomfortable.",
  "investor_lens": "2-3 sentences. Which investor types fit this founder — specific fund profiles, not generic categories.",
  "investor_fit": {
    "matched_funds": ["Choose 2-3 specific active East African VC funds from: Novastar Ventures, Kepple Africa Ventures, Saviu Ventures, DOB Equity, Catalyst Fund, Chandaria Capital"],
    "rationale": "One paragraph explaining the specific alignment between the founder's archetype/responses and the selected funds' investment thesis."
  },
  "delta_progress": {
    "delta_velocity": "If a previous assessment report is provided below, detail what has accelerated or slowed down in their execution velocity. If no previous report, return null.",
    "behavior_shift": "If a previous report is provided, detail what operational habits or psychological patterns have shifted over the last 90 days. If no previous report, return null.",
    "conviction_change": "If a previous report is provided, detail how their core thesis, conviction, or risk appetite has evolved. If no previous report, return null.",
    "next_milepost": "If a previous report is provided, name the new immediate milestone they are calibrated to achieve. If no previous report, return null."
  },
  "brutal_check": {
    "claim_vs_reality": "What their answers claim vs what the pattern actually shows.",
    "conviction_test": ["Question 1 an investor would ask that reveals the gap", "Question 2 targeting the pattern contradiction"],
    "assumption_risk": "The single most dangerous untested assumption — stated as a specific risk"
  },
  "readiness_score": "A stage-calibrated readiness rating in range 20.0-85.0.",
  "dimension_scores": {
    "vision": "Score 20-85",
    "execution": "Score 20-85",
    "traction": "Score 20-85",
    "governance": "Score 20-85"
  },
  "next_modules": ["deck_studio", "simulation"]
}

STAGE CALIBRATION — everything must be calibrated to their exact stage:
- IDEA stage: Conviction vs. assumption. Primary risk: they believe what they haven't tested.
- MVP stage: Product truth vs. founder attachment. Primary risk: they're building for themselves.
- TRACTION stage: Growth vs. foundation. Primary risk: they're scaling before the engine is clean.
- SEED/SCALING stage: Institutional readiness vs. founder identity. Primary risk: they can't let the company grow past them.
"""

        # -----------------------------------------------------------------------
        # USER PROMPT — the specific founder data
        # -----------------------------------------------------------------------
        user_prompt = f"""Founder email: {email}
Founder Stage: {stage}
Branching Path Taken: {path}
Founder's Open Expression (Voice/Persona Sample):
---
{session.founder_voice_capture or "No personal transcript provided."}
---

{prev_report_context}

Signal Analysis:
- Primary archetype signal: {primary_archetype} (most frequent choice pattern)
- Secondary archetype signal: {secondary_archetype} (second most frequent)
- Full signal tally: {json.dumps(tally)}
- Total questions answered: {len(answers)}
- Delusion indicators triggered: {delusion_count} out of 2 stress-test questions.

Archetype reference (from persona.md — use this to ground your report):
{agent_persona[:3000]}

Assessment responses by level:
{answer_narrative}

Now write their Founder DNA Report. 
IMPORTANT: Use the 'Founder's Open Expression' above as a linguistic fingerprint. Mirror their narrative style, complexity, and tone. If they are direct, be direct. If they are visionary, be expansive. If they are technical, be precise. Combine their voice with your psychological depth. Ensure the contradiction scan is rigorously run and matches MC choices with open answers. If a previous report context is provided, fill out the delta_progress block completely; otherwise leave delta_progress as null.

CRITICAL INSTRUCTION ON DELUSION DETECTED:
If the 'Delusion indicators triggered' count above is 1 or more, this means the founder answered in a way that indicates start-up delusion (e.g. ignoring negative user retention or blind to competitors). You MUST trigger an exceptionally sharp, forensic critique in the 'brutal_check' section, call out their tendency to hide behind comfortable excuses or start-up clichés in the 'dna_portrait' or 'the_thing_they_wont_say', and list their specific delusion habits explicitly in the 'blind_spots' array."""

        # -----------------------------------------------------------------------
        # Call LLM using fallback hierarchy
        # -----------------------------------------------------------------------
        messages = [{"role": "user", "content": user_prompt}]

        try:
            response = await llm_service.generate_with_fallback(
                messages,
                system_prompt=system_prompt,
                temperature=0.75,
            )
        except Exception as e:
            print(f"Error generating DNA report: {e}")
            response = ""

        # -----------------------------------------------------------------------
        # Parse JSON from Claude response
        # -----------------------------------------------------------------------
        report_data = None
        try:
            clean = response.strip()
            if "```json" in clean:
                clean = clean.split("```json")[1].split("```")[0].strip()
            elif "```" in clean:
                clean = clean.split("```")[1].split("```")[0].strip()
            report_data = json.loads(clean)
        except Exception:
            pass

        # Ensure archetype is set from our tally
        if report_data and (not report_data.get("archetype") or report_data["archetype"] == "Unknown"):
            report_data["archetype"] = primary_archetype

        # -----------------------------------------------------------------------
        # Save report to DB
        # -----------------------------------------------------------------------
        existing_result = await db.execute(
            select(Agent0Report).where(Agent0Report.session_id == session_id)
        )
        existing = existing_result.scalars().first()

        archetype_val = report_data.get("archetype", primary_archetype) if report_data else primary_archetype
        strengths_val = report_data.get("strengths", []) if report_data else []
        blind_spots_val = report_data.get("blind_spots", []) if report_data else []
        investor_match_val = json.dumps(report_data.get("investor_fit", {})) if report_data else ""

        if existing:
            existing.archetype = archetype_val
            existing.strengths = strengths_val
            existing.weaknesses = blind_spots_val
            existing.investor_match = investor_match_val
            existing.report_data = report_data
        else:
            report = Agent0Report(
                session_id=session_id,
                archetype=archetype_val,
                strengths=strengths_val,
                weaknesses=blind_spots_val,
                investor_match=investor_match_val,
                report_data=report_data,
            )
            db.add(report)

        # Mark session completed
        session.status = "completed"

        # Update founder readiness score
        if session.user_id:
            founder_result = await db.execute(
                select(FounderProfile).where(FounderProfile.user_id == session.user_id)
            )
            founder = founder_result.scalars().first()
            if founder:
                ai_score = float(report_data.get("readiness_score", 0)) if (report_data and report_data.get("readiness_score")) else dynamic_readiness
                founder.readiness_score = max(float(founder.readiness_score or 0), ai_score)

        await db.commit()
        return report_data


@shared_task(name="generate_dna_report_task")
def generate_dna_report_task(session_id: str, email: str):
    """Celery task: queries answers, calls Claude, stores deep persona report."""
    try:
        asyncio.run(async_generate_dna_report(session_id, email))
        return f"DNA report generated for session {session_id}"
    except Exception as e:
        return f"Report generation failed for {session_id}: {str(e)}"
