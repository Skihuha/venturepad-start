"""
Deck Studio Router
- Deck Doctor: upload PDF → Claude slide-by-slide review
- Deck Architect: guided questions → Claude generates slide deck → export PPTX
"""

import asyncio
import json
import os
import uuid
from types import SimpleNamespace
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, PlainTextResponse, StreamingResponse
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import desc
from sqlalchemy.orm.attributes import flag_modified

from app.auth import get_current_user
from app.database import get_db, AsyncSessionLocal
from app.models.decks import DeckAnalysis, DeckBuildSession, DeckUpload
from app.models.users import FounderProfile
from app.schemas.decks import (
    DeckAnalysisSchema,
    DeckBuildSessionSchema,
    DeckBuildStartRequest,
    DeckPollResponse,
    DeckUploadResponse,
    SlideActionRequest,
    SlideRewriteRequest,
)
from app.services.llm_service import llm_service
from app.tasks.deck_tasks import (
    async_analyse_deck,
    async_export_deck,
    async_generate_deck,
    build_partner_review_memo,
    export_deck_task,
    spawn_isolated_async,
)
from app.utils.activity import log_activity
from app.utils.prompt_loader import load_prompt
from app.routers.credits import deduct_credits
from app.utils.security import validate_file_security

router = APIRouter()

# ---------------------------------------------------------------------------
# Presenton (optional themed export — https://github.com/presenton/presenton)
# ---------------------------------------------------------------------------


@router.get("/presenton/options")
async def presenton_export_options():
    """Whether Presenton is configured + theme pack ids for Deck Architect export."""
    from app.config import settings

    base = (settings.PRESENTON_BASE_URL or "").strip()
    return {
        "enabled": bool(base),
        "packs": [
            {"id": "presenton_general", "label": "Presenton · General VC"},
            {"id": "presenton_modern", "label": "Presenton · Modern"},
            {"id": "presenton_swift", "label": "Presenton · Swift (demo-day)"},
        ],
        "docs_url": "https://github.com/presenton/presenton",
    }


UPLOADS_DIR = "uploads"
os.makedirs(UPLOADS_DIR, exist_ok=True)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

async def _get_or_create_founder(user_id: str, db: AsyncSession) -> FounderProfile:
    """Called on nearly every deck endpoint. founder_id is immutable once created, so
    it's cached for an hour — skips a ~1.7-1.8s round trip (see app/database.py) on
    every request after the first. Callers only ever read `.id` off the return value,
    so a cache hit returns a lightweight stand-in instead of a real FounderProfile."""
    try:
        user_uuid = uuid.UUID(user_id)
    except ValueError:
        raise HTTPException(status_code=401, detail="Unauthorized")

    from app.services.cache_service import cache
    cache_key = f"founder_id:{user_id}"
    cached_id = await cache.get(cache_key)
    if cached_id:
        return SimpleNamespace(id=uuid.UUID(cached_id))

    result = await db.execute(
        select(FounderProfile).where(FounderProfile.user_id == user_uuid)
    )
    founder = result.scalars().first()
    if not founder:
        new_id = uuid.uuid4()
        founder = FounderProfile(id=new_id, user_id=user_uuid, full_name="Founder")
        db.add(founder)
        await db.commit()
    await cache.set(cache_key, str(founder.id), ttl=3600)
    return founder


async def _get_owned_build_session(build_id: str, current_user: dict, db: AsyncSession) -> "DeckBuildSession":
    """Fetch a DeckBuildSession and verify the caller's founder profile owns it — a build_id
    leaking must not let another user read, rewrite, or export someone else's deck."""
    founder = await _get_or_create_founder(current_user.get("id"), db)
    result = await db.execute(
        select(DeckBuildSession).where(DeckBuildSession.id == build_id, DeckBuildSession.founder_id == founder.id)
    )
    session = result.scalars().first()
    if not session:
        raise HTTPException(status_code=404, detail="Build session not found")
    return session


