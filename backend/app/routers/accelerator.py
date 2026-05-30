import uuid
import time
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.future import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import func, update

from app.database import get_db
from app.auth import get_current_user, require_cohort_admin, require_cohort_mentor
from app.models.accelerator import Organization, Cohort, CohortMember
from app.models.users import User, FounderProfile
from app.models.group_sessions import GroupSession, GroupSessionAttendee
from app.config import settings

from jose import jwt, JWTError

router = APIRouter()

# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------

class InviteGenerateRequest(BaseModel):
    cohort_id: str
    email: str
    role: str = "founder"  # founder, mentor, partner
    expires_in_hours: int = 48


class InviteAcceptRequest(BaseModel):
    token: str


class GroupSessionCreateRequest(BaseModel):
    title: str
    description: Optional[str] = None
    session_type: str = "workshop"  # workshop, office_hours, masterclass, ama
    max_attendees: int = 30
    scheduled_at: str  # ISO timestamp
    duration_minutes: int = 60
    meeting_link: Optional[str] = None
    bound_agent_id: Optional[str] = None


# ---------------------------------------------------------------------------
# Concurrency-Safe Transaction Ledger Helper
# ---------------------------------------------------------------------------

async def debit_cohort_credits_safe(
    user_id: uuid.UUID,
    cohort_id: uuid.UUID,
    cost: int,
    feature_label: str,
    db: AsyncSession
) -> bool:
    """
    Debits credits from the accelerator's organization pool in a thread-safe, locked transaction.
    Uses SELECT FOR UPDATE on the target Organization row to prevent race conditions.
    """
    from app.models.credits import CreditTransaction
    
    # 1. Fetch Cohort and Organization ID
    cohort_res = await db.execute(select(Cohort).where(Cohort.id == cohort_id))
    cohort = cohort_res.scalar_one_or_none()
    if not cohort:
        return False
        
    org_id = cohort.organization_id

    # 2. Acquire exclusive write lock on the target Organization row
    stmt = select(Organization).where(Organization.id == org_id).with_for_update()
    res = await db.execute(stmt)
    org = res.scalar_one_or_none()
    
    if not org:
        return False

    # 3. Assert central pool has sufficient balance
    if org.credit_pool < cost:
        return False

    # 4. Fetch the member to verify credit ceilings
    stmt_member = select(CohortMember).where(
        CohortMember.cohort_id == cohort_id,
        CohortMember.user_id == user_id
    )
    member_res = await db.execute(stmt_member)
    member = member_res.scalar_one_or_none()
    
    if not member:
        return False

    # 5. Assert founder has not exceeded their cap ceiling
    if member.credits_consumed + cost > org.credit_limit_per_founder:
        return False

    # 6. Apply atomic debit
    org.credit_pool -= cost
    member.credits_consumed += cost

    # 7. Log standard double-entry transaction
    db.add(CreditTransaction(
        user_id=user_id,
        amount=-cost,
        transaction_type="DEBIT",
        description=f"Cohort central pool allocation: {feature_label}"
    ))

    await db.commit()
    return True


# ---------------------------------------------------------------------------
# Invitation Routes (L3/Admin Only)
# ---------------------------------------------------------------------------

