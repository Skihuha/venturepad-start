"""
Founder-facing failure capture, surfaced to admins under the "Errors" tab.

Deliberately opens its own short-lived session rather than reusing the
caller's — most call sites are inside an `except` block where the caller's
session may already be in a failed/rolled-back transaction state. This also
means logging can never raise back into the original failure path: any
problem writing the log is swallowed and only printed, since losing an error
log is far cheaper than turning a handled failure into an unhandled one.
"""
import logging
import uuid
from typing import Optional

from app.database import AsyncSessionLocal
from app.models.error_log import ErrorLog

logger = logging.getLogger(__name__)


async def log_founder_error(
    feature: str,
    message: str,
    user_id: Optional[str] = None,
    user_email: Optional[str] = None,
    detail: Optional[str] = None,
) -> None:
    try:
        async with AsyncSessionLocal() as db:
            db.add(ErrorLog(
                feature=feature,
                user_id=uuid.UUID(user_id) if user_id else None,
                user_email=user_email,
                message=str(message)[:2000],
                detail=str(detail)[:4000] if detail else None,
            ))
            await db.commit()
    except Exception as exc:
        logger.warning("Failed to write error log (feature=%s): %s", feature, exc)
