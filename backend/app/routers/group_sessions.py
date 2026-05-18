"""
Group Sessions / Office Hours router.
Advisors create sessions; founders browse and register.
"""

import uuid
import logging
from typing import Optional, List
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import desc
from pydantic import BaseModel

from app.database import get_db
from app.auth import get_current_user, optional_user
from app.models.group_sessions import GroupSession, GroupSessionAttendee
from app.models.users import AdvisorProfile, FounderProfile
from app.services import notification_service

router = APIRouter()
logger = logging.getLogger(__name__)


# ── Schemas ────────────────────────────────────────────────────────────────────

class CreateSessionBody(BaseModel):
    title: str
    description: Optional[str] = None
    session_type: str = "office_hours"   # office_hours | workshop | ama | masterclass
    max_attendees: int = 10
    price_usd: float = 0.0
    scheduled_at: str   # ISO 8601 string
    duration_minutes: int = 60
    meeting_link: Optional[str] = None
    tags: List[str] = []


class UpdateSessionBody(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    scheduled_at: Optional[str] = None
    meeting_link: Optional[str] = None
    recording_url: Optional[str] = None
    status: Optional[str] = None


def _serialize_session(s: GroupSession, attendee_count: int = 0) -> dict:
    return {
        "id": str(s.id),
        "advisor_id": str(s.advisor_id),
        "title": s.title,
        "description": s.description or "",
        "session_type": s.session_type or "office_hours",
        "max_attendees": s.max_attendees or 10,
        "attendee_count": attendee_count,
        "price_usd": s.price_usd or 0.0,
        "scheduled_at": str(s.scheduled_at),
        "duration_minutes": s.duration_minutes or 60,
        "meeting_link": s.meeting_link,
        "recording_url": s.recording_url,
        "status": s.status or "scheduled",
        "tags": s.tags or [],
        "created_at": str(s.created_at),
    }


# ── Public endpoints ───────────────────────────────────────────────────────────

@router.get("")
async def list_sessions(
    session_type: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    current_user: Optional[dict] = Depends(optional_user),
):
    """List upcoming sessions (public). Excludes cancelled and past sessions."""
    now = datetime.now(timezone.utc)
    query = (
        select(GroupSession)
        .where(
            GroupSession.scheduled_at >= now,
            GroupSession.status.notin_(["cancelled"]),
        )
        .order_by(GroupSession.scheduled_at)
    )
    if session_type:
        query = query.where(GroupSession.session_type == session_type)

    result = await db.execute(query)
    sessions = result.scalars().all()

    # Get attendee counts
    output = []
    for s in sessions:
        count_result = await db.execute(
            select(GroupSessionAttendee).where(GroupSessionAttendee.session_id == s.id)
        )
        count = len(count_result.scalars().all())
        output.append(_serialize_session(s, count))

    return output


@router.get("/{session_id}")
async def get_session(
    session_id: str,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(GroupSession).where(GroupSession.id == session_id)
    )
    s = result.scalar_one_or_none()
    if not s:
        raise HTTPException(status_code=404, detail="Session not found")

    count_result = await db.execute(
        select(GroupSessionAttendee).where(GroupSessionAttendee.session_id == s.id)
    )
    count = len(count_result.scalars().all())
    return _serialize_session(s, count)


# ── Advisor endpoints ──────────────────────────────────────────────────────────

@router.post("", status_code=status.HTTP_201_CREATED)
async def create_session(
    body: CreateSessionBody,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Advisor creates a new session."""
    user_uuid = uuid.UUID(current_user["id"])
    advisor_result = await db.execute(
        select(AdvisorProfile).where(AdvisorProfile.user_id == user_uuid)
    )
    advisor = advisor_result.scalar_one_or_none()
    if not advisor:
        raise HTTPException(status_code=403, detail="Only advisors can create sessions")

    try:
        scheduled = datetime.fromisoformat(body.scheduled_at.replace("Z", "+00:00"))
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid scheduled_at format (use ISO 8601)")

    if scheduled <= datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="Session must be scheduled in the future")

    session = GroupSession(
        id=uuid.uuid4(),
        advisor_id=advisor.id,
        title=body.title,
        description=body.description,
        session_type=body.session_type,
        max_attendees=body.max_attendees,
        price_usd=body.price_usd,
        scheduled_at=scheduled,
        duration_minutes=body.duration_minutes,
        meeting_link=body.meeting_link,
        tags=body.tags,
        status="scheduled",
    )
    db.add(session)
    await db.commit()

    return _serialize_session(session, 0)


@router.patch("/{session_id}")
async def update_session(
    session_id: str,
    body: UpdateSessionBody,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Advisor updates their session (link, recording, cancel, etc.)."""
    user_uuid = uuid.UUID(current_user["id"])
    advisor_result = await db.execute(
        select(AdvisorProfile).where(AdvisorProfile.user_id == user_uuid)
    )
    advisor = advisor_result.scalar_one_or_none()
    if not advisor:
        raise HTTPException(status_code=403, detail="Only advisors can update sessions")

    result = await db.execute(select(GroupSession).where(GroupSession.id == session_id))
    session = result.scalar_one_or_none()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    if str(session.advisor_id) != str(advisor.id):
        raise HTTPException(status_code=403, detail="You can only update your own sessions")

    if body.title is not None:
        session.title = body.title
    if body.description is not None:
        session.description = body.description
    if body.scheduled_at is not None:
        try:
            session.scheduled_at = datetime.fromisoformat(body.scheduled_at.replace("Z", "+00:00"))
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid scheduled_at format")
    if body.meeting_link is not None:
        session.meeting_link = body.meeting_link
    if body.recording_url is not None:
        session.recording_url = body.recording_url
    if body.status is not None:
        allowed = ["scheduled", "live", "ended", "cancelled"]
        if body.status not in allowed:
            raise HTTPException(status_code=400, detail=f"Status must be one of: {allowed}")
        session.status = body.status

    await db.commit()
    return _serialize_session(session)


@router.get("/{session_id}/attendees")
async def list_attendees(
    session_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Advisor views who has registered for their session."""
    user_uuid = uuid.UUID(current_user["id"])
    advisor_result = await db.execute(
        select(AdvisorProfile).where(AdvisorProfile.user_id == user_uuid)
    )
    advisor = advisor_result.scalar_one_or_none()
    if not advisor:
        raise HTTPException(status_code=403, detail="Advisor only")

    result = await db.execute(select(GroupSession).where(GroupSession.id == session_id))
    session = result.scalar_one_or_none()
    if not session or str(session.advisor_id) != str(advisor.id):
        raise HTTPException(status_code=403, detail="Not your session")

    attendees_result = await db.execute(
        select(GroupSessionAttendee).where(GroupSessionAttendee.session_id == session_id)
    )
    attendees = attendees_result.scalars().all()

    output = []
    for a in attendees:
        fp_result = await db.execute(
            select(FounderProfile).where(FounderProfile.id == a.founder_id)
        )
        fp = fp_result.scalar_one_or_none()
        output.append({
            "id": str(a.id),
            "founder_id": str(a.founder_id),
            "full_name": fp.full_name if fp else "Unknown",
            "attended": a.attended,
            "joined_at": str(a.joined_at),
        })

    return output


# ── Founder endpoints ──────────────────────────────────────────────────────────

@router.post("/{session_id}/join", status_code=status.HTTP_201_CREATED)
async def join_session(
    session_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Founder registers for a group session."""
    user_uuid = uuid.UUID(current_user["id"])
    founder_result = await db.execute(
        select(FounderProfile).where(FounderProfile.user_id == user_uuid)
    )
    founder = founder_result.scalar_one_or_none()
    if not founder:
        raise HTTPException(status_code=403, detail="Only founders can join sessions")

    result = await db.execute(select(GroupSession).where(GroupSession.id == session_id))
    session = result.scalar_one_or_none()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    if session.status in ("cancelled", "ended"):
        raise HTTPException(status_code=400, detail="This session is no longer accepting registrations")

    # Check capacity
    count_result = await db.execute(
        select(GroupSessionAttendee).where(GroupSessionAttendee.session_id == session_id)
    )
    current_count = len(count_result.scalars().all())
    if current_count >= (session.max_attendees or 10):
        raise HTTPException(status_code=400, detail="Session is full")

    # Check for duplicate
    existing = await db.execute(
        select(GroupSessionAttendee).where(
            GroupSessionAttendee.session_id == session_id,
            GroupSessionAttendee.founder_id == founder.id,
        )
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="You have already registered for this session")

    attendee = GroupSessionAttendee(
        session_id=session.id,
        founder_id=founder.id,
    )
    db.add(attendee)

    # Notify advisor
    try:
        adv_result = await db.execute(
            select(AdvisorProfile).where(AdvisorProfile.id == session.advisor_id)
        )
        adv = adv_result.scalar_one_or_none()
        if adv:
            await notification_service.notify_session_joined(
                db, str(adv.user_id),
                founder.full_name or "A Founder",
                str(session.id),
                session.title,
            )
    except Exception as e:
        logger.warning(f"[Sessions] Notification failed: {e}")

    await db.commit()
    return {
        "message": "Successfully registered",
        "session_id": session_id,
        "meeting_link": session.meeting_link,
        "scheduled_at": str(session.scheduled_at),
    }


@router.get("/my/registrations")
async def my_registrations(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Founder sees sessions they've joined."""
    user_uuid = uuid.UUID(current_user["id"])
    founder_result = await db.execute(
        select(FounderProfile).where(FounderProfile.user_id == user_uuid)
    )
    founder = founder_result.scalar_one_or_none()
    if not founder:
        return []

    reg_result = await db.execute(
        select(GroupSessionAttendee).where(GroupSessionAttendee.founder_id == founder.id)
    )
    registrations = reg_result.scalars().all()

    output = []
    for reg in registrations:
        s_result = await db.execute(
            select(GroupSession).where(GroupSession.id == reg.session_id)
        )
        s = s_result.scalar_one_or_none()
        if s:
            output.append({
                **_serialize_session(s),
                "attended": reg.attended,
                "registered_at": str(reg.joined_at),
            })

    return output
