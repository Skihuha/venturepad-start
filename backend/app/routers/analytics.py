from fastapi import APIRouter, Depends, Request, Header
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update
from app.database import get_db
from app.models.analytics import UserSession, PageVisit
from app.auth import optional_user
from app.models.users import User
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timezone

router = APIRouter(tags=["Analytics"])

class TrackPage(BaseModel):
    session_token: str
    path: str
    title: str
    referrer: Optional[str] = None
    entry_page: Optional[str] = None

@router.post("/track")
async def track_page(
    data: TrackPage,
    request: Request,
    user: Optional[dict] = Depends(optional_user),
    db: AsyncSession = Depends(get_db)
):
    # Try to find existing session
    res = await db.execute(select(UserSession).where(UserSession.session_token == data.session_token))
    sess = res.scalar_one_or_none()

    if not sess:
        # Create new session
        now = datetime.now(timezone.utc)
        sess = UserSession(
            user_id=user.get("id") if user else None,
            session_token=data.session_token,
            ip_address=request.client.host if request.client else "unknown",
            user_agent=request.headers.get("user-agent", "unknown"),
            referrer=data.referrer,
            entry_page=data.entry_page or data.path,
            created_at=now,
            last_activity=now
        )
        db.add(sess)
        await db.flush()
    else:
        # Update existing session
        if user and not sess.user_id:
            sess.user_id = user.get("id")
        
        # Calculate duration
        prev_activity = sess.last_activity
        now = datetime.now(timezone.utc)
        
        if prev_activity:
            # Ensure awareness for comparison
            if prev_activity.tzinfo is None:
                prev_activity = prev_activity.replace(tzinfo=timezone.utc)
            
            diff = (now - prev_activity).total_seconds()
            if 0 < diff < 1800: # 30 min session timeout
                sess.duration_seconds += diff
        
        sess.last_activity = now
        sess.is_bounce = False # Visited 2nd page


    # Log the visit
    visit = PageVisit(
        session_id=sess.id,
        path=data.path,
        title=data.title
    )
    db.add(visit)
    await db.commit()
    return {"status": "ok"}
