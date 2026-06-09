import uuid
from sqlalchemy import Column, String, DateTime, text, ForeignKey, Integer, Boolean, Text
from sqlalchemy.dialects.postgresql import UUID, JSONB
from app.database import Base


class VaultFile(Base):
    __tablename__ = "vault_files"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    founder_id = Column(UUID(as_uuid=True), ForeignKey("founder_profiles.id", ondelete="CASCADE"), index=True)
    filename = Column(String, nullable=False)
    display_name = Column(String, nullable=True)   # friendly name shown to investors
    description = Column(Text, nullable=True)       # short note about this document
    file_type = Column(String)  # mime type
    file_size = Column(Integer)  # in bytes
    file_url = Column(String, nullable=False)  # path to local file or cloud storage
    category = Column(String, default="general")  # pitch_deck, financials, legal, etc.
    section = Column(String, default="other")      # data room section key
    is_featured = Column(Boolean, default=False)   # pinned to top
    version = Column(Integer, default=1)            # document version number
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=text("now()"))


class DataRoomShare(Base):
    """A shareable data room link sent to investors."""
    __tablename__ = "data_room_shares"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    founder_id = Column(UUID(as_uuid=True), ForeignKey("founder_profiles.id", ondelete="CASCADE"), index=True)

    token = Column(String, unique=True, index=True, nullable=False)  # URL-safe random token
    label = Column(String, nullable=True)    # e.g. "Sent to Novastar VC — May 2026"
    investor_name = Column(String, nullable=True)
    investor_email = Column(String, nullable=True)
    investor_firm = Column(String, nullable=True)

    # Access control
    requires_nda = Column(Boolean, default=False)
    nda_accepted_at = Column(DateTime(timezone=True), nullable=True)
    nda_accepted_by = Column(String, nullable=True)    # name typed by investor
    password_hash = Column(String, nullable=True)       # optional password protection

    # Which sections/files are visible
    visible_sections = Column(JSONB, server_default="[]")   # [] = all sections visible
    allowed_file_ids = Column(JSONB, server_default="[]")   # [] = all files visible

    is_active = Column(Boolean, default=True)
    expires_at = Column(DateTime(timezone=True), nullable=True)  # None = never expires

    total_views = Column(Integer, default=0)
    last_viewed_at = Column(DateTime(timezone=True), nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))


class DataRoomView(Base):
    """Tracks each time an investor views a shared data room."""
    __tablename__ = "data_room_views"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    share_id = Column(UUID(as_uuid=True), ForeignKey("data_room_shares.id", ondelete="CASCADE"), index=True)
    founder_id = Column(UUID(as_uuid=True), ForeignKey("founder_profiles.id", ondelete="CASCADE"), index=True)

    # Who viewed
    viewer_name = Column(String, nullable=True)
    viewer_email = Column(String, nullable=True)
    viewer_ip = Column(String, nullable=True)

    # What they looked at
    files_viewed = Column(JSONB, server_default="[]")   # list of file IDs viewed
    duration_seconds = Column(Integer, nullable=True)
    event = Column(String, default="room_open")         # room_open | file_view | nda_accept | download

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))


class VaultAccessGrant(Base):
    """Grants a specific advisor time-limited read access to a founder's vault file."""
    __tablename__ = "vault_access_grants"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    vault_file_id = Column(UUID(as_uuid=True), ForeignKey("vault_files.id", ondelete="CASCADE"), index=True)
    advisor_id = Column(UUID(as_uuid=True), ForeignKey("advisor_profiles.id", ondelete="CASCADE"), index=True)
    request_id = Column(UUID(as_uuid=True), ForeignKey("advisor_requests.id", ondelete="CASCADE"), nullable=True, index=True)
    granted_by_founder_id = Column(UUID(as_uuid=True), ForeignKey("founder_profiles.id", ondelete="CASCADE"), index=True)

    # access_level: view | download
    access_level = Column(String, default="view")

    # Expiry — NULL means indefinite
    expires_at = Column(DateTime(timezone=True), nullable=True)
    revoked_at = Column(DateTime(timezone=True), nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
