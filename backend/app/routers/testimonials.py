"""
Testimonial Router — Add, retrieve, edit and manage landing page testimonials.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, HttpUrl
from typing import List, Optional
from uuid import UUID
from sqlalchemy import select, update, delete
from app.database import AsyncSessionLocal
from app.auth import optional_user
from app.models.testimonial import Testimonial

router = APIRouter()

# ── Pydantic Schemas ──────────────────────────────────────────────────────────
class TestimonialSchema(BaseModel):
    id: UUID
    text: str
    image: Optional[str] = None
    name: str
    role: str
    is_active: bool

    class Config:
        from_attributes = True


class TestimonialCreateSchema(BaseModel):
    text: str
    image: Optional[str] = None
    name: str
    role: str
    is_active: Optional[bool] = True


# ── Seed Data (Realistic emerging market tech founders) ────────────────────────
DEFAULT_TESTIMONIALS = [
    {
        "name": "Briana Patton",
        "role": "Founder, PattonTech Series A",
        "text": "VenturePrep revolutionized our fundraising preparation. The mock investor simulation prepared us perfectly for harsh VC questions, leading to a closed $2.5M seed round.",
        "image": "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&q=80&w=200",
    },
    {
        "name": "Bilal Ahmed",
        "role": "CEO, Bilal Agritech",
        "text": "The cap table builder and financial calculators are incredibly accurate and completely free. Combined with the AI Deck Doctor, it's a must-have toolkit for raising venture backing.",
        "image": "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=200",
    },
    {
        "name": "Saman Malik",
        "role": "Co-Founder, Malik Logistics",
        "text": "Running the 7-minute Agent 0 assessment highlighted gaps in our market strategy we didn't even know existed. Pure strategic brilliance in under 10 minutes.",
        "image": "https://images.unsplash.com/photo-1580489944761-15a19d654956?auto=format&fit=crop&q=80&w=200",
    },
    {
        "name": "Omar Raza",
        "role": "Founder, Raza Finance",
        "text": "The investor matchmaker in the database found six relevant active VCs that weren't even on our radar. The CRM pipeline took care of outreach flawlessly.",
        "image": "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&q=80&w=200",
    },
    {
        "name": "Zainab Hussain",
        "role": "CTO, Zainab E-commerce",
        "text": "We saved thousands of dollars on expensive consulting services using VenturePrep. The AI agents are fast, precise, and venture-calibrated.",
        "image": "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=200",
    },
    {
        "name": "Aliza Khan",
        "role": "Operations, Aliza BioTech",
        "text": "The custom prompt library (DIY King) is a goldmine for outbound pitch crafting. Truly premium, institutional infrastructure.",
        "image": "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&q=80&w=200",
    },
    {
        "name": "Farhan Siddiqui",
        "role": "CEO, Siddiqui Logistics",
        "text": "Professionalism at its finest. No startup hype, just institutional rigor and raw intelligence that actual venture funds respect.",
        "image": "https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&q=80&w=200",
    },
    {
        "name": "Sana Sheikh",
        "role": "Founder, Sana Health",
        "text": "I loved the Solarized light theme for drafting out my pitch deck architecture! The Woven canvas backgrounds feel futuristic and premium.",
        "image": "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&q=80&w=200",
    },
    {
        "name": "Hassan Ali",
        "role": "E-commerce Lead, Ali Logistics",
        "text": "The pitch coach analyzed my audio and spotted crucial pause patterns and weak terms. The subsequent revision was approved by our advisors.",
        "image": "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=crop&q=80&w=200",
    },
]


# ── GET ALL (Public) ──────────────────────────────────────────────────────────
@router.get("", response_model=List[TestimonialSchema])
async def get_testimonials():
    """Retrieve all active testimonials. Auto-seeds default ones if DB is empty."""
    async with AsyncSessionLocal() as db:
        result = await db.execute(select(Testimonial).order_by(Testimonial.created_at.desc()))
        items = result.scalars().all()

        if not items:
            # Auto-seed
            for item in DEFAULT_TESTIMONIALS:
                db_item = Testimonial(
                    name=item["name"],
                    role=item["role"],
                    text=item["text"],
                    image=item["image"],
                    is_active=True,
                )
                db.add(db_item)
            await db.commit()
            
            # Refetch
            result = await db.execute(select(Testimonial).order_by(Testimonial.created_at.desc()))
            items = result.scalars().all()

        return items


# ── CREATE (Admin Only) ───────────────────────────────────────────────────────
@router.post("", response_model=TestimonialSchema, status_code=status.HTTP_201_CREATED)
async def create_testimonial(
    data: TestimonialCreateSchema,
    current_user: dict = Depends(optional_user),
):
    """Add a new testimonial. (Admin only)"""
    if not current_user or current_user.get("role") != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin privileges required to manage testimonials.",
        )

    async with AsyncSessionLocal() as db:
        db_item = Testimonial(
            text=data.text,
            image=data.image,
            name=data.name,
            role=data.role,
            is_active=data.is_active if data.is_active is not None else True,
        )
        db.add(db_item)
        await db.commit()
        await db.refresh(db_item)
        return db_item


# ── UPDATE (Admin Only) ───────────────────────────────────────────────────────
@router.put("/{id}", response_model=TestimonialSchema)
async def update_testimonial(
    id: UUID,
    data: TestimonialCreateSchema,
    current_user: dict = Depends(optional_user),
):
    """Update an existing testimonial. (Admin only)"""
    if not current_user or current_user.get("role") != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin privileges required to manage testimonials.",
        )

    async with AsyncSessionLocal() as db:
        result = await db.execute(select(Testimonial).where(Testimonial.id == id))
        db_item = result.scalar_one_or_none()

        if not db_item:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Testimonial not found.",
            )

        db_item.text = data.text
        db_item.image = data.image
        db_item.name = data.name
        db_item.role = data.role
        if data.is_active is not None:
            db_item.is_active = data.is_active

        await db.commit()
        await db.refresh(db_item)
        return db_item


# ── DELETE (Admin Only) ───────────────────────────────────────────────────────
@router.delete("/{id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_testimonial(
    id: UUID,
    current_user: dict = Depends(optional_user),
):
    """Delete a testimonial. (Admin only)"""
    if not current_user or current_user.get("role") != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin privileges required to manage testimonials.",
        )

    async with AsyncSessionLocal() as db:
        result = await db.execute(select(Testimonial).where(Testimonial.id == id))
        db_item = result.scalar_one_or_none()

        if not db_item:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Testimonial not found.",
            )

        await db.delete(db_item)
        await db.commit()
        return None
