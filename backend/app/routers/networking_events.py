"""
Networking Events Router — Retrieve and manage networking events (Luma/mixers) for founders.
"""

from datetime import date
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
    event_date: Optional[date] = None
    event_end_date: Optional[date] = None
    registration_deadline: Optional[date] = None
    description: Optional[str] = None
    venue: Optional[str] = None
    is_virtual: bool = False
    organizer: Optional[str] = None
    speakers: list = []
    price_display: Optional[str] = None
    source_platform: Optional[str] = None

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
    event_date: Optional[date] = None
    event_end_date: Optional[date] = None
    registration_deadline: Optional[date] = None
    description: Optional[str] = None
    venue: Optional[str] = None
    is_virtual: Optional[bool] = False
    organizer: Optional[str] = None
    speakers: Optional[list] = None
    price_display: Optional[str] = None
    source_platform: Optional[str] = None


@router.get("", response_model=List[NetworkingEventSchema])
async def get_networking_events():
    """Retrieve all active networking events, ranked by days-to-event (soonest first).
    Requires a real event_date -- there's no "rolling basis" concept for a one-off
    event, so a row with no confirmed date can't be trusted not to have already
    passed. Legacy pre-Firecrawl rows (free-text date_time, no structured date) are
    excluded until re-enriched; every row the current pipeline promotes always has
    a real event_date, so this only affects the old thin-schema backlog."""
    async with AsyncSessionLocal() as db:
        today = date.today()
        result = await db.execute(
            select(NetworkingEvent)
            .where(NetworkingEvent.is_active == True, NetworkingEvent.event_date >= today)
            .order_by(NetworkingEvent.event_date.asc())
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
            event_date=data.event_date,
            event_end_date=data.event_end_date,
            registration_deadline=data.registration_deadline,
            description=data.description,
            venue=data.venue,
            is_virtual=data.is_virtual or False,
            organizer=data.organizer,
            speakers=data.speakers or [],
            price_display=data.price_display,
            source_platform=data.source_platform,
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
        if data.event_date is not None:
            db_item.event_date = data.event_date
        if data.event_end_date is not None:
            db_item.event_end_date = data.event_end_date
        if data.registration_deadline is not None:
            db_item.registration_deadline = data.registration_deadline
        if data.description is not None:
            db_item.description = data.description
        if data.venue is not None:
            db_item.venue = data.venue
        if data.is_virtual is not None:
            db_item.is_virtual = data.is_virtual
        if data.organizer is not None:
            db_item.organizer = data.organizer
        if data.speakers is not None:
            db_item.speakers = data.speakers
        if data.price_display is not None:
            db_item.price_display = data.price_display
        if data.source_platform is not None:
            db_item.source_platform = data.source_platform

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
