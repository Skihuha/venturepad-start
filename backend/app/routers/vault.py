import os
import uuid
import json
import re
import secrets
from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Request
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import desc, func
from sqlalchemy.orm.attributes import flag_modified

from app.database import get_db
from app.auth import get_current_user, optional_user
from app.models.vault import VaultFile, DataRoomShare, DataRoomView
from app.models.users import FounderProfile
from app.utils.security import validate_file_security

router = APIRouter()

UPLOADS_DIR = "uploads/vault"
os.makedirs(UPLOADS_DIR, exist_ok=True)


async def _get_founder(user_id: str, db: AsyncSession) -> FounderProfile:
    u_uuid = uuid.UUID(user_id) if isinstance(user_id, str) else user_id
    result = await db.execute(select(FounderProfile).where(FounderProfile.user_id == u_uuid))
    founder = result.scalars().first()
    if not founder:
        founder = FounderProfile(user_id=u_uuid, full_name="Founder")
        db.add(founder)
        await db.commit()
        await db.refresh(founder)
    return founder


def build_vault_context_string(founder: FounderProfile) -> str:
    """
    Returns a formatted context string from the founder's vault DNA.
    Used by agent endpoints to inject startup context into system prompts.
    """
    dna = founder.founder_dna or {}
    profile_fields = {
        "startup_name": founder.startup_name,
        "sector": founder.sector,
        "stage": founder.stage,
        "country": founder.country,
    }

    parts = []

    name = dna.get("startup_name") or profile_fields["startup_name"]
    if name:
        parts.append(f"Company: {name}")
    if profile_fields["stage"]:
        parts.append(f"Stage: {profile_fields['stage']}")
    if profile_fields["sector"]:
        parts.append(f"Sector: {profile_fields['sector']}")
    if profile_fields["country"]:
        parts.append(f"Geography: {profile_fields['country']}")
    if dna.get("problem"):
        parts.append(f"Problem: {dna['problem']}")
    if dna.get("solution"):
        parts.append(f"Solution: {dna['solution']}")
    if dna.get("target_market"):
        parts.append(f"Target Market: {dna['target_market']}")
    if dna.get("business_model"):
        parts.append(f"Business Model: {dna['business_model']}")
    if dna.get("traction"):
        parts.append(f"Traction: {dna['traction']}")
    if dna.get("revenue_monthly"):
        try:
            parts.append(f"Monthly Revenue: ${float(dna['revenue_monthly']):,.0f}")
        except Exception:
            parts.append(f"Monthly Revenue: {dna['revenue_monthly']}")
    if dna.get("fundraising_ask_usd"):
        try:
            parts.append(f"Fundraising Ask: ${float(dna['fundraising_ask_usd']):,.0f}")
        except Exception:
            parts.append(f"Fundraising Ask: {dna['fundraising_ask_usd']}")
    if dna.get("use_of_funds"):
        parts.append(f"Use of Funds: {dna['use_of_funds']}")
    if dna.get("team"):
        parts.append(f"Team: {dna['team']}")

    return "\n".join(parts)


def _extract_text_from_file(file_path: str, file_type: str) -> str:
    """Extract readable text from a vault file. Supports PDF, CSV, TXT."""
    try:
        if "pdf" in file_type or file_path.endswith(".pdf"):
            import fitz
            doc = fitz.open(file_path)
            text = ""
            for page in doc:
                text += page.get_text()
            doc.close()
            return text[:200000]

        elif any(x in file_type for x in ["csv", "text", "plain"]) or file_path.endswith((".csv", ".txt")):
            with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
                return f.read()[:200000]

        elif any(x in file_type for x in ["excel", "sheet", "xlsx", "xls"]):
            try:
                import openpyxl
                wb = openpyxl.load_workbook(file_path, read_only=True, data_only=True)
                text = ""
                for ws in wb.worksheets:
                    for row in ws.iter_rows(values_only=True):
                        row_text = "\t".join(str(c) for c in row if c is not None)
                        if row_text.strip():
                            text += row_text + "\n"
                return text[:200000]
            except Exception:
                return ""

        else:
            # Try reading as plain text
            try:
                with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
                    return f.read()[:200000]
            except Exception:
                return ""
    except Exception as e:
        print(f"[VAULT] Text extraction error for {file_path}: {e}")
        return ""


