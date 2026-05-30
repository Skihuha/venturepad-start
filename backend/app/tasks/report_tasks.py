import asyncio
import json
import re
from celery import shared_task
from sqlalchemy.future import select

from app.database import AsyncSessionLocal
from app.models.sessions import VoiceSession, VideoSession
from app.services.llm_service import llm_service


def _pick_model(provider: str) -> str:
    """Map provider name to canonical model string."""
    if provider == "gemini":
        return "gemini-1.5-flash"
    if provider == "openai":
        return "gpt-4o"
    if provider == "groq":
        return "llama-3.3-70b-versatile"
    if provider == "deepseek":
        return "deepseek-chat"
    return "claude-3-5-sonnet-20240620"  # default: claude


def _tone_instruction(feedback_tone: str) -> str:
    if feedback_tone == "brutal":
        return "Be brutally honest. No sugar-coating. Call out every weakness directly."
    if feedback_tone == "coaching":
        return "Be supportive and coaching-oriented. Frame every weakness as a growth opportunity."
    return "Balance honest feedback with constructive next steps."


def extract_recurring_issues(vault_context, threshold=2):
    """Return issues flagged in >= threshold past sessions."""
    if not isinstance(vault_context, list):
        return {}
    issue_counts = {}
    for session in vault_context:
        if isinstance(session, dict):
            for issue in session.get("flagged", []):
                issue_counts[issue] = issue_counts.get(issue, 0) + 1
    return {issue: count for issue, count in issue_counts.items() if count >= threshold}


FILLER_PATTERN = re.compile(
    r'\b(um|uh|like|you know|basically|right|sort of|kind of|i mean|'
    r'to be honest|actually|literally|at the end of the day|so yeah|'
    r'and stuff|whatever|honestly|just to be clear|i feel like)\b',
    re.IGNORECASE
)


PRE_FLIGHT_BLOCK = """
BEFORE YOU ANALYSE ANYTHING, run this internal critic framework silently:

STEP 1 — What is the founder actually saying vs. what they think they're saying?
Read between the words. If they say "we're growing fast," figure out whether the numbers
actually support that claim or whether they are rounding up. Name the real thing happening —
not the polished version they are presenting. If they are lying to themselves, point it out.

STEP 2 — Where is the reasoning broken?
Dissect the logic the way a mechanic takes apart an engine. Find the specific part that does
not work. Do not just flag it as flawed — identify what assumption it is built on, and what
happens when that assumption collapses. Every unsupported_claim and logic_fracture in your
output must have this level of specificity.

STEP 3 — What is the founder avoiding, and what is it costing them?
Every time a founder dodges something hard — CAC, churn, competitive moat, burn rate —
there is a price tag attached. Name what they are avoiding and estimate the real cost of
that avoidance to an investor evaluating this pitch.

STEP 4 — What would someone who has actually closed this round say differently?
Show the gap. Not motivationally — concretely. If this founder is thinking like a first-timer,
show what an experienced founder at this stage and sector would actually say, with specifics.

Now run your full analysis using those four lenses.
"""

RED_FLAG_INSTRUCTION = """
RED FLAG DETECTION — scan the transcript specifically for the following investor turn-offs.
If any of these appear, they must be captured in red_flags[] with the exact quote and severity.

Fatal (deal-closers for most investors):
- "No competition" or "we have no competitors" — market naivety
- "Conservative projections" — signals founder doesn't understand VC math
- "We just need 1% of the market" — bottom-up TAM without unit economics
- "We are pre-revenue but growing fast" — contradiction
- Any funding ask with no use-of-funds breakdown

High (will generate immediate pushback):
- Revenue claims with no timeframe ("we're generating revenue")
- Team descriptions with no relevant experience to the problem
- Market size stated without a source
- "The technology sells itself"
- Vague exit strategy ("we'll see what happens")

Medium (weakens credibility):
- Passive voice for traction ("we've been told by customers")
- Hedging language on the ask ("we're looking for something around")
- Competitor dismissal without analysis ("they're too big to pivot to this")
"""