def _format_analysis(deck_id: str, analysis: DeckAnalysis, total_slides: int | None = None) -> dict:
    slides = analysis.slides_data or []
    for s in slides:
        s.setdefault("thumbnail_url", "")
        s.setdefault("extracted_text", "")
        s.setdefault("layout_description", "")
        s.setdefault("suggested_rewrite", "")
        s.setdefault("fixes", [])
        for fix in s.get("fixes", []):
            fix.setdefault("resolved", False)

    analysis_data = analysis.analysis_data or {}
    deck_summary = analysis_data.get("deck_summary")
    score_history = analysis_data.get("score_history") or {}
    deck_spine = {}
    if isinstance(deck_summary, dict):
        deck_spine = deck_summary.get("deck_spine") or {}

    # total_slides lets the frontend render pending ghost pills for not-yet-analysed slides
    computed_total = total_slides or int(analysis_data.get("total", len(slides))) or len(slides)

    return {
        "deck_id": str(deck_id),
        "overall_score": float(analysis.overall_score or 0),
        "slides": slides,
        "total_slides": computed_total,
        "deck_summary": deck_summary,
        "deck_spine": deck_spine if isinstance(deck_spine, dict) else {},
        "score_history": score_history if isinstance(score_history, dict) else {},
        "version": analysis.version or 1,
        "analyzed_at": str(analysis.created_at),
    }


def _format_session(session: DeckBuildSession) -> dict:
    slides = session.slides or []
    for s in slides:
        s.setdefault("status", "draft")
        s.setdefault("content_draft", "")
        s.setdefault("title", f"Slide {s.get('slide_number', 1)}")
    meta = dict(getattr(session, "meta", None) or {})
    return {
        "id": str(session.id),
        "deck_mode": session.business_type.split(":")[0] if ":" in (session.business_type or "") else "light",
        "business_type": session.business_type.split(":", 1)[1] if ":" in (session.business_type or "") else (session.business_type or ""),
        "investor_type": session.investor_type or "",
        "slides": slides,
        "created_at": str(session.created_at),
        "status": session.status,
        "export_url": session.export_url,
        "meta": meta,
    }


# ---------------------------------------------------------------------------
# Deck Doctor — Upload & Review
# ---------------------------------------------------------------------------

