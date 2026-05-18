"""
Activity Logging Utility
Call log_activity() from any router to record a dashboard activity event.
"""
import uuid
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.platform import DashboardActivity


async def log_activity(
    db: AsyncSession,
    user_id: str,
    module: str,
    action: str,
    description: str,
) -> None:
    """
    Fire-and-forget helper to write a DashboardActivity row.
    Silently ignores errors so it never breaks the calling endpoint.
    """
    try:
        uid = uuid.UUID(user_id) if user_id else None
        if not uid:
            return
        entry = DashboardActivity(
            user_id=uid,
            module=module,
            action=action,
            description=description,
        )
        db.add(entry)
        await db.commit()
    except Exception:
        pass
