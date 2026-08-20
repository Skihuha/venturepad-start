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
    import uuid as _uuid
    try:
        sid_uuid = _uuid.UUID(str(session_id))
    except (ValueError, AttributeError):
        sid_uuid = session_id  # fallback to raw value

    async with AsyncSessionLocal() as db:
        # Fetch session
        session_result = await db.execute(
            select(Agent0Session).where(Agent0Session.id == sid_uuid)
        )
        session = session_result.scalars().first()
        if not session:
            return "Session not found"

        # Fetch answers
        answers_result = await db.execute(
            select(Agent0Answer).where(Agent0Answer.session_id == sid_uuid)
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

        # Fetch user's previous completed report for longitudinal delta re-assessment
        # (90-day progress). Single JOIN instead of an N+1 loop over every prior
        # session — each round trip here costs ~1.7-1.8s (see app/database.py).
        previous_report = None
        if session.user_id:
            prev_report_res = await db.execute(
                select(Agent0Report)
                .join(Agent0Session, Agent0Session.id == Agent0Report.session_id)
                .where(
                    Agent0Session.user_id == session.user_id,
                    Agent0Session.id != session.id,
                    Agent0Report.archetype.isnot(None),
                    Agent0Report.archetype.notin_(["Generating...", "Processing..."]),
                )
                .order_by(desc(Agent0Session.created_at))
                .limit(1)
            )
            previous_report = prev_report_res.scalars().first()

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
        # Build LEAN dynamic system prompt — only inject the matched archetype
        # This reduces input tokens from ~4000 to ~1200, fixing Groq rate limits
        # -----------------------------------------------------------------------
        ARCHETYPE_MIRRORS = {
            "The Visionary": {
                "mirror": "Iyinoluwa Aboyeji (Andela/Flutterwave) — sees infrastructure gaps 10 years ahead, unites people behind a continental narrative.",
                "anti": "Elizabeth Holmes (Theranos) — reality distortion field that blinds to actual constraints.",
            },
            "The Operator": {
                "mirror": "Shola Akinlade (Paystack) — unrelenting customer obsession, quiet execution, perfectly scalable systems.",
                "anti": "Dick Fuld (Lehman Brothers) — blind faith in models over market reality.",
            },
            "The Hustler": {
                "mirror": "Jason Njoku (iROKOtv) — brute-force momentum, extreme resilience, wills things into existence.",
                "anti": "Billy McFarland (Fyre Festival) — sells the dream before the infrastructure exists.",
            },
            "The Builder": {
                "mirror": "Ezra Olubi (Paystack) — deep technical obsession, builds core unbreakable infrastructure.",
                "anti": "Justin Kan (Atrium) — builds complex solutions before validating the customer cares.",
            },
            "The Connector": {
                "mirror": "Odunayo Eweniyi (PiggyVest) — turns early users into a massive deeply loyal movement.",
                "anti": "Adam Neumann (WeWork) — confuses community vibes with actual unit economics.",
            },
            "The Missionary": {
                "mirror": "Gregory Rockson (mPharma) — unfakeable conviction for a systemic mission, attracts best talent regardless of odds.",
                "anti": "Sam Bankman-Fried (FTX) — uses 'greater good' mission to justify catastrophic shortcuts.",
            },
            "The Contrarian": {
                "mirror": "Sim Shagaya (uLesson) — holds counter-narrative thesis long-term in hostile regulatory environments.",
                "anti": "Martin Shkreli — contrarian for ego alone, alienates all allies.",
            },
            "The Strategist": {
                "mirror": "Tayo Oviosu (Paga) — methodical ecosystem thinking, deep partnerships, precise capital allocation.",
                "anti": "Eddie Lampert (Sears) — engineers financial brilliance while ignoring the actual customer experience.",
            },
        }
        # Normalise archetype to lookup key (strip "The " prefix variants)
        _arch_lookup = primary_archetype.replace("The Resilient Founder", "The Hustler")
        mirror_data = ARCHETYPE_MIRRORS.get(_arch_lookup, ARCHETYPE_MIRRORS.get("The Strategist"))

        stage_note = {
            "idea": "IDEA stage: conviction vs assumption. Risk: they believe what they haven't tested.",
            "mvp": "MVP stage: product truth vs founder attachment. Risk: building for themselves.",
            "traction": "TRACTION stage: growth vs foundation. Risk: scaling before engine is clean.",
            "seed": "SEED stage: institutional readiness vs founder identity. Risk: can't let company grow past them.",
        }.get(stage, "IDEA stage: conviction vs assumption.")

        system_prompt = f"""You are Agent 0 — VenturePrep's Founder DNA Reader. You write psychological founder profiles that make people say "this is the most accurate description of me I've ever read."

RULES:
- Second person, present tense, no hedging.
- Every sentence must trace to a specific answer the founder gave.
- Run a contradiction scan: if MC choices contradict open-text answers, flag it in blind_spots.
- Stage: {stage_note}

THEIR ARCHETYPE: {primary_archetype}
- Success Mirror: {mirror_data['mirror']}
- Anti-Mirror (failure path): {mirror_data['anti']}
- Time-warp the mirror to their current {stage} stage context.

OUTPUT: Return ONLY a valid JSON object. No markdown. No text before or after the JSON.

JSON SCHEMA:
{{
  "archetype": "{primary_archetype}",
  "archetype_tag": "One punchy line under 10 words capturing their essence with an edge.",
  "dna_portrait": "4 paragraphs, 220-280 words total. P1: Who they are. P2: How they think. P3: How they operate under pressure. P4: What this means for their journey.",
  "core_drive": "One paragraph. What ACTUALLY drives them beneath the stated reason.",
  "decision_engine": "One paragraph. How they decide under pressure.",
  "relationship_with_failure": "One paragraph. How they metabolize setbacks.",
  "what_they_optimize_for": "One sentence. The real thing they optimise for.",
  "the_thing_they_wont_say": "One paragraph with a direct quote from their answers.",
  "famous_mirror": {{"person": "name", "role": "brief role", "connection": "shared mechanism", "the_parallel": "quote from founder + parallel to the famous person warped to their current stage"}},
  "anti_mirror": {{"person": "name", "role": "company they crashed", "the_warning": "Two sentences on how founder's shadow mirrors this failure."}},
  "primary_fracture": "One paragraph with a direct quote from their answers proving the fracture.",
  "avoidance_pattern": "One sentence.",
  "strengths": ["strength 1 with evidence", "strength 2 with evidence", "strength 3 with evidence"],
  "blind_spots": ["blind spot 1", "blind spot 2"],
  "immediate_move": "One concrete action they can execute this week.",
  "six_month_test": "One sentence on what success looks like in 6 months.",
  "the_question_to_sit_with": "One precise uncomfortable question.",
  "investor_lens": "2 sentences on which East African investor types fit this founder.",
  "investor_fit": {{"matched_funds": ["Fund 1", "Fund 2"], "rationale": "One paragraph."}},
  "delta_progress": null,
  "brutal_check": {{"claim_vs_reality": "What they claim vs what pattern shows.", "conviction_test": ["Investor Q1", "Investor Q2"], "assumption_risk": "Most dangerous untested assumption."}},
  "readiness_score": 45.0,
  "dimension_scores": {{"vision": 50, "execution": 45, "traction": 35, "governance": 40}},
  "next_modules": ["deck_studio", "simulation"]
}}"""

        # -----------------------------------------------------------------------
        # USER PROMPT — trimmed to essential signals only
        # -----------------------------------------------------------------------
        # Trim answer narrative to avoid token overflow
        trimmed_narrative = answer_narrative[:2000] if len(answer_narrative) > 2000 else answer_narrative

        user_prompt = f"""Stage: {stage} | Path: {path} | Archetype: {primary_archetype} (secondary: {secondary_archetype})
Delusion signals: {delusion_count} | Answers: {len(answers)}
{f"Voice sample: {session.founder_voice_capture[:300]}" if session.founder_voice_capture else ""}
{prev_report_context}

Responses:
{trimmed_narrative}

Write the Founder DNA Report JSON now. Output only the JSON object."""

        # -----------------------------------------------------------------------
        # Call LLM using fallback hierarchy
        # -----------------------------------------------------------------------
        messages = [{"role": "user", "content": user_prompt}]

        # Try models in order of token budget: instant > versatile > fallback chain
        # Groq retired its Llama/Gemma production models -- gpt-oss is the
        # current lineup (confirmed against console.groq.com/docs/models).
        _groq_models = ["openai/gpt-oss-20b", "openai/gpt-oss-120b"]
        response = ""
        if llm_service.groq_client:
            for _model in _groq_models:
                try:
                    _api_messages = [{"role": "system", "content": system_prompt}] + messages
                    _resp = await llm_service.groq_client.chat.completions.create(
                        model=_model,
                        messages=_api_messages,
                        temperature=0.75,
                        max_tokens=4096,
                        timeout=120,
                    )
                    response = _resp.choices[0].message.content or ""
                    print(f"[Agent0] Groq {_model} responded: {len(response)} chars")
                    if response:
                        break
                except Exception as _ge:
                    print(f"[Agent0] Groq {_model} failed: {type(_ge).__name__}: {_ge}")
                    continue

        # Fallback to full provider chain if Groq gave nothing
        if not response:
            try:
                response = await llm_service.generate_with_fallback(
                    messages,
                    system_prompt=system_prompt,
                    temperature=0.75,
                    max_tokens=4096,
                    timeout=120.0,
                )
                print(f"[Agent0] Fallback chain responded: {len(response)} chars")
            except Exception as e:
                print(f"[Agent0] ALL providers FAILED for session {session_id}: {e}")
                response = ""


        # -----------------------------------------------------------------------
        # Parse JSON from Claude response — robust multi-strategy extractor
        # -----------------------------------------------------------------------
        report_data = None
        if response:
            # Strategy 1: strip markdown fences
            try:
                clean = response.strip()
                if "```json" in clean:
                    clean = clean.split("```json")[1].split("```")[0].strip()
                elif "```" in clean:
                    clean = clean.split("```")[1].split("```")[0].strip()
                report_data = json.loads(clean)
                print(f"[Agent0] JSON parsed via strategy 1 for session {session_id}")
            except Exception:
                pass

            # Strategy 2: find first { ... last } in the raw response
            if not report_data:
                try:
                    first_brace = response.index("{")
                    last_brace = response.rindex("}")
                    candidate = response[first_brace:last_brace + 1]
                    report_data = json.loads(candidate)
                    print(f"[Agent0] JSON parsed via strategy 2 (brace-extract) for session {session_id}")
                except Exception as e2:
                    print(f"[Agent0] JSON parse FAILED for session {session_id}: {e2} | First 300 chars: {response[:300]}")

        # Ensure archetype is set from our tally
        if report_data and (not report_data.get("archetype") or report_data["archetype"] == "Unknown"):
            report_data["archetype"] = primary_archetype

        # -----------------------------------------------------------------------
        # Save report to DB
        # -----------------------------------------------------------------------
        from sqlalchemy.orm.attributes import flag_modified

        existing_result = await db.execute(
            select(Agent0Report).where(Agent0Report.session_id == sid_uuid)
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
            flag_modified(existing, "report_data")
            flag_modified(existing, "strengths")
            flag_modified(existing, "weaknesses")
        else:
            report = Agent0Report(
                session_id=sid_uuid,
                archetype=archetype_val,
                strengths=strengths_val,
                weaknesses=blind_spots_val,
                investor_match=investor_match_val,
                report_data=report_data,
            )
            db.add(report)

        print(f"[Agent0] Report saved for session {session_id}. report_data present: {report_data is not None}")

        if report_data is None:
            # Every provider failed or returned unparseable output — don't tell the
            # user this "completed" when they got no real report, and don't keep
            # the credits charged for nothing.
            session.status = "failed"
            await db.commit()
            from app.services.error_log_service import log_founder_error
            await log_founder_error(
                feature="agent0",
                message=f"Founder DNA report generation failed: every AI provider was unavailable (session {session_id})",
                user_id=str(session.user_id) if session.user_id else None,
            )
            if session.user_id:
                from app.routers.credits import refund_credits
                try:
                    await refund_credits(str(session.user_id), "agent0", db, reason="Every AI provider was unavailable")
                except Exception as e:
                    print(f"[REFUND] Failed to refund agent0 credits for session {session_id}: {e}")
            return None

        # Mark session completed
        session.status = "completed"

        # Update founder readiness score
        if session.user_id:
            founder_result = await db.execute(
                select(FounderProfile).where(FounderProfile.user_id == session.user_id)
            )
            founder = founder_result.scalars().first()
            if founder:
                ai_score = float(report_data.get("readiness_score", 0)) if report_data.get("readiness_score") else dynamic_readiness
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
        try:
            from app.services.error_log_service import log_founder_error
            asyncio.run(log_founder_error(
                feature="agent0",
                message=f"DNA report generation failed unexpectedly for session {session_id}: {e}",
                user_email=email,
            ))
        except Exception:
            pass
        return f"Report generation failed for {session_id}: {str(e)}"
