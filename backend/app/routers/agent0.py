from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import desc
from typing import List, Optional
import uuid

from app.database import get_db
from app.auth import get_current_user, optional_user
from app.models.agent0 import Agent0Session, Agent0Answer, Agent0Report
from app.models.users import FounderProfile
from app.schemas.agent0 import (
    Agent0QuestionSchema,
    Agent0LevelSchema,
    Agent0SessionSchema,
    Agent0AnswerSubmit,
    Agent0ReportSchema,
    Agent0ReportRequest,
    Agent0EmailReportRequest,
    Agent0CompleteRequest,
    Agent0CompleteResponse,
)
from app.tasks.agent0_tasks import generate_dna_report_task, async_generate_dna_report
from app.services.agent_config_service import (
    get_questions_for_level,
    get_all_questions_flat,
    get_all_levels,
)
from app.utils.activity import log_activity
from app.routers.credits import deduct_credits
from app.limiter import limiter
from fastapi import Request

router = APIRouter()


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _format_question(q: dict) -> dict:
    """Strip archetype_signal from a question before returning to client."""
    return {
        "id": q["id"],
        "level": q["level"],
        "level_label": q.get("level_label", ""),
        "text": q["text"],
        "humor_note": q.get("humor_note"),
        "is_open_ended": q.get("is_open_ended", False),
        "choices": [
            {"id": c["id"], "label": c["label"], "weight": c["weight"]}
            for c in q.get("choices", [])
        ],
    }


def _format_report(session_id: str, report: Agent0Report) -> dict:
    """Format an Agent0Report model into the API response schema."""
    data = report.report_data or {}
    return {
        "session_id": str(session_id),
        "archetype": report.archetype,
        "archetype_tag": data.get("archetype_tag"),
        "archetype_description": data.get("archetype_description", f"You are {report.archetype}."),
        # DNA character fields (new format)
        "dna_portrait": data.get("dna_portrait"),
        "core_drive": data.get("core_drive"),
        "decision_engine": data.get("decision_engine"),
        "relationship_with_failure": data.get("relationship_with_failure"),
        "what_they_optimize_for": data.get("what_they_optimize_for"),
        "the_thing_they_wont_say": data.get("the_thing_they_wont_say"),
        "primary_fracture": data.get("primary_fracture"),
        "avoidance_pattern": data.get("avoidance_pattern"),
        "immediate_move": data.get("immediate_move"),
        "six_month_test": data.get("six_month_test"),
        "the_question_to_sit_with": data.get("the_question_to_sit_with"),
        "investor_lens": data.get("investor_lens"),
        # Legacy fields (backwards compat)
        "headline": data.get("headline"),
        "opening_hook": data.get("opening_hook"),
        "superpower": data.get("superpower"),
        "shadow": data.get("shadow"),
        "unspoken_reality": data.get("unspoken_reality"),
        "logic_fracture": data.get("logic_fracture"),
        "avoidance_tax": data.get("avoidance_tax"),
        "expert_contrast": data.get("expert_contrast"),
        "famous_mirror": data.get("famous_mirror"),
        "anti_mirror": data.get("anti_mirror"),
        "unlock": data.get("unlock"),
        "level_insights": data.get("level_insights"),
        "strengths": report.strengths or [],
        "blind_spots": report.weaknesses or [],
        "next_steps": data.get("next_modules", ["deck_studio", "simulation"]),
        "share_url": f"/report/{session_id}",
        "card_image_url": "",
        "investor_match": report.investor_match or data.get("investor_lens"),
        "readiness_score": data.get("readiness_score"),
        "dimension_scores": data.get("dimension_scores"),
        "brutal_check": data.get("brutal_check"),
        "investor_fit": data.get("investor_fit"),
        "delta_progress": data.get("delta_progress"),
        "status": "completed",
    }


# ---------------------------------------------------------------------------
# Question endpoints
# ---------------------------------------------------------------------------

@router.get("/questions/{level}", response_model=List[Agent0QuestionSchema])
async def get_questions_by_level(level: int, stage: str = "idea"):
    """Return questions for a specific assessment level (no DB dependency)."""
    questions = get_questions_for_level("agent0", level, stage)
    return [_format_question(q) for q in questions]


@router.get("/questions", response_model=List[Agent0QuestionSchema])
async def get_all_questions(stage: str = "idea"):
    """Return all questions across all levels with humor_note included."""
    questions = get_all_questions_flat("agent0", stage)
    return [_format_question(q) for q in questions]


