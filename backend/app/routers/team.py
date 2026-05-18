from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from pydantic import BaseModel
from typing import Optional, List
import uuid

from app.database import get_db
from app.auth import get_current_user
from app.models.users import FounderProfile, TeamMember

router = APIRouter()


class TeamMemberCreate(BaseModel):
    full_name: str
    role: str
    bio: Optional[str] = None
    key_win: Optional[str] = None
    linkedin_url: Optional[str] = None


class TeamMemberUpdate(BaseModel):
    full_name: Optional[str] = None
    role: Optional[str] = None
    bio: Optional[str] = None
    key_win: Optional[str] = None
    linkedin_url: Optional[str] = None
    order_index: Optional[int] = None


class ReorderItem(BaseModel):
    id: str
    order_index: int


async def _get_founder(user_id: str, db: AsyncSession) -> FounderProfile:
    result = await db.execute(select(FounderProfile).where(FounderProfile.user_id == user_id))
    founder = result.scalars().first()
    if not founder:
        raise HTTPException(status_code=404, detail="Founder profile not found")
    return founder


@router.get("")
async def list_team_members(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List all team members for the current founder."""
    founder = await _get_founder(current_user.get("id"), db)
    result = await db.execute(
        select(TeamMember)
        .where(TeamMember.founder_id == founder.id)
        .order_by(TeamMember.order_index)
    )
    members = result.scalars().all()
    return [
        {
            "id": str(m.id),
            "full_name": m.full_name,
            "role": m.role,
            "bio": m.bio,
            "key_win": m.key_win,
            "linkedin_url": m.linkedin_url,
            "order_index": m.order_index,
            "created_at": m.created_at.isoformat() if m.created_at else None,
        }
        for m in members
    ]


@router.post("")
async def create_team_member(
    body: TeamMemberCreate,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Create a new team member."""
    founder = await _get_founder(current_user.get("id"), db)

    # Get current max order_index
    result = await db.execute(
        select(TeamMember)
        .where(TeamMember.founder_id == founder.id)
        .order_by(TeamMember.order_index.desc())
    )
    existing = result.scalars().first()
    next_order = (existing.order_index + 1) if existing else 0

    member = TeamMember(
        id=uuid.uuid4(),
        founder_id=founder.id,
        full_name=body.full_name,
        role=body.role,
        bio=body.bio,
        key_win=body.key_win,
        linkedin_url=body.linkedin_url,
        order_index=next_order,
    )
    db.add(member)
    await db.commit()
    await db.refresh(member)

    return {
        "id": str(member.id),
        "full_name": member.full_name,
        "role": member.role,
        "bio": member.bio,
        "key_win": member.key_win,
        "linkedin_url": member.linkedin_url,
        "order_index": member.order_index,
        "created_at": member.created_at.isoformat() if member.created_at else None,
    }


@router.put("/{member_id}")
async def update_team_member(
    member_id: str,
    body: TeamMemberUpdate,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update a team member."""
    founder = await _get_founder(current_user.get("id"), db)
    result = await db.execute(
        select(TeamMember).where(
            TeamMember.id == member_id,
            TeamMember.founder_id == founder.id,
        )
    )
    member = result.scalars().first()
    if not member:
        raise HTTPException(status_code=404, detail="Team member not found")

    if body.full_name is not None:
        member.full_name = body.full_name
    if body.role is not None:
        member.role = body.role
    if body.bio is not None:
        member.bio = body.bio
    if body.key_win is not None:
        member.key_win = body.key_win
    if body.linkedin_url is not None:
        member.linkedin_url = body.linkedin_url
    if body.order_index is not None:
        member.order_index = body.order_index

    await db.commit()
    return {
        "id": str(member.id),
        "full_name": member.full_name,
        "role": member.role,
        "bio": member.bio,
        "key_win": member.key_win,
        "linkedin_url": member.linkedin_url,
        "order_index": member.order_index,
    }


@router.delete("/{member_id}")
async def delete_team_member(
    member_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Delete a team member."""
    founder = await _get_founder(current_user.get("id"), db)
    result = await db.execute(
        select(TeamMember).where(
            TeamMember.id == member_id,
            TeamMember.founder_id == founder.id,
        )
    )
    member = result.scalars().first()
    if not member:
        raise HTTPException(status_code=404, detail="Team member not found")

    await db.delete(member)
    await db.commit()
    return {"message": "Team member deleted"}


@router.put("/reorder/batch")
async def reorder_team_members(
    items: List[ReorderItem],
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Reorder team members by updating their order_index values."""
    founder = await _get_founder(current_user.get("id"), db)

    for item in items:
        result = await db.execute(
            select(TeamMember).where(
                TeamMember.id == item.id,
                TeamMember.founder_id == founder.id,
            )
        )
        member = result.scalars().first()
        if member:
            member.order_index = item.order_index

    await db.commit()
    return {"message": "Reorder complete"}
