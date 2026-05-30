import uuid
from datetime import datetime
from sqlalchemy import Column, String, Integer, ForeignKey, DateTime, text, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from app.database import Base


class Organization(Base):
    """
    Accelerator/Incubator organization (the corporate tenant).
    """
    __tablename__ = "organizations"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    name = Column(String, nullable=False)
    slug = Column(String, unique=True, index=True, nullable=False) # e.g. 'norrsken'

    # Credits economy
    credit_pool = Column(Integer, default=0, nullable=False)
    credit_limit_per_founder = Column(Integer, default=50, nullable=False)

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=text("now()"), onupdate=datetime.utcnow)

    cohorts = relationship("Cohort", back_populates="organization", cascade="all, delete-orphan")


class Cohort(Base):
    """
    A time-bounded cohort/batch belonging to an organization.
    """
    __tablename__ = "cohorts"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    organization_id = Column(UUID(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)

    name = Column(String, nullable=False) # e.g. 'Cohort 5 (2026)'
    start_date = Column(DateTime, nullable=False)
    end_date = Column(DateTime, nullable=False)

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))

    organization = relationship("Organization", back_populates="cohorts")
    members = relationship("CohortMember", back_populates="cohort", cascade="all, delete-orphan")


class CohortMember(Base):
    """
    Links a standard User to a Cohort with specific access privileges.
    """
    __tablename__ = "cohort_members"

    __table_args__ = (
        UniqueConstraint("cohort_id", "user_id", name="uq_cohort_member"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    cohort_id = Column(UUID(as_uuid=True), ForeignKey("cohorts.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)

    # role: 'founder' | 'mentor' | 'partner'
    role = Column(String, default="founder", nullable=False)
    credits_consumed = Column(Integer, default=0, nullable=False)

    joined_at = Column(DateTime(timezone=True), server_default=text("now()"))

    cohort = relationship("Cohort", back_populates="members")
