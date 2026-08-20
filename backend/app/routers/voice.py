import asyncio
import json
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, BackgroundTasks
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
import uuid
from typing import Optional, List
from pydantic import BaseModel

from app.database import get_db, AsyncSessionLocal
from app.auth import get_current_user
from app.models.sessions import VoiceSession, SavedPitchScript
from app.models.users import FounderProfile
from app.schemas.sessions import VoiceSessionSchema
from app.services.stt_service import stt_service
from app.utils.security import enforce_max_size
from app.tasks.report_tasks import generate_voice_report_task, async_generate_voice_report
from app.routers.credits import deduct_credits

router = APIRouter()


async def _get_owned_voice_session(session_id: str, current_user: dict, db: AsyncSession) -> VoiceSession:
    """Fetch a VoiceSession and verify the caller's founder profile owns it — a session_id
    leaking must not let another user read or overwrite someone else's pitch transcript/report.

    Single JOIN instead of session-then-founder as two sequential queries — each DB round
    trip here costs ~1.7-1.8s in this environment (see app/database.py)."""
    user_id = current_user.get("id")
    row = (await db.execute(
        select(VoiceSession, FounderProfile)
        .join(FounderProfile, FounderProfile.id == VoiceSession.founder_id)
        .where(VoiceSession.id == session_id, FounderProfile.user_id == user_id)
    )).first()
    if not row:
        raise HTTPException(status_code=404, detail="Session not found")
    return row[0]