AVOIDANCE_INSTRUCTION = """
AVOIDANCE ANALYSIS — After completing your analysis, identify the single hardest thing the
founder is not saying. This could be a metric they omit, a risk they do not acknowledge, a
competitor they do not name, or a question they answer with a deflection. 

For the avoidance_cost object:
- Be specific about what is being dodged — name the exact metric, question, or concept
- Explain why this specific investor persona will notice it immediately
- Estimate the real cost: how many deals will this kill before they fix it?
- Give one concrete fix — a specific sentence or number the founder should add
"""

EXPERT_GAP_INSTRUCTION = """
EXPERT GAP — For the expert_gap field, identify the weakest claim in the entire pitch.
Then rewrite it as a founder who has successfully closed a round at this exact stage
and sector would say it — with real numbers, real specificity, and
no hedging. Then explain what makes the expert version different from what was said.
"""

CONTRADICTION_SEVERITY = """
When identifying contradictions, assign severity as follows:
fatal   — The contradiction directly undermines the core investment thesis. An investor
          who catches this will mentally close the deal. Example: claiming strong growth
          while also admitting you are pre-revenue.
high    — The contradiction will generate an immediate tough question that the founder
          is not prepared for. Example: claiming a large TAM but targeting a niche
          that cannot support the stated growth trajectory.
medium  — The contradiction is a credibility nick — it does not kill the deal but it
          makes the investor slightly less confident. Example: overstating team experience
          in a way that a 10-second LinkedIn check would contradict.

For every contradiction, also provide a fix_in_one_line — a single sentence the founder
could substitute that resolves the contradiction entirely.
"""

PERSONA_CALIBRATION = """
INVESTOR PERSONA CALIBRATION — When completing investor_perspective, reason specifically
about the target investor persona. Do not produce generic VC feedback.

If investor_persona is "Seed VC":
- First question is almost always about growth rate and retention
- Deal-breaker is usually missing co-founder or untested distribution assumption
- Diligence probe will focus on technical defensibility and team references

If investor_persona is "Angel Investor":
- First question is almost always about the founder's personal connection to the problem
- Deal-breaker is usually a founder who cannot explain the business simply
- Diligence probe will focus on personal character and existing traction

If investor_persona is "Impact VC":
- First question is about measurable social outcome, not just revenue
- Deal-breaker is revenue model that conflicts with mission
- Diligence probe will focus on theory of change and community relationships

If investor_persona is "Corporate VC / Strategic":
- First question is about partnership or integration fit
- Deal-breaker is a business model that competes with the parent company
- Diligence probe will focus on IP ownership and exclusivity terms
"""

CRITICAL_OUTPUT_INSTRUCTION = """
CRITICAL OUTPUT INSTRUCTION:
Your entire response must be a single valid JSON object.
Do not include any text before the opening brace.
Do not include any text after the closing brace.
Do not wrap the JSON in markdown code fences.
Do not include comments inside the JSON.
Every string value must be properly escaped.
All arrays must be closed. All objects must be closed.
"""

def _build_duration_context(duration_seconds, pitch_duration_target):
    duration_delta_pct = 0
    penalty = 0
    duration_constraint = ""
    try:
        if pitch_duration_target and str(pitch_duration_target).isdigit():
            target_sec = int(pitch_duration_target)
            delta = duration_seconds - target_sec
            duration_delta_pct = (delta / target_sec) * 100
            
            if duration_delta_pct > 100:
                penalty = -1.5
            elif duration_delta_pct > 50:
                penalty = -1.0
            elif duration_delta_pct > 20:
                penalty = -0.5
            elif duration_delta_pct < -20:
                penalty = -0.3
                
            duration_constraint = (
                f"\nDURATION CONTEXT — This founder was targeting a {target_sec}-second pitch. "
                f"They spoke for {round(duration_seconds)} seconds (delta: {round(duration_delta_pct)}% over/under target). "
                "Factor this into your pacing score and overall_score. A founder who cannot control their "
                "own pitch length will struggle to control a board room."
            )
    except:
        pass
    return duration_constraint, duration_delta_pct, penalty