@router.post("/invite/generate")
async def generate_invite_token(
    request: InviteGenerateRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Generates a secure, cryptographically signed invite URL token for cohort onboarding.
    Can be run by super_admins or cohort_admins.
    """
    # 1. Assert role permissions
    u_uuid = uuid.UUID(current_user["id"])
    c_uuid = uuid.UUID(request.cohort_id)

    # Check if they are a partner/admin in the target cohort
    stmt = select(CohortMember).where(
        CohortMember.cohort_id == c_uuid,
        CohortMember.user_id == u_uuid,
        CohortMember.role.in_(["partner", "admin"])
    )
    res = await db.execute(stmt)
    is_authorized = res.scalars().first() is not None or current_user.get("role") == "admin"

    if not is_authorized:
        raise HTTPException(status_code=403, detail="Insufficient privileges to generate invites for this cohort")

    # 2. Retrieve cohort to grab organization ID
    cohort_res = await db.execute(select(Cohort).where(Cohort.id == c_uuid))
    cohort = cohort_res.scalar_one_or_none()
    if not cohort:
        raise HTTPException(status_code=404, detail="Cohort not found")

    # 3. Create claims payload
    exp = int(time.time()) + (request.expires_in_hours * 3600)
    claims = {
        "org_id": str(cohort.organization_id),
        "cohort_id": str(cohort.id),
        "email": request.email.lower().strip(),
        "role": request.role,
        "exp": exp
    }

    # 4. Sign JWT
    token = jwt.encode(claims, settings.SUPABASE_JWT_SECRET, algorithm="HS256")
    invite_url = f"{settings.FRONTEND_URL}/portal/accept?token={token}"

    return {
        "token": token,
        "invite_url": invite_url,
        "expires_at": exp,
        "cohort_name": cohort.name
    }


@router.post("/invite/accept")
async def accept_invite_token(
    request: InviteAcceptRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Validates a cryptographic onboarding token and registers the logged-in user into the cohort.
    """
    try:
        payload = jwt.decode(request.token, settings.SUPABASE_JWT_SECRET, algorithms=["HS256"])
    except JWTError as exc:
        raise HTTPException(status_code=401, detail=f"Invalid Onboarding Token: {exc}")

    cohort_id = uuid.UUID(payload["cohort_id"])
    user_id = uuid.UUID(current_user["id"])
    role = payload["role"]

    # Assert matching email claim to prevent link hijacking
    if payload.get("email") and payload["email"] != current_user["email"].lower():
        raise HTTPException(
            status_code=403,
            detail="Token hijacked: Onboarding link was generated for a different email address."
        )

    # Check if membership already exists
    exists_res = await db.execute(
        select(CohortMember).where(
            CohortMember.cohort_id == cohort_id,
            CohortMember.user_id == user_id
        )
    )
    if exists_res.scalars().first():
        return {"ok": True, "message": "You are already a registered member of this cohort."}

    # Provision membership
    new_member = CohortMember(
        cohort_id=cohort_id,
        user_id=user_id,
        role=role
    )
    db.add(new_member)
    
    # Sync User role if elevated
    if role in ("partner", "admin"):
        await db.execute(
            update(User)
            .where(User.id == user_id)
            .values(role="admin")
        )
        
    await db.commit()
    return {"ok": True, "cohort_id": str(cohort_id), "role": role}


# ---------------------------------------------------------------------------
# Cohort Analytics & Grid Dashboard
# ---------------------------------------------------------------------------

@router.get("/cohort/{cohort_id}/dashboard")
async def get_cohort_analytics_dashboard(
    cohort_id: str,
    cohort_member: dict = Depends(require_cohort_mentor),
    db: AsyncSession = Depends(get_db)
):
    """
    Fetches aggregate cohort statistics, credits consumption tallies,
    and a consented startups readiness grid. Access restricted to mentors/admins.
    """
    c_uuid = uuid.UUID(cohort_id)

    # 1. Fetch cohort details
    cohort_res = await db.execute(select(Cohort).where(Cohort.id == c_uuid))
    cohort = cohort_res.scalar_one_or_none()
    if not cohort:
        raise HTTPException(status_code=404, detail="Cohort not found")

    # 2. Fetch organization pool details
    org_res = await db.execute(select(Organization).where(Organization.id == cohort.organization_id))
    org = org_res.scalar_one()

    # 3. Get all cohort members
    members_stmt = select(CohortMember).where(CohortMember.cohort_id == c_uuid)
    members_res = await db.execute(members_stmt)
    members = members_res.scalars().all()

    # Split roles
    founders = [m for m in members if m.role == "founder"]
    mentors = [m for m in members if m.role in ("mentor", "partner")]

    # 4. Gather startups readiness grid (L1 start-up list)
    startups_grid = []
    founder_user_ids = [m.user_id for m in founders]

    if founder_user_ids:
        profiles_res = await db.execute(
            select(FounderProfile).where(FounderProfile.user_id.in_(founder_user_ids))
        )
        profiles = profiles_res.scalars().all()

        for profile in profiles:
            sharing = (profile.vault_data or {}).get("sharing", {})
            
            # Privacy-gated attributes
            dna_archetype = profile.investor_persona if sharing.get("share_dna") else "Private"
            target_raise = profile.target_raise_usd if sharing.get("share_vault") else None
            
            startups_grid.append({
                "user_id": str(profile.user_id),
                "founder_name": profile.full_name,
                "startup_name": profile.startup_name or "Unnamed Startup",
                "sector": profile.sector or "Unspecified",
                "stage": profile.stage or "idea",
                "readiness_score": profile.readiness_score or 0.0,
                "credits_consumed": next((m.credits_consumed for m in founders if m.user_id == profile.user_id), 0),
                "dna_archetype": dna_archetype,
                "target_raise_usd": target_raise,
                "sharing_settings": sharing
            })

    return {
        "cohort_id": str(cohort.id),
        "cohort_name": cohort.name,
        "org_name": org.name,
        "credit_pool": org.credit_pool,
        "credit_limit_per_founder": org.credit_limit_per_founder,
        "stats": {
            "total_startups": len(founders),
            "total_mentors": len(mentors),
            "average_readiness": float(sum(s["readiness_score"] for s in startups_grid) / max(len(startups_grid), 1))
        },
        "startups": startups_grid
    }


# ---------------------------------------------------------------------------
# Group Session Planning
# ---------------------------------------------------------------------------

@router.post("/cohort/{cohort_id}/session")
async def schedule_cohort_group_session(
    cohort_id: str,
    request: GroupSessionCreateRequest,
    cohort_member: dict = Depends(require_cohort_admin),
    db: AsyncSession = Depends(get_db)
):
    """
    Schedules a live group office-hours or masterclass bound to a cohort.
    Restricted to cohort partners/admins.
    """
    c_uuid = uuid.UUID(cohort_id)
    
    # ISO string parsing
    try:
        scheduled_time = datetime.fromisoformat(request.scheduled_at.replace("Z", "+00:00"))
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format. Use ISO format.")

    new_session = GroupSession(
        cohort_id=c_uuid,
        title=request.title,
        description=request.description,
        session_type=request.session_type,
        max_attendees=request.max_attendees,
        scheduled_at=scheduled_time,
        duration_minutes=request.duration_minutes,
        meeting_link=request.meeting_link,
        status="scheduled"
    )
    
    db.add(new_session)
    await db.commit()
    await db.refresh(new_session)
    
    return {
        "ok": True,
        "session_id": str(new_session.id),
        "title": new_session.title,
        "scheduled_at": new_session.scheduled_at.isoformat()
    }


# ---------------------------------------------------------------------------
# Cohort Auto-Discovery (Frontend Helper)
# ---------------------------------------------------------------------------

@router.get("/my-cohort")
async def get_my_cohort(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Returns the user's active cohort membership details.
    Allows the frontend to load portals dynamically without hardcoded cohort IDs.
    """
    from sqlalchemy.orm import joinedload
    from app.models.accelerator import CohortMember, Cohort
    u_uuid = uuid.UUID(current_user["id"])
    
    stmt = (
        select(CohortMember)
        .options(
            joinedload(CohortMember.cohort).joinedload(Cohort.organization)
        )
        .where(CohortMember.user_id == u_uuid)
    )
    res = await db.execute(stmt)
    member = res.scalars().first()
    
    if not member:
        raise HTTPException(
            status_code=404, 
            detail="You are not associated with any active cohort. Please ask your accelerator manager for an onboarding link."
        )
        
    return {
        "cohort_id": str(member.cohort_id),
        "role": member.role,
        "cohort_name": member.cohort.name,
        "org_name": member.cohort.organization.name
    }


@router.get("/my-cohort/dashboard")
async def get_my_cohort_dashboard(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Returns verified cohort metrics, startups directory, and upcoming masterclasses
    specifically tailored for founder cohort members.
    """
    from sqlalchemy.orm import joinedload
    from app.models.accelerator import CohortMember, Cohort, Organization
    from app.models.users import User, FounderProfile
    from app.models.group_sessions import GroupSession

    u_uuid = uuid.UUID(current_user["id"])
    
    # 1. Fetch active cohort membership
    stmt = (
        select(CohortMember)
        .options(
            joinedload(CohortMember.cohort).joinedload(Cohort.organization)
        )
        .where(CohortMember.user_id == u_uuid)
    )
    res = await db.execute(stmt)
    member = res.scalars().first()
    
    if not member:
        raise HTTPException(
            status_code=404, 
            detail="You are not associated with any active cohort."
        )
        
    cohort = member.cohort
    org = cohort.organization

    # 2. Fetch cohort members (directory)
    members_stmt = (
        select(CohortMember, User, FounderProfile)
        .join(User, CohortMember.user_id == User.id)
        .join(FounderProfile, User.id == FounderProfile.user_id, isouter=True)
        .where(CohortMember.cohort_id == member.cohort_id)
    )
    members_res = await db.execute(members_stmt)
    members_list = members_res.all()
    
    startups = []
    for cm, u, fp in members_list:
        if cm.role == "founder":
            # Gating privacy metrics based on sharing consent
            share_dna = fp.share_dna if fp else False
            share_deck = fp.share_deck_reviews if fp else False
            share_vault = fp.share_vault if fp else False
            
            startups.append({
                "user_id": str(u.id),
                "founder_name": fp.full_name if fp else u.email.split("@")[0],
                "startup_name": fp.startup_name if (fp and fp.startup_name) else "Unnamed Startup",
                "sector": fp.sector if (fp and fp.sector) else "Undecided",
                "stage": fp.stage if (fp and fp.stage) else "Early",
                "readiness_score": fp.readiness_score if (fp and share_dna) else 0.0,
                "credits_consumed": cm.credits_consumed,
                "dna_archetype": fp.investor_persona if (fp and share_dna and fp.investor_persona) else ("Gated" if not share_dna else "Not Assessed"),
                "target_raise_usd": fp.target_raise_usd if (fp and share_vault) else None
            })

    # 3. Fetch scheduled group sessions
    sessions_stmt = (
        select(GroupSession)
        .where(GroupSession.cohort_id == member.cohort_id)
        .order_by(GroupSession.scheduled_at.asc())
    )
    sessions_res = await db.execute(sessions_stmt)
    sessions = sessions_res.scalars().all()
    
    sessions_list = []
    for s in sessions:
        sessions_list.append({
            "id": str(s.id),
            "title": s.title,
            "description": s.description,
            "session_type": s.session_type,
            "scheduled_at": s.scheduled_at.isoformat() if s.scheduled_at else None,
            "meeting_link": s.meeting_link
        })

    return {
        "cohort_id": str(member.cohort_id),
        "cohort_name": cohort.name,
        "org_name": org.name,
        "role": member.role,
        "credit_pool": org.credit_pool,
        "credit_limit_per_founder": org.credit_limit_per_founder,
        "my_credits_consumed": member.credits_consumed,
        "startups": startups,
        "sessions": sessions_list
    }
