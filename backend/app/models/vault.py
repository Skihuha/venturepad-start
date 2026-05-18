import uuid
from sqlalchemy import Column, String, DateTime, text, ForeignKey, Integer
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base


class VaultFile(Base):
    __tablename__ = "vault_files"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    founder_id = Column(UUID(as_uuid=True), ForeignKey("founder_profiles.id", ondelete="CASCADE"), index=True)
    filename = Column(String, nullable=False)
    file_type = Column(String)  # mime type
    file_size = Column(Integer)  # in bytes
    file_url = Column(String, nullable=False)  # path to local file or cloud storage
    category = Column(String, default="general")  # pitch_deck, financials, legal, etc.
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