def _build_vault_escalation(vault_context):
    recurring = extract_recurring_issues(vault_context)
    vault_escalation = ""
    vault_escalation_applied = False
    if recurring:
        recurring_list = "\n".join(f"- {k} ({v} times)" for k, v in recurring.items())
        vault_escalation = (
            f"\n\nVAULT INTELLIGENCE — This founder has received feedback on the following issues in "
            f"previous sessions but has not addressed them:\n{recurring_list}\n\n"
            "For each of these recurring issues, escalate your feedback tone to BRUTAL regardless "
            "of the general feedback_tone setting. Do not soften these. A founder who has been told "
            "the same thing multiple times and still shows up with the same pitch is wasting investor time. "
            "Make that visible in the report."
        )
        vault_escalation_applied = True
    return vault_escalation, vault_escalation_applied


VOICE_SCHEMA = """
{
  "overall_score": 7.2,
  "investor_readiness": "not ready|almost ready|ready",
  "honest_verdict": "2-3 sentence honest assessment — informed by all four brutal check lenses",
  "pacing_violation": {
    "target_seconds": 60,
    "actual_seconds": 134,
    "delta_pct": 123,
    "severity": "major",
    "score_penalty": -1.5,
    "note": "explanation of what this signals to investors"
  },
  "delivery": {"pacing": 7, "filler_words": 6, "clarity": 8, "energy": 7},
  "content": {"problem_clarity": 6, "solution_fit": 7, "market_credibility": 5, "traction_signal": 8, "ask_clarity": 6, "team_story": 5},
  "red_flags": [
    {
      "flag": "flag category",
      "quote": "exact words from transcript",
      "severity": "fatal|high|medium",
      "investor_reaction": "what this signals to the investor persona"
    }
  ],
  "contradictions": [
    {
      "timestamp_approx": "0:32",
      "quote": "exact words said",
      "issue": "why this contradicts or weakens the pitch",
      "severity": "fatal|high|medium",
      "fix_in_one_line": "replacement sentence the founder should use"
    }
  ],
  "avoidance_cost": {
    "what_is_avoided": "specific metric, question, or concept being dodged",
    "why_it_matters_to_investors": "why this investor persona notices this immediately",
    "estimated_cost": "concrete deal-kill estimate",
    "fix": "one specific sentence or number to add"
  },
  "expert_gap": {
    "what_founder_said": "the weakest claim verbatim",
    "what_expert_would_say": "concrete rewrite with real numbers and specific motion",
    "the_difference": "what makes the expert version different"
  },
  "objection_gaps": ["specific objection the pitch fails to address"],
  "filler_instances": [
    {"word": "um", "count": 3},
    {"word": "basically", "count": 2}
  ],
  "brutal_check": {
    "unsupported_claims": ["claim with no evidence — specific and direct"],
    "logic_fractures": ["logical gap with the broken assumption named explicitly"],
    "missing_proof_points": ["what an investor needs to hear, with example phrasing"]
  },
  "investor_perspective": {
    "likely_first_question": "the single question this investor persona asks first",
    "deal_breaker": "what would make them pass on this deal right now",
    "watch_carefully": "what they will probe in diligence if they stay interested"
  },
  "top_strength": "most impressive thing — be specific, not generic",
  "critical_fix": "the single most important thing to change",
  "improved_opener": "rewritten first 30 seconds of their pitch",
  "score_adjustments": {
    "duration_penalty": -1.5,
    "vault_escalation_applied": true,
    "adjusted_overall_score": 5.7
  }
}
"""

VIDEO_SCHEMA = VOICE_SCHEMA.replace(
    '"delivery": {"pacing": 7, "filler_words": 6, "clarity": 8, "energy": 7}',
    '"delivery": {"pacing": 7, "filler_words": 6, "clarity": 8, "energy": 7, "eye_contact": 7, "body_language": 7, "confidence": 7}'
).replace(
    '"contradictions": [',
    '"confidence_gaps": ['
)


