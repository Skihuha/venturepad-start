from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import update, desc
from typing import List

from app.database import get_db
from app.auth import get_current_user
from app.models.notifications import Notification
from app.schemas.notifications import NotificationSchema, NotificationMarkRead

router = APIRouter()

@router.get("/", response_model=List[NotificationSchema])
async def get_notifications(
    limit: int = 20,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get recent notifications for the user."""
    user_id = current_user.get("id")
    
    query = select(Notification).where(Notification.user_id == user_id).order_by(desc(Notification.created_at)).limit(limit)
    result = await db.execute(query)
    notifications = result.scalars().all()
    
    return [
        {
            "id": str(n.id),
            "type": n.type,
            "title": n.title,
            "message": n.message,
            "read": n.read,
            "created_at": str(n.created_at),
            "action_url": n.link
        }
        for n in notifications
    ]

@router.put("/{notification_id}/read", response_model=NotificationSchema)
async def mark_notification_read(
    notification_id: str,
    payload: NotificationMarkRead,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Mark a specific notification as read or unread."""
    user_id = current_user.get("id")
    
    query = select(Notification).where(
        (Notification.id == notification_id) & 
        (Notification.user_id == user_id)
    )
    result = await db.execute(query)
    n = result.scalars().first()
    
    if not n:
        raise HTTPException(status_code=404, detail="Notification not found")
        
    n.read = payload.read
    await db.commit()
    
    return {
        "id": str(n.id),
        "type": n.type,
        "title": n.title,
        "message": n.message,
        "read": n.read,
        "created_at": str(n.created_at),
        "action_url": n.link
    }

@router.put("/read-all")
async def mark_all_read(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Mark all notifications as read for the current user."""
    user_id = current_user.get("id")
    
    query = update(Notification).where(Notification.user_id == user_id).values(read=True)
    await db.execute(query)
    await db.commit()
    
    return {"message": "All notifications marked as read"}