@router.get("/levels", response_model=List[Agent0LevelSchema])
async def get_levels(stage: str = "idea", path: str = "market_thesis"):
    """Return all levels with metadata and full question lists for a specific stage and path."""
    levels = get_all_levels("agent0", stage, path)
    result = []
    for lvl in levels:
        result.append({
            "level": lvl["level"],
            "label": lvl.get("label", f"Level {lvl['level']}"),
            "emoji": lvl.get("emoji"),
            "tagline": lvl.get("tagline"),
            "description": lvl.get("description"),
            "questions": [_format_question(q) for q in lvl.get("questions", [])],
        })
    return result


from pydantic import BaseModel
class ClassifyRoutingRequest(BaseModel):
    stage: str
    answer: str

@router.post("/classify-routing")
async def classify_routing(payload: ClassifyRoutingRequest):
    """
    Classifies the Routing Q1 open-ended response into one of the 5 branches:
    market_thesis, execution, mission, capital, uncertainty.
    """
    import os
    import anthropic
    
    api_key = os.getenv("ANTHROPIC_API_KEY")
    stage = payload.stage
    answer = payload.answer
    
    # Simple, highly robust keyword-matching fallback
    lower_ans = answer.lower()
    default_path = "market_thesis"
    if any(k in lower_ans for k in ["revenue", "capital", "fund", "money", "burn", "runway", "seed", "scale", "raise", "raising", "investor"]):
        default_path = "capital"
    elif any(k in lower_ans for k in ["team", "product", "ops", "speed", "hire", "build", "engine", "feature", "software", "mvp"]):
        default_path = "execution"
    elif any(k in lower_ans for k in ["why", "person", "community", "mission", "social", "help", "impact", "serve", "chama", "merchants"]):
        default_path = "mission"
    elif any(k in lower_ans for k in ["doubt", "worry", "fear", "not sure", "explore", "risk", "hazard", "uncertain", "upset"]):
        default_path = "uncertainty"
    elif any(k in lower_ans for k in ["market", "competitor", "lago", "customer", "moat", "trend", "valley", "behavior"]):
        default_path = "market_thesis"
        
    if not api_key:
        return {"path": default_path}
        
    client = anthropic.AsyncAnthropic(api_key=api_key)
    
    prompt = f"""Classify this founder's answer into exactly one of these signal categories:
- market_thesis: answer focuses on trends, timing, market size, competitive landscape
- execution: answer focuses on product, operations, team, systems, speed
- mission: answer focuses on the problem, the community, personal connection, impact
- capital: answer focuses on revenue, traction, growth numbers, investment readiness
- uncertainty: answer is hedged, exploratory, asks questions back, expresses doubt

Answer to classify: "{answer}"

Respond with ONLY the category name: market_thesis, execution, mission, capital, or uncertainty. No other text."""
    
    try:
        response = await client.messages.create(
            model="claude-sonnet-4-5",
            max_tokens=20,
            system="You are a precise classifier. Return only the selected category string.",
            messages=[{"role": "user", "content": prompt}]
        )
        category = response.content[0].text.strip().lower()
        if category in ["market_thesis", "execution", "mission", "capital", "uncertainty"]:
            return {"path": category}
        return {"path": default_path}
    except Exception:
        return {"path": default_path}


# ---------------------------------------------------------------------------
# Session endpoints
# ---------------------------------------------------------------------------

from pydantic import BaseModel
class Agent0PushbackRequest(BaseModel):
    stage: str
    answers: list[dict]

@router.post("/generate-pushback")
async def generate_pushback(payload: Agent0PushbackRequest):
    import os
    import anthropic
    
    api_key = os.getenv("ANTHROPIC_API_KEY")
    if not api_key:
        return {"pushback": "You talk about scaling, yet you're lacking basic resources today. Defend this contradiction."}
        
    client = anthropic.AsyncAnthropic(api_key=api_key)
    
    prompt = f"The founder is at stage: {payload.stage}. They answered the following scenario questions:\n"
    for idx, a in enumerate(payload.answers):
        prompt += f"Q: {a.get('question', '')}\nChosen: {a.get('answer', '')}\n\n"
    
    prompt += "Analyze their answers. Identify a contradiction, a massive risk, or a brutal reality check based on their choices. Generate EXACTLY ONE SENTENCE of pushback challenging their logic. It must be ruthless and end with a question mark."
    
    try:
        response = await client.messages.create(
            model="claude-sonnet-4-5",
            max_tokens=150,
            system="You are a brutal, hyper-intelligent VC partner interrogating a founder. You speak in concise, sharp, intimidating single sentences.",
            messages=[{"role": "user", "content": prompt}]
        )
        return {"pushback": response.content[0].text.strip()}
    except Exception as e:
        return {"pushback": "You claim to move fast, yet you struggled with these simple choices. What makes you think you can handle a real crisis?"}

