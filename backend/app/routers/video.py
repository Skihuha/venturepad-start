import asyncio
import json
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, BackgroundTasks
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from app.database import get_db, AsyncSessionLocal
from app.auth import get_current_user
from app.models.users import FounderProfile
from app.models.sessions import VideoSession
from app.schemas.sessions import VideoSessionSchema
from app.tasks.report_tasks import generate_video_report_task, async_generate_video_report
from sqlalchemy.future import select
from pydantic import BaseModel
from typing import Optional
import uuid
from app.routers.credits import deduct_credits

router = APIRouter()


async def _get_owned_video_session(session_id: str, current_user: dict, db: AsyncSession) -> VideoSession:
    """Fetch a VideoSession and verify the caller's founder profile owns it — a session_id
    leaking must not let another user read or overwrite someone else's pitch transcript/report.

    Single JOIN instead of session-then-founder as two sequential queries — each DB round
    trip here costs ~1.7-1.8s in this environment (see app/database.py)."""
    user_id = current_user.get("id")
    row = (await db.execute(
        select(VideoSession, FounderProfile)
        .join(FounderProfile, FounderProfile.id == VideoSession.founder_id)
        .where(VideoSession.id == session_id, FounderProfile.user_id == user_id)
    )).first()
    if not row:
        raise HTTPException(status_code=404, detail="Session not found")
    return row[0]


@router.post("/start", response_model=VideoSessionSchema)
async def start_video_session(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Initialize a video analysis session."""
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
    session = VideoSession(id=session_id, founder_id=founder.id, status="active")
    db.add(session)
    await db.commit()

    return {"id": str(session_id), "status": session.status, "duration_seconds": 0, "report": None}


@router.post("/upload")
async def upload_video_file(
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
):
    """Accept video upload. Returns file URL for reference."""
    return {
        "message": "Video uploaded successfully",
        "file_url": f"local://{file.filename}",
        "transcript": "",
    }


class VideoPitchContextRequest(BaseModel):
    session_id: str
    startup_name: Optional[str] = None
    sector: Optional[str] = None
    stage: Optional[str] = None
    target_raise_usd: Optional[str] = None
    traction_summary: Optional[str] = None
    investor_persona: Optional[str] = None
    hardest_objection: Optional[str] = None
    feedback_tone: Optional[str] = "balanced"
    has_slides: Optional[bool] = False
    main_message: Optional[str] = None


@router.post("/context")
async def save_video_context(
    body: VideoPitchContextRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Save pre-analysis context to the video session."""
    session = await _get_owned_video_session(body.session_id, current_user, db)

    session.pitch_context = {
        "startup_name": body.startup_name,
        "sector": body.sector,
        "stage": body.stage,
        "target_raise_usd": body.target_raise_usd,
        "traction_summary": body.traction_summary,
        "investor_persona": body.investor_persona,
        "hardest_objection": body.hardest_objection,
        "feedback_tone": body.feedback_tone,
        "has_slides": body.has_slides,
        "main_message": body.main_message,
    }
    from sqlalchemy.orm.attributes import flag_modified
    flag_modified(session, "pitch_context")
    await db.commit()
    return {"message": "Context saved", "session_id": body.session_id}


class EndVideoRequest(BaseModel):
    video_url: str
    duration_seconds: float
    transcript: Optional[str] = None
    provider: str = "gemini"  # "gemini" | "claude" | "openai"


@router.post("/{session_id}/end")
async def end_video_session(
    session_id: str,
    request: EndVideoRequest,
    background_tasks: BackgroundTasks,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    session = await _get_owned_video_session(session_id, current_user, db)
    user_id = current_user.get("id")
    await deduct_credits(user_id, "video", db)

    session.status = "processing"
    await db.commit()

    transcript = request.transcript or f"No transcript available. Video pitch recorded for {round(request.duration_seconds)}s — please review the delivery and presence metrics."

    # Always respond immediately — run analysis in background
    background_tasks.add_task(async_generate_video_report, str(session.id), transcript, request.provider)

    return {"message": "Video analysis started", "provider": request.provider}


@router.get("/{session_id}/report", response_model=VideoSessionSchema)
async def get_video_report(
    session_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    session = await _get_owned_video_session(session_id, current_user, db)

    return {
        "id": str(session.id),
        "status": session.status,
        "duration_seconds": 0,
        "report": session.dimensions_score if session.dimensions_score else None,
        "deep_analysis": session.deep_analysis if session.deep_analysis else None,
    }


@router.get("/{session_id}/stream")
async def stream_video_report(
    session_id: str,
    current_user: dict = Depends(get_current_user),
):
    """SSE alternative to /report -- see stream_voice_report in voice.py for
    the full rationale (same 3s/60-attempt budget, same fresh-session-per-
    iteration pattern to avoid holding a pool connection for the whole wait,
    same header-based-auth-only reasoning for not using raw EventSource)."""
    user_id = current_user.get("id")

    async def event_generator():
        for attempt in range(60):
            async with AsyncSessionLocal() as db:
                row = (await db.execute(
                    select(VideoSession, FounderProfile)
                    .join(FounderProfile, FounderProfile.id == VideoSession.founder_id)
                    .where(VideoSession.id == session_id, FounderProfile.user_id == user_id)
                )).first()
            if not row:
                yield f"event: error\ndata: {json.dumps({'detail': 'Session not found'})}\n\n"
                return
            session = row[0]
            if session.status == "completed" and session.deep_analysis:
                payload = {
                    "id": str(session.id),
                    "status": session.status,
                    "report": session.dimensions_score if session.dimensions_score else None,
                    "deep_analysis": session.deep_analysis,
                }
                yield f"data: {json.dumps(payload)}\n\n"
                return
            await asyncio.sleep(3)
        yield f"event: timeout\ndata: {json.dumps({'detail': 'Still processing'})}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