async def _extract_intelligence_with_claude(text: str, filename: str) -> dict:
    """
    Use Claude Haiku to extract structured startup data from document text.
    Returns a dict with DNA fields + summary + key_findings.
    """
    from anthropic import AsyncAnthropic
    from app.config import settings

    client = AsyncAnthropic(api_key=settings.ANTHROPIC_API_KEY)

    prompt = f"""You are analyzing a startup document to extract structured information.

Filename: {filename}

Document content:
{text}

Extract the following information. Return ONLY a valid JSON object with these exact keys:
- startup_name: company name (string or null)
- problem: the problem being solved (string or null)
- solution: the solution offered (string or null)
- target_market: target market and customer description (string or null)
- business_model: how the company makes money (string or null)
- traction: key traction metrics, user numbers, revenue milestones (string or null)
- revenue_monthly: monthly revenue as a plain number in USD, no symbols (number or null)
- fundraising_ask_usd: total fundraise amount as a plain number in USD (number or null)
- use_of_funds: how the raised capital will be spent (string or null)
- team: founding team background and relevant experience (string or null)
- geography: country or region the business operates in (string or null)
- summary: 2-3 sentence overview of the startup (string)
- key_findings: array of up to 5 specific facts with actual numbers where available (array of strings)

Return ONLY the JSON object. No explanation. No markdown code fences."""

    try:
        response = await client.messages.create(
            model="claude-haiku-4-5",
            max_tokens=1500,
            messages=[{"role": "user", "content": prompt}],
        )
        raw = response.content[0].text.strip()
        # Strip code fences if present
        raw = re.sub(r"^```(?:json)?\s*", "", raw)
        raw = re.sub(r"\s*```$", "", raw)
        return json.loads(raw)
    except Exception as e:
        print(f"[VAULT] Claude extraction error: {e}")
        return {
            "summary": f"Document analyzed: {filename}",
            "key_findings": ["Could not extract structured data from this document."],
        }