@router.post("/start", response_model=VoiceSessionSchema)
async def start_voice_session(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Initialize a voice analysis session."""
    user_id = current_user.get("id")
    result = await db.execute(select(FounderProfile).where(FounderProfile.user_id == user_id))
    founder = result.scalars().first()

    if not founder:
        user_uuid = uuid.UUID(user_id) if user_id else None
        if user_uuid:
            founder_id = uuid.uuid4()
            founder = FounderProfile(id=founder_id, user_id=user_uuid, full_name="Founder")
            db.add(founder)
        else:
            raise HTTPException(status_code=401, detail="Unauthorized")

    # One commit covering both the founder auto-create (if needed) and the new
    # session, instead of two — each round trip costs ~1.7-1.8s here (see
    # app/database.py).
    session_id = uuid.uuid4()
    session = VoiceSession(id=session_id, founder_id=founder.id, status="active")
    db.add(session)
    await db.commit()

    return {"id": str(session_id), "status": session.status, "duration_seconds": 0, "hints": [], "report": None}


@router.post("/upload")
async def upload_voice_audio(
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
):
    """Transcribe an uploaded voice file via Whisper."""
    audio_bytes = await file.read()
    enforce_max_size(audio_bytes)
    transcript = await stt_service.transcribe_audio(audio_bytes, file.filename)
    return {"message": "Audio processed successfully", "transcript": transcript}


class PitchContextRequest(BaseModel):
    session_id: str
    startup_name: Optional[str] = None
    sector: Optional[str] = None
    stage: Optional[str] = None
    target_raise_usd: Optional[str] = None
    traction_summary: Optional[str] = None
    investor_persona: Optional[str] = None
    pitch_duration_target: Optional[str] = None
    hardest_objection: Optional[str] = None
    feedback_tone: Optional[str] = "balanced"


@router.post("/context")
async def save_voice_context(
    body: PitchContextRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Save pre-analysis context to the session for use in deep analysis."""
    session = await _get_owned_voice_session(body.session_id, current_user, db)

    session.pitch_context = {
        "startup_name": body.startup_name,
        "sector": body.sector,
        "stage": body.stage,
        "target_raise_usd": body.target_raise_usd,
        "traction_summary": body.traction_summary,
        "investor_persona": body.investor_persona,
        "pitch_duration_target": body.pitch_duration_target,
        "hardest_objection": body.hardest_objection,
        "feedback_tone": body.feedback_tone,
    }
    from sqlalchemy.orm.attributes import flag_modified
    flag_modified(session, "pitch_context")
    await db.commit()
    return {"message": "Context saved", "session_id": body.session_id}


class EndVoiceRequest(BaseModel):
    transcript: Optional[str] = None
    duration_seconds: float
    provider: str = "claude"  # "claude" | "gemini" | "openai"


@router.post("/{session_id}/end")
async def end_voice_session(
    session_id: str,
    request: EndVoiceRequest,
    background_tasks: BackgroundTasks,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    session = await _get_owned_voice_session(session_id, current_user, db)
    user_id = current_user.get("id")
    await deduct_credits(user_id, "voice", db)

    transcript = request.transcript or f"No transcript available. Brief pitch recorded for {round(request.duration_seconds)}s — please review the duration-based scores."

    # Store transcript for later retrieval in report
    ctx = session.pitch_context or {}
    ctx["transcript"] = transcript
    session.pitch_context = ctx
    from sqlalchemy.orm.attributes import flag_modified
    flag_modified(session, "pitch_context")
    session.status = "processing"
    await db.commit()

    # Always respond immediately — run analysis in background
    background_tasks.add_task(
        async_generate_voice_report, str(session.id), transcript, request.duration_seconds, request.provider
    )

    return {"message": "Voice analysis started", "provider": request.provider}


@router.get("/{session_id}/report", response_model=VoiceSessionSchema)
async def get_voice_report(
    session_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    session = await _get_owned_voice_session(session_id, current_user, db)

    ctx = session.pitch_context or {}
    deep = session.deep_analysis or {}
    return {
        "id": str(session.id),
        "status": session.status,
        "duration_seconds": 0,
        "hints": [],
        "report": session.dimensions_score if session.dimensions_score else None,
        "deep_analysis": session.deep_analysis if session.deep_analysis else None,
        "transcript": ctx.get("transcript"),
        "filler_instances": deep.get("filler_instances", []),
    }


@router.get("/{session_id}/stream")
async def stream_voice_report(
    session_id: str,
    current_user: dict = Depends(get_current_user),
):
    """SSE alternative to /report -- pushes one event when the report is ready
    instead of the client re-polling every 3s. Same 3s-interval / 60-attempt
    (180s) budget as the polling loop it replaces, so the give-up behavior is
    unchanged; the frontend still falls back to polling if the stream errors.

    Uses a fresh short-lived DB session per iteration (not the request-scoped
    Depends(get_db)) so this doesn't hold one pool connection open for the
    entire 3-minute wait -- same connection-acquisition pattern the old
    client-side polling had, just moved server-side.

    EventSource can't send custom headers, so this can't use the app's usual
    Authorization-header auth -- current_user is still resolved from the
    header for the initial request (fetch-based streaming, not a raw
    EventSource, is what the frontend uses here) rather than accepting a
    token query param, which would leak into server access logs.
    """
    user_id = current_user.get("id")

    async def event_generator():
        for attempt in range(60):
            async with AsyncSessionLocal() as db:
                row = (await db.execute(
                    select(VoiceSession, FounderProfile)
                    .join(FounderProfile, FounderProfile.id == VoiceSession.founder_id)
                    .where(VoiceSession.id == session_id, FounderProfile.user_id == user_id)
                )).first()
            if not row:
                yield f"event: error\ndata: {json.dumps({'detail': 'Session not found'})}\n\n"
                return
            session = row[0]
            if session.status == "completed" and session.deep_analysis:
                ctx = session.pitch_context or {}
                deep = session.deep_analysis or {}
                payload = {
                    "id": str(session.id),
                    "status": session.status,
                    "report": session.dimensions_score if session.dimensions_score else None,
                    "deep_analysis": session.deep_analysis,
                    "transcript": ctx.get("transcript"),
                    "filler_instances": deep.get("filler_instances", []),
                }
                yield f"data: {json.dumps(payload)}\n\n"
                return
            await asyncio.sleep(3)
        yield f"event: timeout\ndata: {json.dumps({'detail': 'Taking longer than expected'})}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/sessions")
async def get_voice_sessions(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Return last 10 completed voice sessions for history and trend display."""
    user_id = current_user.get("id")
    result = await db.execute(
        select(VoiceSession)
        .join(FounderProfile, FounderProfile.id == VoiceSession.founder_id)
        .where(FounderProfile.user_id == user_id)
        .where(VoiceSession.status == "completed")
        .order_by(VoiceSession.created_at.desc())
        .limit(10)
    )
    sessions_list = result.scalars().all()
    return [
        {
            "id": str(s.id),
            "overall_score": float(s.overall_score) if s.overall_score else None,
            "created_at": s.created_at.isoformat() if s.created_at else None,
            "pacing": (s.dimensions_score or {}).get("pacing"),
            "filler_words": (s.dimensions_score or {}).get("filler_words"),
            "clarity": (s.dimensions_score or {}).get("clarity"),
            "energy": (s.dimensions_score or {}).get("energy"),
        }
        for s in sessions_list
    ]


# ── Saved Scripts ─────────────────────────────────────────────────────────────

class SaveScriptRequest(BaseModel):
    name: str
    startup_name: Optional[str] = None
    sector: Optional[str] = None
    stage: Optional[str] = None
    target_raise_usd: Optional[str] = None
    traction_summary: Optional[str] = None
    investor_persona: Optional[str] = None
    hardest_objection: Optional[str] = None
    feedback_tone: Optional[str] = "balanced"


def _serialize_script(s: SavedPitchScript) -> dict:
    return {
        "id": str(s.id),
        "name": s.name,
        "startup_name": s.startup_name,
        "sector": s.sector,
        "stage": s.stage,
        "target_raise_usd": s.target_raise_usd,
        "traction_summary": s.traction_summary,
        "investor_persona": s.investor_persona,
        "hardest_objection": s.hardest_objection,
        "feedback_tone": s.feedback_tone,
        "created_at": s.created_at.isoformat() if s.created_at else None,
    }


@router.post("/scripts")
async def save_pitch_script(
    body: SaveScriptRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Save a named pitch context preset."""
    script = SavedPitchScript(
        user_id=uuid.UUID(current_user.get("id")),
        name=body.name,
        startup_name=body.startup_name,
        sector=body.sector,
        stage=body.stage,
        target_raise_usd=body.target_raise_usd,
        traction_summary=body.traction_summary,
        investor_persona=body.investor_persona,
        hardest_objection=body.hardest_objection,
        feedback_tone=body.feedback_tone,
    )
    db.add(script)
    await db.commit()
    await db.refresh(script)
    return _serialize_script(script)


@router.get("/scripts")
async def list_pitch_scripts(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List all saved pitch context presets."""
    result = await db.execute(
        select(SavedPitchScript)
        .where(SavedPitchScript.user_id == uuid.UUID(current_user.get("id")))
        .order_by(SavedPitchScript.created_at.desc())
    )
    return [_serialize_script(s) for s in result.scalars().all()]