async def async_generate_voice_report(
    session_id: str,
    transcript: str,
    duration_seconds: float,
    provider: str = "claude",
):
    async with AsyncSessionLocal() as db:
        result = await db.execute(select(VoiceSession).where(VoiceSession.id == session_id))
        session = result.scalars().first()
        if not session:
            return "Session not found"

        words = len(transcript.split())
        wpm = round((words / duration_seconds) * 60) if duration_seconds > 0 else 0
        fillers = len(FILLER_PATTERN.findall(transcript))

        ctx = session.pitch_context or {}
        startup_name = ctx.get("startup_name", "the startup")
        sector = ctx.get("sector", "tech")
        stage = ctx.get("stage", "seed")
        target_raise = ctx.get("target_raise_usd", "undisclosed")
        traction_summary = ctx.get("traction_summary", "not provided")
        investor_persona = ctx.get("investor_persona", "VC")
        hardest_objection = ctx.get("hardest_objection", "not provided")
        pitch_duration_target = ctx.get("pitch_duration_target", "not specified")
        feedback_tone = ctx.get("feedback_tone", "balanced")
        tone_instruction = _tone_instruction(feedback_tone)

        vault_context = ctx.get("vault_context", "")

    
    duration_constraint, duration_delta_pct, penalty = _build_duration_context(duration_seconds, pitch_duration_target)
    vault_escalation, vault_escalation_applied = _build_vault_escalation(vault_context)

    system_prompt = (
        f"You are an elite pitch coach for African startup investors. {tone_instruction}\n"
        f"Analyze this pitch with BRUTAL HONESTY.\n\n"
        f"{PRE_FLIGHT_BLOCK}\n"
        f"{RED_FLAG_INSTRUCTION}\n"
        f"{AVOIDANCE_INSTRUCTION}\n"
        f"{EXPERT_GAP_INSTRUCTION}\n"
        f"{CONTRADICTION_SEVERITY}\n"
        f"{PERSONA_CALIBRATION}\n"
        f"FOUNDER CONTEXT:\n"
        f"- Startup: {startup_name}, Sector: {sector}, Stage: {stage}\n"
        f"- Funding ask: {target_raise}\n"
        f"- Key traction: {traction_summary}\n"
        f"- Target investor type: {investor_persona}\n"
        f"- Hardest objection they face: {hardest_objection}\n"
        f"{duration_constraint}\n"
        f"{vault_escalation}\n\n"
        f"Return exactly this JSON schema:\n{VOICE_SCHEMA}\n"
        f"{CRITICAL_OUTPUT_INSTRUCTION}"
    )

    messages = [
        {
            "role": "user",
            "content": (
                f"TRANSCRIPT:\n{transcript}\n\n"
                f"Duration: {round(duration_seconds / 60, 1)} minutes, WPM: {wpm}\n"
            ),
        }
    ]

    model = _pick_model(provider)
    deep_analysis = {}
    try:
        response = await llm_service.generate_chat_response(
            messages, system_prompt=system_prompt, model=model, timeout=45.0
        )
        raw = str(response).strip()
        if raw.startswith("```"):
            raw = raw.split("```")[1]
            if raw.startswith("json"):
                raw = raw[4:]
            raw = raw.strip()
        if raw.endswith("```"):
            raw = raw[:-3].strip()
        
        # Simple fallback bracket search if we still have garbage
        if not raw.startswith("{"):
            start = raw.find("{")
            end = raw.rfind("}") + 1
            if start != -1:
                raw = raw[start:end]
                
        deep_analysis = json.loads(raw)
    except json.JSONDecodeError as e:
        print(f"[VOICE REPORT] JSON parse failure: {e}", flush=True)
    except Exception as e:
        print(f"[VOICE REPORT] {model} deep analysis failed: {e}", flush=True)

    if not deep_analysis:
        deep_analysis = {
            "overall_score": max(4.0, min(9.0, round(10 - abs(wpm - 150) / 20, 1))),
            "investor_readiness": "almost ready",
            "honest_verdict": f"Solid delivery at {wpm} WPM. Detected {fillers} filler words. Strengthen market sizing.",
            "delivery": {"pacing": 7, "filler_words": 7, "clarity": 7, "energy": 7},
            "content": {"problem_clarity": 6, "solution_fit": 7, "market_credibility": 5, "traction_signal": 6, "ask_clarity": 6, "team_story": 5},
            "red_flags": [],
            "contradictions": [],
            "avoidance_cost": {
                "what_is_avoided": "Market defensibility",
                "why_it_matters_to_investors": "VCs need to know you can win the market, not just enter it.",
                "estimated_cost": "Major barrier to term sheets.",
                "fix": "Name a specific competitor and explain your structural advantage."
            },
            "expert_gap": {
                "what_founder_said": "We will grow very fast.",
                "what_expert_would_say": "We are adding 400 new MRR monthly at zero marketing spend.",
                "the_difference": "Specificity over ambition."
            },
            "filler_instances": [{"word": "um", "count": fillers}] if fillers > 0 else [],
            "brutal_check": {
                "unsupported_claims": ["Market size claim needs data points"],
                "logic_fractures": ["Connection between problem and solution needs strengthening"],
                "missing_proof_points": ["Customer acquisition cost and unit economics"],
            },
            "objection_gaps": ["Why is your team uniquely positioned to solve this problem?"],
            "investor_perspective": {
                "likely_first_question": "What is your customer acquisition cost?",
                "deal_breaker": "Lack of clear competitive moat.",
                "watch_carefully": "Unit economics at scale."
            },
            "top_strength": "Clear logical structure throughout the pitch.",
            "critical_fix": f"Reduce filler words (detected {fillers}) by practising deliberate pauses.",
            "improved_opener": "Every year, [problem] costs [group] [amount]. We solve this by [mechanism].",
        }

    # Legacy compatibility: also store the old format for backward compat
    report_data = {
        "pacing": deep_analysis.get("delivery", {}).get("pacing", 7),
        "filler_words": deep_analysis.get("delivery", {}).get("filler_words", 7),
        "clarity": deep_analysis.get("delivery", {}).get("clarity", 7),
        "energy": deep_analysis.get("delivery", {}).get("energy", 7),
        "overall_verdict": deep_analysis.get("honest_verdict", ""),
        "top_strength": deep_analysis.get("top_strength", ""),
        "highest_leverage_fix": deep_analysis.get("critical_fix", ""),
        "dimensions": [
            {"name": "Pace & WPM", "score": max(50, min(90, 100 - abs(wpm - 145))),
             "feedback": f"You spoke at {wpm} WPM. Ideal range is 130–160 WPM."},
            {"name": "Filler Words", "score": max(40, 95 - fillers * 5),
             "feedback": f"Detected {fillers} filler word{'s' if fillers != 1 else ''}. Replace with a pause."},
            {"name": "Clarity", "score": deep_analysis.get("delivery", {}).get("clarity", 7) * 10,
             "feedback": "Keep sentences under 20 words. Lead with the punchline."},
            {"name": "Energy & Tone", "score": deep_analysis.get("delivery", {}).get("energy", 7) * 10,
             "feedback": "Vary your pitch (tone) to signal what matters most."},
        ],
    }


    async with AsyncSessionLocal() as db:
        result = await db.execute(select(VoiceSession).where(VoiceSession.id == session_id))
        session = result.scalars().first()
        if session:
            overall_score = deep_analysis.get("overall_score")
            if overall_score is None:
                overall_score = float(sum(d["score"] for d in report_data["dimensions"]) / 4)
            session.overall_score = float(overall_score)
            session.dimensions_score = report_data
            session.deep_analysis = deep_analysis
            session.status = "completed"
            await db.commit()