@router.get("/files")
async def list_vault_files(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # Founder + files in one outer join instead of two sequential queries —
    # each round trip costs ~1.7-1.8s in this environment (see app/database.py).
    # Falls back to the slower create-then-fetch path only for brand-new users
    # with no founder profile yet.
    u_uuid = uuid.UUID(current_user.get("id"))
    rows = (await db.execute(
        select(FounderProfile, VaultFile)
        .outerjoin(VaultFile, VaultFile.founder_id == FounderProfile.id)
        .where(FounderProfile.user_id == u_uuid)
        .order_by(desc(VaultFile.created_at))
    )).all()
    if not rows:
        await _get_founder(current_user.get("id"), db)
        return []
    return [r[1] for r in rows if r[1] is not None]


@router.post("/upload")
async def upload_vault_file(
    file: UploadFile = File(...),
    category: str = Form("general"),
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    founder = await _get_founder(current_user.get("id"), db)

    await validate_file_security(file)

    file_id = uuid.uuid4()
    ext = os.path.splitext(file.filename)[1]
    filename = f"{file_id}{ext}"
    file_path = os.path.join(UPLOADS_DIR, filename)

    file_bytes = await file.read()
    with open(file_path, "wb") as f:
        f.write(file_bytes)

    # Durable copy — local disk is ephemeral (wiped on redeploy/restart).
    from app.services import storage_service
    await storage_service.upload_bytes(f"vault/{filename}", file_bytes, file.content_type or "application/octet-stream")

    new_file = VaultFile(
        id=file_id,
        founder_id=founder.id,
        filename=file.filename,
        file_type=file.content_type,
        file_size=os.path.getsize(file_path),
        file_url=file_path,
        category=category,
    )
    db.add(new_file)
    await db.commit()
    await db.refresh(new_file)

    return new_file


@router.get("/identity")
async def get_founder_identity(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    founder = await _get_founder(current_user.get("id"), db)
    return {
        "dna": founder.founder_dna or {},
        "voice": founder.founder_voice or {},
        "profile": {
            "startup_name": founder.startup_name or "",
            "sector": founder.sector or "",
            "stage": founder.stage or "",
            "full_name": founder.full_name or "",
            "country": founder.country or "",
        },
    }


@router.post("/identity")
async def update_founder_identity(
    data: dict,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    founder = await _get_founder(current_user.get("id"), db)
    if "dna" in data:
        founder.founder_dna = data["dna"]
    if "voice" in data:
        founder.founder_voice = data["voice"]
    if "profile" in data:
        p = data["profile"]
        if "startup_name" in p: founder.startup_name = p["startup_name"]
        if "sector"       in p: founder.sector       = p["sector"]
        if "stage"        in p: founder.stage        = p["stage"]
        if "full_name"    in p: founder.full_name    = p["full_name"]
        if "country"      in p: founder.country      = p["country"]

    await db.commit()
    return {"message": "Identity updated"}


@router.get("/context")
async def get_vault_context(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Returns a structured context string suitable for injection into agent system prompts.
    Agents can call this endpoint to get the founder's current vault context.
    """
    founder = await _get_founder(current_user.get("id"), db)
    context = build_vault_context_string(founder)
    has_context = bool(context.strip())
    return {
        "context": context,
        "has_context": has_context,
        "completion_pct": min(100, round(
            (len([v for v in (founder.founder_dna or {}).values() if v]) /
             max(1, len(founder.founder_dna or {}) or 10)) * 100
        )),
    }


@router.post("/files/{file_id}/extract")
async def extract_file_intelligence(
    file_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Real AI extraction of startup data from a vault file using Claude.
    Reads the file, sends it to Claude Haiku for structured extraction,
    and auto-populates any empty DNA fields on the founder profile.
    """
    f_uuid = uuid.UUID(file_id)
    u_uuid = uuid.UUID(current_user.get("id"))
    row = (await db.execute(
        select(FounderProfile, VaultFile)
        .join(VaultFile, VaultFile.founder_id == FounderProfile.id)
        .where(FounderProfile.user_id == u_uuid, VaultFile.id == f_uuid)
    )).first()
    if not row:
        raise HTTPException(status_code=404, detail="File not found")
    founder, vault_file = row

    if not os.path.exists(vault_file.file_url):
        from app.services import storage_service
        healed = await storage_service.ensure_local_copy(
            vault_file.file_url, f"vault/{os.path.basename(vault_file.file_url)}",
        )
        if not healed:
            raise HTTPException(status_code=410, detail="File no longer exists")

    # 1. Extract text from file
    raw_text = _extract_text_from_file(vault_file.file_url, vault_file.file_type or "")
    if not raw_text.strip():
        return {
            "file_id": file_id,
            "intelligence": {
                "summary": "No readable text could be extracted from this file.",
                "findings": ["File appears to be empty or in an unsupported format."],
                "confidence": 0.0,
                "auto_populated": [],
            },
        }

    # 2. Call Claude to extract structured data
    extracted = await _extract_intelligence_with_claude(raw_text, vault_file.filename)

    # 3. Auto-populate empty DNA fields from extracted data
    dna_fields = [
        "startup_name", "problem", "solution", "target_market", "business_model",
        "traction", "revenue_monthly", "fundraising_ask_usd", "use_of_funds", "team", "geography",
    ]
    current_dna = dict(founder.founder_dna or {})
    auto_populated = []

    for field in dna_fields:
        if extracted.get(field) and not current_dna.get(field):
            current_dna[field] = extracted[field]
            auto_populated.append(field)

    # Also update profile-level fields if empty
    if extracted.get("startup_name") and not founder.startup_name:
        founder.startup_name = extracted["startup_name"]
    if extracted.get("geography") and not founder.country:
        founder.country = extracted["geography"]

    if auto_populated:
        founder.founder_dna = current_dna
        await db.commit()

    # 4. Return findings
    key_findings = extracted.get("key_findings") or []
    if not key_findings:
        key_findings = [
            line.strip()
            for line in [
                extracted.get("problem", ""),
                extracted.get("traction", ""),
                extracted.get("business_model", ""),
            ]
            if line.strip()
        ][:3]

    return {
        "file_id": file_id,
        "intelligence": {
            "summary": extracted.get("summary", f"Analysis complete for {vault_file.filename}."),
            "findings": key_findings,
            "confidence": 0.92,
            "auto_populated": auto_populated,
            "extracted": {k: v for k, v in extracted.items() if k not in ("summary", "key_findings") and v},
        },
    }


@router.patch("/files/{file_id}")
async def update_vault_file(
    file_id: str,
    data: dict,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update display_name, description, section, category, is_featured for a vault file."""
    f_uuid = uuid.UUID(file_id)
    u_uuid = uuid.UUID(current_user.get("id"))
    row = (await db.execute(
        select(VaultFile)
        .join(FounderProfile, FounderProfile.id == VaultFile.founder_id)
        .where(FounderProfile.user_id == u_uuid, VaultFile.id == f_uuid)
    )).first()
    if not row:
        raise HTTPException(status_code=404, detail="File not found")
    vf = row[0]
    for field in ("display_name", "description", "section", "category", "is_featured", "version"):
        if field in data:
            setattr(vf, field, data[field])
    await db.commit()
    await db.refresh(vf)
    return vf


@router.delete("/files/{file_id}")
async def delete_vault_file(
    file_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    f_uuid = uuid.UUID(file_id)
    u_uuid = uuid.UUID(current_user.get("id"))
    row = (await db.execute(
        select(VaultFile)
        .join(FounderProfile, FounderProfile.id == VaultFile.founder_id)
        .where(FounderProfile.user_id == u_uuid, VaultFile.id == f_uuid)
    )).first()
    if not row:
        raise HTTPException(status_code=404, detail="File not found")
    vault_file = row[0]

    if os.path.exists(vault_file.file_url):
        os.remove(vault_file.file_url)
    from app.services import storage_service
    await storage_service.delete_object(f"vault/{os.path.basename(vault_file.file_url)}")

    await db.delete(vault_file)
    await db.commit()
    return {"message": "File deleted"}


# ── Data Room Share Endpoints ────────────────────────────────────────────────

class ShareCreateRequest(BaseModel):
    label: Optional[str] = None
    investor_name: Optional[str] = None
    investor_email: Optional[str] = None
    investor_firm: Optional[str] = None
    requires_nda: bool = False
    visible_sections: List[str] = []
    allowed_file_ids: List[str] = []
    expires_at: Optional[str] = None  # ISO datetime string


@router.get("/dataroom/shares")
async def list_shares(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List all data room share links for this founder."""
    u_uuid = uuid.UUID(current_user.get("id"))
    rows = (await db.execute(
        select(DataRoomShare)
        .join(FounderProfile, FounderProfile.id == DataRoomShare.founder_id)
        .where(FounderProfile.user_id == u_uuid)
        .order_by(desc(DataRoomShare.created_at))
    )).all()
    shares = [r[0] for r in rows]
    out = []
    for s in shares:
        out.append({
            "id": str(s.id),
            "token": s.token,
            "label": s.label,
            "investor_name": s.investor_name,
            "investor_email": s.investor_email,
            "investor_firm": s.investor_firm,
            "requires_nda": s.requires_nda,
            "is_active": s.is_active,
            "expires_at": s.expires_at.isoformat() if s.expires_at else None,
            "total_views": s.total_views,
            "last_viewed_at": s.last_viewed_at.isoformat() if s.last_viewed_at else None,
            "created_at": s.created_at.isoformat() if s.created_at else None,
            "visible_sections": s.visible_sections or [],
            "allowed_file_ids": s.allowed_file_ids or [],
        })
    return out


@router.post("/dataroom/shares")
async def create_share(
    body: ShareCreateRequest,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Create a new shareable data room link."""
    founder = await _get_founder(current_user.get("id"), db)
    token = secrets.token_urlsafe(24)
    expires = None
    if body.expires_at:
        try:
            expires = datetime.fromisoformat(body.expires_at.replace("Z", "+00:00"))
        except Exception:
            pass
    share = DataRoomShare(
        founder_id=founder.id,
        token=token,
        label=body.label,
        investor_name=body.investor_name,
        investor_email=body.investor_email,
        investor_firm=body.investor_firm,
        requires_nda=body.requires_nda,
        visible_sections=body.visible_sections,
        allowed_file_ids=body.allowed_file_ids,
        expires_at=expires,
    )
    db.add(share)
    await db.commit()
    await db.refresh(share)
    return {
        "id": str(share.id),
        "token": share.token,
        "label": share.label,
        "investor_name": share.investor_name,
        "investor_email": share.investor_email,
        "investor_firm": share.investor_firm,
        "requires_nda": share.requires_nda,
        "is_active": share.is_active,
        "expires_at": share.expires_at.isoformat() if share.expires_at else None,
        "total_views": share.total_views,
        "created_at": share.created_at.isoformat() if share.created_at else None,
        "visible_sections": share.visible_sections or [],
        "allowed_file_ids": share.allowed_file_ids or [],
    }


@router.patch("/dataroom/shares/{share_id}")
async def update_share(
    share_id: str,
    data: dict,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Toggle active status or update label on a share link."""
    s_uuid = uuid.UUID(share_id)
    u_uuid = uuid.UUID(current_user.get("id"))
    row = (await db.execute(
        select(DataRoomShare)
        .join(FounderProfile, FounderProfile.id == DataRoomShare.founder_id)
        .where(FounderProfile.user_id == u_uuid, DataRoomShare.id == s_uuid)
    )).first()
    if not row:
        raise HTTPException(status_code=404, detail="Share not found")
    share = row[0]
    for field in ("label", "is_active", "requires_nda", "investor_name", "investor_email", "investor_firm"):
        if field in data:
            setattr(share, field, data[field])
    await db.commit()
    return {"message": "Share updated"}


@router.delete("/dataroom/shares/{share_id}")
async def delete_share(
    share_id: str,
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    s_uuid = uuid.UUID(share_id)
    u_uuid = uuid.UUID(current_user.get("id"))
    row = (await db.execute(
        select(DataRoomShare)
        .join(FounderProfile, FounderProfile.id == DataRoomShare.founder_id)
        .where(FounderProfile.user_id == u_uuid, DataRoomShare.id == s_uuid)
    )).first()
    if not row:
        raise HTTPException(status_code=404, detail="Share not found")
    share = row[0]
    await db.delete(share)
    await db.commit()
    return {"message": "Share deleted"}


@router.get("/dataroom/analytics")
async def share_analytics(
    current_user: dict = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Return view events grouped by share for this founder."""
    u_uuid = uuid.UUID(current_user.get("id"))
    rows = (await db.execute(
        select(DataRoomView)
        .join(FounderProfile, FounderProfile.id == DataRoomView.founder_id)
        .where(FounderProfile.user_id == u_uuid)
        .order_by(desc(DataRoomView.created_at))
        .limit(200)
    )).all()
    views = [r[0] for r in rows]
    out = []
    for v in views:
        out.append({
            "id": str(v.id),
            "share_id": str(v.share_id),
            "viewer_name": v.viewer_name,
            "viewer_email": v.viewer_email,
            "event": v.event,
            "files_viewed": v.files_viewed or [],
            "duration_seconds": v.duration_seconds,
            "created_at": v.created_at.isoformat() if v.created_at else None,
        })
    return out


# ── Public Data Room Endpoints (no auth required) ────────────────────────────

class NDAAcceptRequest(BaseModel):
    viewer_name: str
    viewer_email: Optional[str] = None


class ViewLogRequest(BaseModel):
    viewer_name: Optional[str] = None
    viewer_email: Optional[str] = None
    event: str = "room_open"
    files_viewed: List[str] = []
    duration_seconds: Optional[int] = None


@router.get("/dataroom/view/{token}")
async def get_public_dataroom(
    token: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """
    Public endpoint for investors to view a shared data room.
    Returns share metadata + visible files. No auth required.
    """
    result = await db.execute(select(DataRoomShare).where(DataRoomShare.token == token))
    share = result.scalars().first()
    if not share:
        raise HTTPException(status_code=404, detail="Data room not found")
    if not share.is_active:
        raise HTTPException(status_code=403, detail="This data room link has been deactivated")
    if share.expires_at and share.expires_at.replace(tzinfo=timezone.utc) < datetime.now(timezone.utc):
        raise HTTPException(status_code=403, detail="This data room link has expired")

    # Fetch founder profile for context
    f_result = await db.execute(select(FounderProfile).where(FounderProfile.id == share.founder_id))
    founder = f_result.scalars().first()

    # Fetch files
    files_query = select(VaultFile).where(VaultFile.founder_id == share.founder_id)
    if share.allowed_file_ids:
        file_uuids = [uuid.UUID(fid) for fid in share.allowed_file_ids if fid]
        files_query = files_query.where(VaultFile.id.in_(file_uuids))
    if share.visible_sections:
        files_query = files_query.where(VaultFile.section.in_(share.visible_sections))
    files_query = files_query.order_by(desc(VaultFile.created_at))

    files_result = await db.execute(files_query)
    files = files_result.scalars().all()

    files_out = []
    for f in files:
        files_out.append({
            "id": str(f.id),
            "filename": f.filename,
            "display_name": f.display_name or f.filename,
            "description": f.description,
            "file_type": f.file_type,
            "file_size": f.file_size,
            "category": f.category,
            "section": f.section,
            "is_featured": f.is_featured,
            "created_at": f.created_at.isoformat() if f.created_at else None,
        })

    nda_required = share.requires_nda and not share.nda_accepted_at

    return {
        "share_id": str(share.id),
        "token": token,
        "label": share.label,
        "investor_name": share.investor_name,
        "investor_firm": share.investor_firm,
        "requires_nda": share.requires_nda,
        "nda_accepted": bool(share.nda_accepted_at),
        "nda_required": nda_required,
        "startup_name": founder.startup_name if founder else "",
        "files": files_out if not nda_required else [],
        "total_files": len(files_out),
    }


@router.post("/dataroom/view/{token}/nda")
async def accept_nda(
    token: str,
    body: NDAAcceptRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Investor accepts the NDA to gain access to files."""
    result = await db.execute(select(DataRoomShare).where(DataRoomShare.token == token))
    share = result.scalars().first()
    if not share or not share.is_active:
        raise HTTPException(status_code=404, detail="Data room not found")

    share.nda_accepted_at = datetime.now(timezone.utc)
    share.nda_accepted_by = body.viewer_name
    await db.commit()

    # Log event
    viewer_ip = request.client.host if request.client else None
    f_result = await db.execute(select(FounderProfile).where(FounderProfile.id == share.founder_id))
    founder = f_result.scalars().first()
    view = DataRoomView(
        share_id=share.id,
        founder_id=founder.id if founder else share.founder_id,
        viewer_name=body.viewer_name,
        viewer_email=body.viewer_email,
        viewer_ip=viewer_ip,
        event="nda_accept",
    )
    db.add(view)
    await db.commit()
    return {"message": "NDA accepted", "access_granted": True}


@router.post("/dataroom/view/{token}/log")
async def log_view_event(
    token: str,
    body: ViewLogRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Log a view event for analytics (room_open, file_view, download)."""
    result = await db.execute(select(DataRoomShare).where(DataRoomShare.token == token))
    share = result.scalars().first()
    if not share:
        raise HTTPException(status_code=404, detail="Data room not found")

    viewer_ip = request.client.host if request.client else None
    f_result = await db.execute(select(FounderProfile).where(FounderProfile.id == share.founder_id))
    founder = f_result.scalars().first()

    view = DataRoomView(
        share_id=share.id,
        founder_id=founder.id if founder else share.founder_id,
        viewer_name=body.viewer_name,
        viewer_email=body.viewer_email,
        viewer_ip=viewer_ip,
        event=body.event,
        files_viewed=body.files_viewed,
        duration_seconds=body.duration_seconds,
    )
    db.add(view)

    # Update share stats
    share.total_views = (share.total_views or 0) + 1
    share.last_viewed_at = datetime.now(timezone.utc)
    await db.commit()

    return {"message": "View logged"}
