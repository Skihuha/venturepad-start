"""
Networking Events Router — Retrieve and manage networking events (Luma/mixers) for founders.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from typing import List, Optional
from uuid import UUID
from sqlalchemy import select
from app.database import AsyncSessionLocal
from app.auth import optional_user
from app.models.networking_event import NetworkingEvent

router = APIRouter()

# ── Pydantic Schemas ──────────────────────────────────────────────────────────
class NetworkingEventSchema(BaseModel):
    id: UUID
    title: str
    date_time: str
    location: str
    key_investors: Optional[str] = None
    link: str
    tips: Optional[str] = None
    category: str
    confirmed_attendees: Optional[str] = None
    is_active: bool

    class Config:
        from_attributes = True


class NetworkingEventCreateSchema(BaseModel):
    title: str
    date_time: str
    location: str
    key_investors: Optional[str] = None
    link: str
    tips: Optional[str] = None
    category: Optional[str] = "mixer"
    confirmed_attendees: Optional[str] = None
    is_active: Optional[bool] = True


@router.get("", response_model=List[NetworkingEventSchema])
async def get_networking_events():
    """Retrieve all active networking events, real ones sourced by cron_deals.py's event
    classification — no synthetic auto-seed fallback (that produced fixed, quickly-stale
    fabricated listings instead of real ones)."""
    async with AsyncSessionLocal() as db:
        result = await db.execute(
            select(NetworkingEvent)
            .where(NetworkingEvent.is_active == True)
            .order_by(NetworkingEvent.created_at.desc())
        )
        return result.scalars().all()


@router.post("", response_model=NetworkingEventSchema, status_code=status.HTTP_201_CREATED)
async def create_networking_event(
    data: NetworkingEventCreateSchema,
    current_user: dict = Depends(optional_user),
):
    """Add a new networking event. (Admin only)"""
    if not current_user or current_user.get("role") != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin privileges required to manage networking events.",
        )

    async with AsyncSessionLocal() as db:
        db_item = NetworkingEvent(
            title=data.title,
            date_time=data.date_time,
            location=data.location,
            key_investors=data.key_investors,
            link=data.link,
            tips=data.tips,
            category=data.category or "mixer",
            confirmed_attendees=data.confirmed_attendees,
            is_active=data.is_active if data.is_active is not None else True,
        )
        db.add(db_item)
        await db.commit()
        await db.refresh(db_item)
        return db_item


@router.put("/{id}", response_model=NetworkingEventSchema)
async def update_networking_event(
    id: UUID,
    data: NetworkingEventCreateSchema,
    current_user: dict = Depends(optional_user),
):
    """Update an existing networking event. (Admin only)"""
    if not current_user or current_user.get("role") != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin privileges required to manage networking events.",
        )

    async with AsyncSessionLocal() as db:
        result = await db.execute(select(NetworkingEvent).where(NetworkingEvent.id == id))
        db_item = result.scalar_one_or_none()

        if not db_item:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Networking event not found.",
            )

        db_item.title = data.title
        db_item.date_time = data.date_time
        db_item.location = data.location
        db_item.key_investors = data.key_investors
        db_item.link = data.link
        db_item.tips = data.tips
        db_item.confirmed_attendees = data.confirmed_attendees
        if data.category:
            db_item.category = data.category
        if data.is_active is not None:
            db_item.is_active = data.is_active

        await db.commit()
        await db.refresh(db_item)
        return db_item


@router.delete("/{id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_networking_event(
    id: UUID,
    current_user: dict = Depends(optional_user),
):
    """Delete a networking event. (Admin only)"""
    if not current_user or current_user.get("role") != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin privileges required to manage networking events.",
        )

    async with AsyncSessionLocal() as db:
        result = await db.execute(select(NetworkingEvent).where(NetworkingEvent.id == id))
        db_item = result.scalar_one_or_none()

        if not db_item:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Networking event not found.",
            )

        await db.delete(db_item)
        await db.commit()
        return None