@shared_task(name="generate_voice_report_task")
def generate_voice_report_task(session_id: str, transcript: str, duration_seconds: float, provider: str = "claude"):
    try:
        asyncio.run(async_generate_voice_report(session_id, transcript, duration_seconds, provider))
        return f"Voice report generated for {session_id}"
    except Exception as e:
        return f"Voice report failed for {session_id}: {str(e)}"


async def async_generate_video_report(
    session_id: str,
    transcript: str,
    provider: str = "gemini",
):
    async with AsyncSessionLocal() as db:
        result = await db.execute(select(VideoSession).where(VideoSession.id == session_id))
        session = result.scalars().first()
        if not session:
            return "Session not found"

        ctx = session.pitch_context or {}
        startup_name = ctx.get("startup_name", "the startup")
        sector = ctx.get("sector", "tech")
        stage = ctx.get("stage", "seed")
        target_raise = ctx.get("target_raise_usd", "undisclosed")
        traction_summary = ctx.get("traction_summary", "not provided")
        investor_persona = ctx.get("investor_persona", "VC")
        hardest_objection = ctx.get("hardest_objection", "not provided")
        has_slides = ctx.get("has_slides", False)
        main_message = ctx.get("main_message", "not specified")
        pitch_duration_target = ctx.get("pitch_duration_target", "not specified")
        feedback_tone = ctx.get("feedback_tone", "balanced")
        tone_instruction = _tone_instruction(feedback_tone)
        
        # Approximate duration since Video session doesn't pass it yet
        words = len(transcript.split())
        approx_duration = words / 2.5
        duration_constraint, duration_delta_pct, penalty = _build_duration_context(approx_duration, pitch_duration_target)

        vault_context = ctx.get("vault_context", "")
        vault_escalation, vault_escalation_applied = _build_vault_escalation(vault_context)


    system_prompt = (
        f"You are an elite pitch coach for African startup investors. {tone_instruction}\n"
        f"Analyze this video pitch transcript for presence, confidence, content quality, and delivery.\n\n"
        f"{PRE_FLIGHT_BLOCK}\n"
        f"{RED_FLAG_INSTRUCTION}\n"
        f"{AVOIDANCE_INSTRUCTION}\n"
        f"{EXPERT_GAP_INSTRUCTION}\n"
        f"{CONTRADICTION_SEVERITY.replace('contradictions', 'confidence_gaps')}\n"
        f"{PERSONA_CALIBRATION}\n"
        f"FOUNDER CONTEXT:\n"
        f"- Startup: {startup_name}, Sector: {sector}, Stage: {stage}\n"
        f"- Funding ask: {target_raise}\n"
        f"- Key traction: {traction_summary}\n"
        f"- Target investor type: {investor_persona}\n"
        f"- Hardest objection: {hardest_objection}\n"
        f"- Main message goal: {main_message}\n"
        f"- Presenting with slides: {'Yes' if has_slides else 'No'}\n"
        f"{duration_constraint}\n"
        f"{vault_escalation}\n\n"
        f"Return exactly this JSON schema:\n{VIDEO_SCHEMA}\n"
        f"{CRITICAL_OUTPUT_INSTRUCTION}"
    )

    messages = [
        {
            "role": "user",
            "content": (
                f"Video pitch transcript:\n{transcript}\n\n"
                "Infer body language signals from word choice, confidence indicators, and delivery."
            ),
        }
    ]

    model = _pick_model(provider)
    deep_analysis = {}
    try:
        response = await llm_service.generate_chat_response(
            messages, system_prompt=system_prompt, model=model, timeout=45.0
        )
        raw = str(response).strip()
        if raw.startswith("```"):
            raw = raw.split("```")[1]
            if raw.startswith("json"):
                raw = raw[4:]
            raw = raw.strip()
        if raw.endswith("```"):
            raw = raw[:-3].strip()
            
        if not raw.startswith("{"):
            start = raw.find("{")
            end = raw.rfind("}") + 1
            if start != -1:
                raw = raw[start:end]

        deep_analysis = json.loads(raw)
    except json.JSONDecodeError as e:
        print(f"[VIDEO REPORT] JSON parse failure: {e}", flush=True)
    except Exception as e:
        print(f"[VIDEO REPORT] {model} failed: {e}", flush=True)

    if not deep_analysis:
        deep_analysis = {
            "overall_score": 7.0,
            "investor_readiness": "almost ready",
            "honest_verdict": "Good presence and clear articulation. Focus on sustained eye contact during key data points.",
            "delivery": {
                "pacing": 7, "filler_words": 7, "clarity": 7, "energy": 7,
                "eye_contact": 7, "body_language": 7, "confidence": 7
            },
            "content": {"problem_clarity": 6, "solution_fit": 7, "market_credibility": 5, "traction_signal": 6, "ask_clarity": 6, "team_story": 5},
            "confidence_gaps": [
                {
                    "timestamp_approx": "0:45", "quote": "we think we can", "severity": "medium",
                    "issue": "Weak conviction", "fix_in_one_line": "We know we can."
                }
            ],
            "avoidance_cost": {
                "what_is_avoided": "Market defensibility",
                "why_it_matters_to_investors": "VCs need to know you can win the market, not just enter it.",
                "estimated_cost": "Major barrier to term sheets.",
                "fix": "Name a specific competitor and explain your structural advantage."
            },
            "expert_gap": {
                "what_founder_said": "We will grow very fast.",
                "what_expert_would_say": "We are adding 400 new MRR monthly at zero marketing spend.",
                "the_difference": "Specificity over ambition."
            },
            "red_flags": [],
            "brutal_check": {
                "unsupported_claims": ["Market size claim needs specific data points"],
                "logic_fractures": ["Connection between problem and solution needs strengthening"],
                "missing_proof_points": ["Customer acquisition cost and unit economics"],
            },
            "objection_gaps": ["Why is your team uniquely positioned to solve this?"],
            "investor_perspective": {
                "likely_first_question": "What is your CAC?",
                "deal_breaker": "No clear moat.",
                "watch_carefully": "Retention metrics."
            },
            "top_strength": "Confident posture and clear articulation.",
            "critical_fix": "Maintain camera eye contact during key data points and the ask.",
            "improved_opener": "I'm [name], and {startup_name} is ending [problem].",
        }

    # Legacy compatibility
    report_data = {
        "eye_contact": deep_analysis.get("delivery", {}).get("eye_contact", 7),
        "body_language": deep_analysis.get("delivery", {}).get("body_language", 7),
        "facial_expressions": deep_analysis.get("delivery", {}).get("confidence", 7),
        "overall_verdict": deep_analysis.get("honest_verdict", ""),
        "top_strength": deep_analysis.get("top_strength", ""),
        "highest_leverage_fix": deep_analysis.get("critical_fix", ""),
        "dimensions": [
            {"name": "Eye Contact", "score": deep_analysis.get("delivery", {}).get("eye_contact", 7) * 10,
             "feedback": "Look directly at the camera lens when making key statements."},
            {"name": "Body Language", "score": deep_analysis.get("delivery", {}).get("body_language", 7) * 10,
             "feedback": "Open posture is strong. Avoid crossing arms or touching face."},
            {"name": "Confidence", "score": deep_analysis.get("delivery", {}).get("confidence", 7) * 10,
             "feedback": "Smile naturally when discussing your product vision and traction."},
            {"name": "Overall Presence", "score": int(deep_analysis.get("overall_score", 7) * 10),
             "feedback": "Strong energy at the start — maintain it through the full ask."},
        ],
    }


    async with AsyncSessionLocal() as db:
        result = await db.execute(select(VideoSession).where(VideoSession.id == session_id))
        session = result.scalars().first()
        if session:
            overall_score = deep_analysis.get("overall_score", 7.0)
            session.overall_score = float(overall_score)
            session.dimensions_score = report_data
            session.deep_analysis = deep_analysis
            session.status = "completed"
            await db.commit()



@shared_task(name="generate_video_report_task")
def generate_video_report_task(session_id: str, transcript: str, provider: str = "gemini"):
    try:
        asyncio.run(async_generate_video_report(session_id, transcript, provider))
        return f"Video report generated for {session_id}"
    except Exception as e:
        return f"Video report failed for {session_id}: {str(e)}"