@router.get("/", response_model=List[DeckUploadResponse])
async def list_my_decks(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List all pitch decks uploaded by the current user."""
    founder = await _get_or_create_founder(current_user.get("id"), db)
    result = await db.execute(
        select(DeckUpload)
        .where(DeckUpload.founder_id == founder.id)
        .order_by(desc(DeckUpload.created_at))
    )
    decks = result.scalars().all()
    return [
        {
            "id": str(d.id),
            "filename": d.original_filename or "deck.pdf",
            "status": d.status,
            "uploaded_at": str(d.created_at),
            "slide_count": d.slide_count or 0,
        }
        for d in decks
    ]


@router.post("/upload", response_model=DeckUploadResponse)
async def upload_deck(
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Upload a PDF pitch deck, save it to disk, and trigger analysis."""
    if not file.filename:
        raise HTTPException(status_code=400, detail="No file provided")

    await validate_file_security(file)

    # Read file bytes
    contents = await file.read()
    if len(contents) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")

    user_id = current_user.get("id")
    await deduct_credits(user_id, "deck_doctor", db)
    founder = await _get_or_create_founder(user_id, db)

    upload_id = uuid.uuid4()

    # Save file to uploads directory (fast local read for the analysis task
    # that runs moments later) and durably to Supabase Storage — local disk
    # is ephemeral on Render/most PaaS hosts and is wiped on every deploy;
    # storage is the source of truth that survives restarts.
    file_path = os.path.join(UPLOADS_DIR, f"{upload_id}.pdf")
    with open(file_path, "wb") as f:
        f.write(contents)
    from app.services import storage_service
    await storage_service.upload_bytes(f"decks/{upload_id}.pdf", contents, "application/pdf")

    new_upload = DeckUpload(
        id=upload_id,
        founder_id=founder.id,
        original_filename=file.filename,
        file_url=file_path,
        status="processing",
        slide_count=0,
    )
    db.add(new_upload)
    await db.commit()

    # Run analysis in an isolated thread (spawn_isolated_async) with its own asyncio loop.
    # Same pattern as deck build + export fallback — avoids uvicorn loop / pool conflicts.
    uid_str = str(upload_id)
    spawn_isolated_async(
        lambda: async_analyse_deck(uid_str),
        f"deck-doctor-{uid_str[:8]}",
    )

    try:
        await log_activity(db, user_id, "deck_studio", "uploaded", f"Uploaded deck: {file.filename}")
    except Exception:
        pass

    return {
        "id": str(upload_id),
        "filename": file.filename,
        "status": "processing",
        "uploaded_at": "",
        "slide_count": 0,
    }


@router.get("/poll/{deck_id}")
async def poll_deck_status(
    deck_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Poll for deck analysis.

    Returns one of four states:
      "processing"  — upload received, PDF being extracted, no slides yet
      "in_progress" — at least one slide done; returns partial analysis so the
                      frontend can show completed slides immediately
      "completed"   — all slides + final deck summary ready
      "failed"      — something went wrong
    """
    try:
        deck_uuid = uuid.UUID(deck_id)
    except (ValueError, AttributeError):
        raise HTTPException(status_code=400, detail="Invalid deck_id")

    founder = await _get_or_create_founder(current_user.get("id"), db)
    # Single outer-join instead of upload-then-analysis as two sequential queries —
    # this endpoint is POLLED repeatedly by the frontend, so the round-trip savings
    # compound fast (each round trip costs ~1.7-1.8s here, see app/database.py).
    row = (await db.execute(
        select(DeckUpload, DeckAnalysis)
        .outerjoin(DeckAnalysis, DeckAnalysis.deck_id == DeckUpload.id)
        .where(DeckUpload.id == deck_uuid, DeckUpload.founder_id == founder.id)
    )).first()
    if not row:
        raise HTTPException(status_code=404, detail="Deck not found")
    upload, analysis = row

    if upload.status == "failed":
        return {"deck_id": deck_id, "status": "failed", "analysis": None, "progress": None}

    # ── Upload still in progress ─────────────────────────────────────────────
    if upload.status in ("processing", "pending"):
        if not analysis or not analysis.slides_data:
            # No slides yet — still extracting PDF
            total = upload.slide_count or 0
            return {
                "deck_id": deck_id,
                "status": "processing",
                "analysis": None,
                "progress": {"slides_done": 0, "total": total} if total else None,
            }

        # At least one slide is done — return partial analysis so frontend can
        # immediately transition to the review screen
        meta = analysis.analysis_data or {}
        total = int(meta.get("total", upload.slide_count or len(analysis.slides_data)))
        done = len(analysis.slides_data)
        return {
            "deck_id": deck_id,
            "status": "in_progress",
            "analysis": _format_analysis(deck_id, analysis, total_slides=total),
            "progress": {"slides_done": done, "total": total},
        }

    # ── Completed ────────────────────────────────────────────────────────────
    if not analysis:
        # Race: status flipped before analysis was committed
        return {"deck_id": deck_id, "status": "processing", "analysis": None, "progress": None}

    meta = analysis.analysis_data or {}
    total = int(meta.get("total", len(analysis.slides_data)))
    return {
        "deck_id": deck_id,
        "status": "completed",
        "analysis": _format_analysis(deck_id, analysis, total_slides=total),
        "progress": None,
    }


@router.get("/poll/{deck_id}/stream")
async def stream_deck_status(
    deck_id: str,
    current_user: dict = Depends(get_current_user),
):
    """SSE alternative to /poll/{deck_id}. Unlike voice/video's single push at
    the end, deck analysis arrives slide-by-slide -- this pushes an event
    every time the completed-slide count changes (not just once), matching
    the frontend's existing progressive reveal instead of collapsing it to
    one final push. Same 3s interval, same ~5-minute (100-attempt) budget as
    the setInterval/setTimeout(300_000) pair it replaces.
    """
    try:
        deck_uuid = uuid.UUID(deck_id)
    except (ValueError, AttributeError):
        raise HTTPException(status_code=400, detail="Invalid deck_id")

    user_id = current_user.get("id")

    async def event_generator():
        last_slides_done = -1
        for attempt in range(100):
            async with AsyncSessionLocal() as db:
                founder = await _get_or_create_founder(user_id, db)
                row = (await db.execute(
                    select(DeckUpload, DeckAnalysis)
                    .outerjoin(DeckAnalysis, DeckAnalysis.deck_id == DeckUpload.id)
                    .where(DeckUpload.id == deck_uuid, DeckUpload.founder_id == founder.id)
                )).first()
                if not row:
                    yield f"event: error\ndata: {json.dumps({'detail': 'Deck not found'})}\n\n"
                    return
                upload, analysis = row

                if upload.status == "failed":
                    yield f"event: error\ndata: {json.dumps({'detail': 'Analysis failed'})}\n\n"
                    return

                if upload.status in ("processing", "pending"):
                    if not analysis or not analysis.slides_data:
                        await asyncio.sleep(3)
                        continue
                    meta = analysis.analysis_data or {}
                    total = int(meta.get("total", upload.slide_count or len(analysis.slides_data)))
                    done = len(analysis.slides_data)
                    if done != last_slides_done:
                        last_slides_done = done
                        payload = {
                            "deck_id": deck_id,
                            "status": "in_progress",
                            "analysis": _format_analysis(deck_id, analysis, total_slides=total),
                            "progress": {"slides_done": done, "total": total},
                        }
                        yield f"data: {json.dumps(payload)}\n\n"
                    await asyncio.sleep(3)
                    continue

                # ── Completed ──────────────────────────────────────────────
                if not analysis:
                    await asyncio.sleep(3)
                    continue
                meta = analysis.analysis_data or {}
                total = int(meta.get("total", len(analysis.slides_data)))
                payload = {
                    "deck_id": deck_id,
                    "status": "completed",
                    "analysis": _format_analysis(deck_id, analysis, total_slides=total),
                    "progress": None,
                }
                yield f"data: {json.dumps(payload)}\n\n"
                return
        yield f"event: timeout\ndata: {json.dumps({'detail': 'Still working'})}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/analysis/{deck_id}/partner-memo")
async def download_partner_memo(
    deck_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Accelerator-friendly markdown memo from the latest Deck Doctor analysis."""
    try:
        deck_uuid = uuid.UUID(deck_id)
    except (ValueError, AttributeError):
        raise HTTPException(status_code=400, detail="Invalid deck_id")

    founder = await _get_or_create_founder(current_user.get("id"), db)
    row = (await db.execute(
        select(DeckUpload, DeckAnalysis)
        .outerjoin(DeckAnalysis, DeckAnalysis.deck_id == DeckUpload.id)
        .where(DeckUpload.id == deck_uuid, DeckUpload.founder_id == founder.id)
    )).first()
    if not row:
        raise HTTPException(status_code=404, detail="Completed analysis not found")
    upload, analysis = row
    if upload.status != "completed":
        raise HTTPException(status_code=404, detail="Completed analysis not found")
    if not analysis:
        raise HTTPException(status_code=404, detail="Analysis not found")

    slides = analysis.slides_data or []
    ds = (analysis.analysis_data or {}).get("deck_summary")
    memo = build_partner_review_memo(
        upload.original_filename or "deck.pdf",
        ds if isinstance(ds, dict) else None,
        slides,
    )
    return PlainTextResponse(
        memo,
        media_type="text/markdown; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="partner-memo-{deck_id[:8]}.md"'
        },
    )


@router.get("/analysis/{deck_id}")
async def get_deck_analysis(
    deck_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get the completed AI analysis for a deck."""
    try:
        deck_uuid = uuid.UUID(deck_id)
    except (ValueError, AttributeError):
        raise HTTPException(status_code=400, detail="Invalid deck_id")

    founder = await _get_or_create_founder(current_user.get("id"), db)

    row = (await db.execute(
        select(DeckUpload, DeckAnalysis)
        .outerjoin(DeckAnalysis, DeckAnalysis.deck_id == DeckUpload.id)
        .where(DeckUpload.id == deck_uuid, DeckUpload.founder_id == founder.id)
    )).first()
    if not row:
        raise HTTPException(status_code=404, detail="Deck not found")
    upload, analysis = row

    if upload.status == "processing":
        raise HTTPException(status_code=202, detail="Analysis still in progress")

    if not analysis:
        raise HTTPException(status_code=404, detail="Analysis not found")

    return _format_analysis(deck_id, analysis)


@router.post("/slides/{deck_id}/slide/{slide_number}/rewrite")
async def rewrite_review_slide(
    deck_id: str,
    slide_number: int,
    payload: SlideRewriteRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Ask Claude to rewrite a specific slide from a reviewed deck."""
    try:
        deck_uuid = uuid.UUID(deck_id)
    except (ValueError, AttributeError):
        raise HTTPException(status_code=400, detail="Invalid deck_id")

    founder = await _get_or_create_founder(current_user.get("id"), db)

    analysis_result = await db.execute(
        select(DeckAnalysis).where(DeckAnalysis.deck_id == deck_uuid, DeckAnalysis.founder_id == founder.id)
    )
    analysis = analysis_result.scalars().first()
    if not analysis:
        raise HTTPException(status_code=404, detail="Analysis not found")

    slides = list(analysis.slides_data or [])
    idx = next((i for i, s in enumerate(slides) if s.get("slide_number") == slide_number), -1)
    if idx == -1:
        raise HTTPException(status_code=404, detail="Slide not found")

    slide = slides[idx]
    context = (
        f"Slide {slide_number}: {slide.get('slide_title', '')}\n"
        f"Current reaction: {slide.get('reaction', '')}\n"
        f"Issues:\n" + "\n".join(
            f"- {f.get('description', '')}" for f in slide.get("fixes", [])
        )
    )

    system_prompt = (
        "You are a world-class pitch deck consultant. "
        "Rewrite the content for this slide based on the feedback and instructions. "
        "Return ONLY the improved slide text — headline first, then bullet points. "
        "Be specific, evidence-based, and investor-grade."
    )

    new_content = await llm_service.generate_chat_response(
        [{"role": "user", "content": f"Original slide:\n{context}\n\nInstructions: {payload.instructions}"}],
        system_prompt=system_prompt,
        model="claude-sonnet-4-5",
        temperature=0.5,
    )

    # Mark fixes as resolved
    for fix in slides[idx].get("fixes", []):
        fix["resolved"] = True
    slides[idx]["reaction"] = f"Rewritten per your instructions. {slides[idx].get('reaction', '')}"
    slides[idx]["rewritten_content"] = new_content.strip()

    analysis.slides_data = slides
    await db.commit()

    return {"slide_number": slide_number, "rewritten_content": new_content.strip(), "slide": slides[idx]}


@router.patch("/slides/{deck_id}/slide/{slide_number}/fix/{fix_id}")
async def toggle_fix(
    deck_id: str,
    slide_number: int,
    fix_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Toggle a fix as resolved/unresolved."""
    try:
        deck_uuid = uuid.UUID(deck_id)
    except (ValueError, AttributeError):
        raise HTTPException(status_code=400, detail="Invalid deck_id")

    founder = await _get_or_create_founder(current_user.get("id"), db)

    analysis_result = await db.execute(
        select(DeckAnalysis).where(DeckAnalysis.deck_id == deck_uuid, DeckAnalysis.founder_id == founder.id)
    )
    analysis = analysis_result.scalars().first()
    if not analysis:
        raise HTTPException(status_code=404, detail="Analysis not found")

    slides = list(analysis.slides_data or [])
    for slide in slides:
        if slide.get("slide_number") == slide_number:
            for fix in slide.get("fixes", []):
                if fix.get("id") == fix_id:
                    fix["resolved"] = not fix.get("resolved", False)
                    break
            break

    analysis.slides_data = slides
    await db.commit()
    return {"ok": True}


@router.delete("/{deck_id}")
async def delete_deck(
    deck_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    try:
        deck_uuid = uuid.UUID(deck_id)
    except (ValueError, AttributeError):
        raise HTTPException(status_code=400, detail="Invalid deck_id")

    founder = await _get_or_create_founder(current_user.get("id"), db)
    result = await db.execute(
        select(DeckUpload).where(
            (DeckUpload.id == deck_uuid) & (DeckUpload.founder_id == founder.id)
        )
    )
    deck = result.scalars().first()
    if not deck:
        raise HTTPException(status_code=404, detail="Deck not found")

    slide_count = deck.slide_count or 0
    await db.delete(deck)
    await db.commit()

    # Clean up the durable copies too, not just the DB row — otherwise storage
    # accumulates orphaned PDFs/thumbnails forever.
    from app.services import storage_service
    await storage_service.delete_object(f"decks/{deck_id}.pdf")
    for slide_num in range(1, slide_count + 1):
        await storage_service.delete_object(f"deck-thumbs/{deck_id}/slide_{slide_num}.png")

    return {"message": "Deck deleted"}


# ---------------------------------------------------------------------------
# Slide Thumbnails  (no auth — UUID is unguessable)
# ---------------------------------------------------------------------------

@router.get("/thumbnail/{deck_id}/{slide_num}")
async def get_slide_thumbnail(deck_id: str, slide_num: int):
    """
    Serve a rendered slide thumbnail PNG.
    No authentication required — the deck UUID is cryptographically unguessable.
    """
    try:
        uuid.UUID(deck_id)           # validate format only — no DB query needed
    except (ValueError, AttributeError):
        raise HTTPException(status_code=400, detail="Invalid deck_id")

    # Derive thumbnail path from the upload path convention
    pdf_path = os.path.join(UPLOADS_DIR, f"{deck_id}.pdf")
    upload_base = os.path.splitext(pdf_path)[0]
    thumb_path = os.path.join(f"{upload_base}_thumbs", f"slide_{slide_num}.png")

    if not os.path.exists(thumb_path):
        # Self-heal from durable storage — local disk doesn't survive a
        # redeploy/restart, but Supabase Storage does.
        from app.services import storage_service
        healed = await storage_service.ensure_local_copy(thumb_path, f"deck-thumbs/{deck_id}/slide_{slide_num}.png")
        if not healed:
            raise HTTPException(status_code=404, detail="Thumbnail not available — re-upload the deck")

    return FileResponse(
        thumb_path,
        media_type="image/png",
        headers={"Cache-Control": "public, max-age=86400"},   # cache 24 h
    )


# ---------------------------------------------------------------------------
# Deck Architect — Build
# ---------------------------------------------------------------------------

@router.post("/build/start", response_model=DeckBuildSessionSchema)
async def start_deck_build(
    payload: DeckBuildStartRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Start an AI-guided deck build session.

    Returns immediately with status='generating' and an empty slides list.
    Claude runs in a background thread -- poll GET /build/{id} until
    status changes to 'reviewing' (success) or 'failed' (error).
    """
    user_id = current_user.get("id")
    await deduct_credits(user_id, "deck_architect", db)
    founder = await _get_or_create_founder(user_id, db)

    build_id = uuid.uuid4()
    # Store deck_mode alongside business_type without a schema change
    stored_type = f"{payload.deck_mode}:{payload.business_type}"

    new_session = DeckBuildSession(
        id=build_id,
        founder_id=founder.id,
        business_type=stored_type,
        investor_type=payload.investor_type,
        status="generating",
        slides=[],
    )
    db.add(new_session)
    await db.commit()

    try:
        await log_activity(
            db, user_id, "deck_studio", "build_started",
            f"Started {payload.deck_mode} deck build: {payload.business_type}",
        )
    except Exception:
        pass

    # Snapshot payload so the background thread captures current values
    payload_dict = payload.model_dump()

    bid = str(build_id)
    spawn_isolated_async(
        lambda: async_generate_deck(bid, payload_dict),
        f"deck-build-{bid[:8]}",
    )

    return _format_session(new_session)


@router.get("/build/", response_model=List[DeckBuildSessionSchema])
async def list_deck_builds(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    founder = await _get_or_create_founder(current_user.get("id"), db)
    result = await db.execute(
        select(DeckBuildSession)
        .where(DeckBuildSession.founder_id == founder.id)
        .order_by(desc(DeckBuildSession.created_at))
    )
    return [_format_session(s) for s in result.scalars().all()]


@router.get("/build/{build_id}", response_model=DeckBuildSessionSchema)
async def get_deck_build(
    build_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    session = await _get_owned_build_session(build_id, current_user, db)
    return _format_session(session)


@router.post("/build/{build_id}/slides/{slide_number}/action")
async def handle_slide_action(
    build_id: str,
    slide_number: int,
    request: SlideActionRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Accept, reject, or rewrite a slide in a build session."""
    session = await _get_owned_build_session(build_id, current_user, db)

    slides = list(session.slides or [])
    idx = next((i for i, s in enumerate(slides) if s.get("slide_number") == slide_number), -1)
    if idx == -1:
        raise HTTPException(status_code=404, detail="Slide not found")

    if request.action == "accept":
        slides[idx]["status"] = "accepted"

    elif request.action == "reject":
        slides[idx]["status"] = "rejected"

    elif request.action == "rewrite":
        slide = slides[idx]
        current_content = (
            f"Title: {slide.get('title', '')}\n"
            f"Headline: {slide.get('headline', '')}\n"
            f"Bullets: {json.dumps(slide.get('bullets', []))}"
        )
        try:
            rewrite_system = load_prompt("deck_architect_rewrite.txt")
        except Exception:
            rewrite_system = (
                "You are a pitch deck expert. Rewrite this slide to be more specific, "
                "compelling, and investor-grade. Return the rewritten slide as JSON with "
                "fields: title, headline, bullets[], visual_direction."
            )

        new_text = await llm_service.generate_chat_response(
            [{
                "role": "user",
                "content": (
                    f"Slide to rewrite:\n{current_content}\n\n"
                    f"Instructions: {request.instructions or 'Make it sharper, more specific, and more compelling'}\n\n"
                    "Return JSON: {\"title\": \"...\", \"headline\": \"...\", \"bullets\": [\"...\"]}"
                ),
            }],
            system_prompt=rewrite_system,
            model="claude-sonnet-4-5",
            temperature=0.5,
        )

        # Try to parse JSON response
        try:
            clean = new_text.strip()
            if "```json" in clean:
                clean = clean.split("```json")[1].split("```")[0].strip()
            elif "```" in clean:
                clean = clean.split("```")[1].split("```")[0].strip()
            rewritten = json.loads(clean)
            slides[idx]["title"] = rewritten.get("title", slides[idx]["title"])
            slides[idx]["headline"] = rewritten.get("headline", "")
            slides[idx]["bullets"] = rewritten.get("bullets", [])
            diag = str(rewritten.get("diagnostic", "")).strip()
            if diag:
                slides[idx]["quality_check"] = diag[:800]
            vd = str(rewritten.get("visual_direction", "")).strip()
            if vd:
                slides[idx]["visual_direction"] = vd[:800]
            bullets_text = "\n".join(f"• {b}" for b in slides[idx]["bullets"])
            slides[idx]["content_draft"] = f"{slides[idx]['headline']}\n\n{bullets_text}".strip()
        except Exception:
            # Fall back to raw text
            slides[idx]["content_draft"] = new_text.strip()

        slides[idx]["status"] = "draft"

    session.slides = slides
    await db.commit()
    return slides[idx]


@router.post("/build/{build_id}/export")
async def export_deck(
    build_id: str,
    theme: str = Query("ventureprep"),
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Trigger PPTX export. Celery if available; otherwise isolated async thread."""
    session = await _get_owned_build_session(build_id, current_user, db)

    allowed = (
        "ventureprep",
        "midnight",
        "minimal",
        "presenton_general",
        "presenton_modern",
        "presenton_swift",
    )
    t = theme if theme in allowed else "ventureprep"
    meta = dict(session.meta or {})
    meta["export_theme"] = t
    session.meta = meta
    flag_modified(session, "meta")
    await db.commit()

    sid = str(session.id)
    spawn_isolated_async(
        lambda: async_export_deck(sid),
        f"export-{build_id[:8]}",
    )

    return {"message": "Export started", "session_id": build_id, "status": "exporting", "theme": t}


@router.get("/build/{build_id}/export-status")
async def get_export_status(
    build_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Poll for PPTX export completion."""
    session = await _get_owned_build_session(build_id, current_user, db)
    meta = dict(getattr(session, "meta", None) or {})
    return {
        "status": session.status,
        "export_url": session.export_url,
        "ready": session.status == "exported",
        "presenton_export_error": meta.get("presenton_export_error"),
        "export_engine": meta.get("export_engine"),
    }


@router.get("/build/{build_id}/download")
async def download_deck(
    build_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Download the exported PPTX."""
    session = await _get_owned_build_session(build_id, current_user, db)
    if not session.export_url:
        raise HTTPException(status_code=404, detail="Export not ready — trigger export first")

    file_path = session.export_url.lstrip("/")
    if not os.path.exists(file_path):
        from app.services import storage_service
        healed = await storage_service.ensure_local_copy(file_path, f"deck-exports/{build_id}.pptx")
        if not healed:
            raise HTTPException(status_code=404, detail="Export file not found — try exporting again")

    return FileResponse(
        file_path,
        media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
        filename=f"deck_{build_id[:8]}.pptx",
    )