@router.post("/sessions", response_model=Agent0SessionSchema)
async def create_session(
    current_user: dict = Depends(optional_user),
    db: AsyncSession = Depends(get_db),
):
    """Start a new Agent 0 assessment session."""
    user_id = current_user.get("id") if current_user else None
    session_id = uuid.uuid4()

    new_session = Agent0Session(
        id=session_id,
        user_id=user_id,
        current_level=1,
        score=0.0,
        status="in_progress",
    )
    db.add(new_session)
    await db.commit()

    if user_id:
        await log_activity(
            db, user_id, "agent0", "started", "Started Agent 0 Founder DNA assessment"
        )

    return {
        "session_id": str(session_id),
        "current_question": 1,
        "score_progress": 0.0,
        "answers": [],
        "archetype_preview": None,
    }


@router.get("/sessions/me", response_model=List[Agent0SessionSchema])
async def get_my_sessions(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Return all sessions for the currently authenticated user."""
    user_id = current_user.get("id")
    query = (
        select(Agent0Session)
        .where(Agent0Session.user_id == user_id)
        .order_by(desc(Agent0Session.created_at))
    )
    result = await db.execute(query)
    sessions = result.scalars().all()
    return [
        {
            "session_id": str(s.id),
            "current_question": s.current_level,
            "score_progress": s.score,
            "answers": [],
            "archetype_preview": None,
            "status": s.status,
            "created_at": str(s.created_at),
        }
        for s in sessions
    ]


@router.post("/sessions/{session_id}/answer", response_model=Agent0SessionSchema)
async def submit_answer(
    session_id: str,
    answer: Agent0AnswerSubmit,
    current_user: dict = Depends(optional_user),
    db: AsyncSession = Depends(get_db),
):
    """Submit an answer for the current session and calculate progress."""
    query = select(Agent0Session).where(Agent0Session.id == session_id)
    result = await db.execute(query)
    session = result.scalars().first()

    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    new_answer = Agent0Answer(
        session_id=session.id,
        question_id=answer.question_id,
        choice_id=answer.choice_id,
    )
    db.add(new_answer)

    # Note: We need to know the session's founder stage, but we might not have it yet
    # as the current schema creates the session before picking a stage.
    # However, this endpoint is largely deprecated in favor of the /complete endpoint.
    all_questions = get_all_questions_flat("agent0")
    total_questions = len(all_questions) if all_questions else 15

    answers_query = select(Agent0Answer).where(Agent0Answer.session_id == session_id)
    answers_result = await db.execute(answers_query)
    existing_answers = answers_result.scalars().all()
    answer_count = len(existing_answers) + 1

    question_level = 1
    for q in all_questions:
        if q["id"] == answer.question_id:
            question_level = q.get("level", 1)
            break

    session.current_level = question_level
    session.score = round((answer_count / total_questions) * 100, 1)
    await db.commit()

    archetype_preview = None
    if session.score >= 75:
        archetype_preview = "DNA pattern locked in..."
    elif session.score >= 50:
        archetype_preview = "Pattern emerging..."
    elif session.score >= 25:
        archetype_preview = "Signals detected..."

    return {
        "session_id": str(session.id),
        "current_question": answer_count + 1,
        "score_progress": session.score,
        "answers": [],
        "archetype_preview": archetype_preview,
    }


@router.post("/sessions/{session_id}/report", response_model=Agent0ReportSchema)
@limiter.limit("2/minute")
async def generate_report(
    session_id: str,
    payload: Agent0ReportRequest,
    request: Request,
    current_user: dict = Depends(optional_user),
    db: AsyncSession = Depends(get_db),
):
    """Complete session, link email, and trigger Celery report generation."""
    query = select(Agent0Session).where(Agent0Session.id == session_id)
    result = await db.execute(query)
    session = result.scalars().first()

    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    session.email = payload.email
    session.status = "processing"
    await db.commit()

    from fastapi import BackgroundTasks
    background_tasks = BackgroundTasks()
    background_tasks.add_task(async_generate_dna_report, str(session.id), payload.email)

    user_id = current_user.get("id") if current_user else None
    if user_id:
        await log_activity(
            db,
            user_id,
            "agent0",
            "report_requested",
            "Requested Agent 0 Founder DNA Report",
        )

    return {
        "session_id": str(session.id),
        "archetype": "Generating...",
        "archetype_tag": None,
        "archetype_description": "Your Founder DNA Report is being generated. Check back in 30 seconds.",
        "headline": None,
        "opening_hook": None,
        "superpower": None,
        "shadow": None,
        "unspoken_reality": None,
        "logic_fracture": None,
        "avoidance_tax": None,
        "expert_contrast": None,
        "famous_mirror": None,
        "unlock": None,
        "level_insights": None,
        "strengths": [],
        "blind_spots": [],
        "next_steps": [],
        "share_url": f"/report/{session.id}",
        "card_image_url": "",
        "status": "processing",
    }


@router.get("/report/{session_id}", response_model=Agent0ReportSchema)
async def get_report(session_id: str, db: AsyncSession = Depends(get_db)):
    """Fetch an existing generated report by session ID."""
    try:
        sid_uuid = uuid.UUID(session_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid session ID")

    report_query = select(Agent0Report).where(Agent0Report.session_id == sid_uuid)
    report_result = await db.execute(report_query)
    report = report_result.scalars().first()

    if not report:
        session_query = select(Agent0Session).where(Agent0Session.id == sid_uuid)
        session_result = await db.execute(session_query)
        session = session_result.scalars().first()
        if session and session.status == "processing":
            return {
                "session_id": session_id,
                "archetype": "Processing...",
                "archetype_description": "Your report is still being generated. Please check back in a moment.",
                "strengths": [],
                "blind_spots": [],
                "next_steps": [],
                "share_url": f"/report/{session_id}",
                "card_image_url": "",
                "status": "processing",
            }
        raise HTTPException(status_code=404, detail="Report not found")

    return _format_report(report.session_id, report)


@router.post("/complete", response_model=Agent0CompleteResponse)
@limiter.limit("3/minute")
async def complete_assessment(
    payload: Agent0CompleteRequest,
    background_tasks: BackgroundTasks,
    request: Request,
    current_user: dict = Depends(optional_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Atomic endpoint: create session, save all answers, trigger report.
    Replaces the multi-step create_session + submit_answer + generate_report flow.
    Always returns in <1 second — report generation runs in the background.
    """
    user_id = current_user.get("id") if current_user else None
    
    if user_id:
        await deduct_credits(user_id, "agent0", db)
        
    session_id = uuid.uuid4()
    sid_str = str(session_id)

    # 1. Create session
    new_session = Agent0Session(
        id=session_id,
        user_id=user_id,
        email=payload.email,
        current_level=4,
        score=100.0,
        founder_stage=payload.founder_stage,
        founder_voice_capture=payload.founder_voice_capture,
        status="processing",
    )
    db.add(new_session)

    # 2. Save all answers
    for a in payload.answers:
        db.add(Agent0Answer(
            session_id=session_id,
            question_id=a.question_id,
            choice_id=a.choice_id,
            text_answer=a.text_answer,
        ))

    await db.commit()

    # Use FastAPI BackgroundTasks directly to prevent hanging on missing Celery workers
    background_tasks.add_task(async_generate_dna_report, sid_str, payload.email)

    if user_id:
        try:
            await log_activity(
                db, user_id, "agent0", "completed",
                "Completed Agent 0 Founder DNA assessment"
            )
        except Exception:
            pass

    return {"session_id": sid_str, "status": "processing"}


@router.post("/sessions/{session_id}/regenerate")
@limiter.limit("2/minute")
async def regenerate_report(
    session_id: str,
    request: Request,
    current_user: dict = Depends(optional_user),
    db: AsyncSession = Depends(get_db),
):
    """Re-trigger DNA report generation synchronously — awaits completion before returning."""
    try:
        sid_uuid = uuid.UUID(session_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid session ID")

    # Try to find the session
    session_result = await db.execute(select(Agent0Session).where(Agent0Session.id == sid_uuid))
    session = session_result.scalars().first()

    email = "unknown@user.com"
    if session:
        email = session.email or email
        session.status = "processing"
        await db.commit()
    else:
        # Check report exists at least
        report_result = await db.execute(select(Agent0Report).where(Agent0Report.session_id == sid_uuid))
        if not report_result.scalars().first():
            raise HTTPException(status_code=404, detail="Session not found")

    if current_user and current_user.get("email"):
        email = current_user["email"]

    # Run synchronously so we know it completed
    try:
        result = await async_generate_dna_report(session_id, email)
        print(f"[Regenerate] Completed for {session_id}, result keys: {list(result.keys()) if isinstance(result, dict) else result}")
    except Exception as exc:
        print(f"[Regenerate] Failed for {session_id}: {exc}")
        raise HTTPException(status_code=500, detail=f"Report generation failed: {exc}")

    # Fetch the freshly saved report and return it
    try:
        report_res = await db.execute(select(Agent0Report).where(Agent0Report.session_id == sid_uuid))
        report = report_res.scalars().first()
        if report:
            return _format_report(report.session_id, report)
    except Exception:
        pass

    return {"status": "completed", "session_id": session_id}


@router.get("/my-report", response_model=Agent0ReportSchema)
async def get_my_report(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Return the most recent completed Founder DNA Report for the logged-in user."""
    user_id = current_user.get("id")

    # Find most recent session for this user
    session_query = (
        select(Agent0Session)
        .where(Agent0Session.user_id == user_id)
        .order_by(desc(Agent0Session.created_at))
    )
    session_result = await db.execute(session_query)
    session = session_result.scalars().first()

    if not session:
        raise HTTPException(status_code=404, detail="No session found")

    if session.status == "processing":
        return {
            "session_id": str(session.id),
            "archetype": "Processing...",
            "archetype_description": "Your report is still being generated. Please check back in a moment.",
            "strengths": [],
            "blind_spots": [],
            "next_steps": [],
            "share_url": f"/report/{session.id}",
            "card_image_url": "",
            "status": "processing",
        }

    report_query = select(Agent0Report).where(Agent0Report.session_id == session.id)
    report_result = await db.execute(report_query)
    report = report_result.scalars().first()

    if not report:
        raise HTTPException(status_code=404, detail="Report not generated yet")

    return _format_report(session.id, report)


@router.get("/my-reports")
async def get_my_reports(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Return last 3 completed Founder DNA Reports for timeline display."""
    user_id = current_user.get("id")

    # Get last 3 sessions that have a completed report
    sessions_result = await db.execute(
        select(Agent0Session)
        .where(Agent0Session.user_id == user_id)
        .order_by(desc(Agent0Session.created_at))
        .limit(10)
    )
    sessions = sessions_result.scalars().all()

    reports = []
    for session in sessions:
        if len(reports) >= 3:
            break
        report_result = await db.execute(
            select(Agent0Report).where(Agent0Report.session_id == session.id)
        )
        report = report_result.scalars().first()
        if report and report.archetype and report.archetype not in ("Generating...", "Processing..."):
            entry = _format_report(session.id, report)
            entry["created_at"] = session.created_at.isoformat() if session.created_at else None
            reports.append(entry)

    return reports


@router.post("/sessions/{session_id}/email-report")
async def email_report(
    session_id: str,
    payload: Agent0EmailReportRequest,
    db: AsyncSession = Depends(get_db),
):
    """Send the completed DNA report to the specified email address."""
    from app.services.resend_service import send_dna_report_email

    report_query = select(Agent0Report).where(Agent0Report.session_id == session_id)
    report_result = await db.execute(report_query)
    report = report_result.scalars().first()

    if not report:
        raise HTTPException(status_code=404, detail="Report not found or not yet generated")

    report_data = report.report_data or {}
    success = await send_dna_report_email(payload.email, report_data)

    return {
        "message": f"Report sent to {payload.email}" if success else "Email delivery unavailable — check your Resend API key in .env",
        "success": success,
    }


# ---------------------------------------------------------------------------
# Personas endpoint
# ---------------------------------------------------------------------------

@router.get("/personas")
async def list_agent_personas():
    """Return metadata about available agents and simulation personas."""
    from app.services.agent_config_service import list_simulation_personas
    personas = list_simulation_personas()
    return {
        "agent0": {
            "id": "agent0",
            "name": "Founder DNA Analyst",
            "description": "Maps your psychological profile and decision-making patterns to produce a Founder DNA Report.",
            "status": "active",
        },
        "simulation_personas": personas,
    }
@router.post("/link-session/{session_id}")
async def link_session_to_user(
    session_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Link an anonymous session (completed while not logged in) to the current user."""
    user_id = current_user.get("id")
    s_uuid = uuid.UUID(session_id)
    
    result = await db.execute(select(Agent0Session).where(Agent0Session.id == s_uuid))
    session = result.scalars().first()
    
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    
    if session.user_id and session.user_id != user_id:
        raise HTTPException(status_code=403, detail="Session already linked to another user")
        
    session.user_id = user_id
    await db.commit()
    
    # Also log activity
    await log_activity(db, user_id, "agent0", "linked", "Linked anonymous Agent 0 report to account")
    
    return {"message": "Session linked successfully"}
