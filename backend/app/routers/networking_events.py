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


# ── Seed Data (Realistic emerging market tech networking events) ──────────────
DEFAULT_EVENTS = [
    {
        "title": "Nairobi Codex AI Hackathon & Networking",
        "date_time": "June 12, 2026, 6:00 PM EAT",
        "location": "Codex Hub, Westlands, Nairobi, Kenya",
        "key_investors": "Antler East Africa, Savannah Fund, Google for Startups Africa",
        "link": "https://lu.ma/nairobi-codex-ai-2026",
        "category": "pitch",
        "confirmed_attendees": "Dr. Angela Mwangi (AI Research Lead), Sarah Chen (Novastar Ventures), Chidi Okafor (CTO, Codex Labs)",
        "tips": "East Africa's premier generative AI startup hackathon. Pitch your custom agent pipelines directly to Antler partners near the front presentation desk right after demoday pitches wrap up!"
    },
    {
        "title": "Claude Developer Circle Meetup (Nairobi)",
        "date_time": "June 28, 2026, 5:30 PM EAT",
        "location": "Nairobi Garage, Kilimani, Nairobi, Kenya",
        "key_investors": "Novastar Ventures, Chandaria Capital, TLcom Capital East Africa",
        "link": "https://lu.ma/nairobi-claude-meetup-2026",
        "category": "mixer",
        "confirmed_attendees": "Jared Omondi (Anthropic Dev Community Lead), Emma Mwangi (CEO, AgriLink), Peter Ndolo (Advisor)",
        "tips": "Focuses on production deployment of LLM systems. Standard VCs will be listening to developers explaining real-world unit margins. Arrive early to get seats near the speaker lounge."
    },
    {
        "title": "Kampala Tech Mixer & Boardgames (Founder Game Night)",
        "date_time": "July 10, 2026, 6:00 PM EAT",
        "location": "Outbox Hub, Kampala, Uganda",
        "key_investors": "Savannah Fund, Outbox Kampala, Chandaria Capital",
        "link": "https://lu.ma/kampala-founder-games",
        "category": "mixer",
        "confirmed_attendees": "Moses Katende (Outbox Ventures), Brenda Birungi (Principal, Heva Fund), Grace Karungi (Antler East Africa)",
        "tips": "Founder-loved board game night! Casual environment. Talk to the Outbox partners over a game of Catan; they love founders who display high strategic intelligence and structured game reasoning."
    },
    {
        "title": "Kigali Norrsken House Pitch Mixer",
        "date_time": "July 05, 2026, 3:00 PM CAT",
        "location": "Norrsken House Kigali, Rwanda",
        "key_investors": "Rwanda Innovation Fund, Angaza Capital, Norrsken House Kigali",
        "link": "https://lu.ma/kigali-norrsken-pitch",
        "category": "demo-day",
        "confirmed_attendees": "Paul Ndiaye (CEO, SwiftPay Kigali), Grace Karungi (Antler East Africa), Emma Mwangi (CEO, AgriLink)",
        "tips": "Kigali's most active regional ecosystem. Prepare a digital QR code for your deck. VCs here collaborate extensively across the East African Community (EAC) corridor."
    },
    {
        "title": "Nairobi Silicon Savannah Rooftop Social",
        "date_time": "June 15, 2026, 7:00 PM EAT",
        "location": "The Alchemist Bar Rooftop, Westlands, Nairobi, Kenya",
        "key_investors": "Savannah Fund, Novastar Ventures, Antler East Africa",
        "link": "https://lu.ma/nairobi-silicon-savannah",
        "category": "mixer",
        "confirmed_attendees": "Davis Kamau (Angels Hub), Sarah Chen (Principal, Novastar), Brenda Birungi (Heva Fund)",
        "tips": "Relaxed rooftop gathering for founders and VCs. Partners usually stand near the mocktail lounge. Perfect opportunity for dynamic founders to network informally without presentation slides."
    },
    {
        "title": "Dar es Salaam Silicon Dar Social",
        "date_time": "August 02, 2026, 5:30 PM EAT",
        "location": "Sahara Ventures Hub, Dar es Salaam, Tanzania",
        "key_investors": "Savannah Fund, Sahara Sparks, Chandaria Capital",
        "link": "https://lu.ma/dar-silicon-social",
        "category": "panel",
        "confirmed_attendees": "Salma Omar (CEO, Kilimo Tech), David Tarimo (Sahara Ventures), Moses Katende (Outbox Ventures)",
        "tips": "Tanzanian market entry and expansion panel. VCs look for agricultural tech and mobile-money integrations. Pitch your Tanzanian branch as a gateway to the SADC region."
    }
]


@router.get("", response_model=List[NetworkingEventSchema])
async def get_networking_events():
    """Retrieve all active networking events. Auto-seeds default ones if DB is empty."""
    async with AsyncSessionLocal() as db:
        result = await db.execute(select(NetworkingEvent).order_by(NetworkingEvent.created_at.desc()))
        items = result.scalars().all()

        if not items:
            # Auto-seed
            for item in DEFAULT_EVENTS:
                db_item = NetworkingEvent(
                    title=item["title"],
                    date_time=item["date_time"],
                    location=item["location"],
                    key_investors=item["key_investors"],
                    link=item["link"],
                    tips=item["tips"],
                    category=item["category"],
                    confirmed_attendees=item["confirmed_attendees"],
                    is_active=True,
                )
                db.add(db_item)
            await db.commit()
            
            # Refetch
            result = await db.execute(select(NetworkingEvent).order_by(NetworkingEvent.created_at.desc()))
            items = result.scalars().all()

        return items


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
