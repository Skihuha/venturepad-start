import uuid
from datetime import datetime
from sqlalchemy import Column, String, Boolean, text, DateTime, Float, ForeignKey, Text, Integer, Index
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from app.database import Base

class User(Base):
    __tablename__ = "users"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    email = Column(String, unique=True, index=True, nullable=False)
    role = Column(String, nullable=False, default="founder") # founder, advisor, admin
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))

    founder_profile = relationship("FounderProfile", back_populates="user", uselist=False)
    advisor_profile = relationship("AdvisorProfile", back_populates="user", uselist=False)
    investor_profile = relationship("InvestorProfile", back_populates="user", uselist=False)

class FounderProfile(Base):
    __tablename__ = "founder_profiles"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    full_name = Column(String)
    startup_name = Column(String)
    website = Column(String)
    country = Column(String)  # e.g. "Nigeria", "Kenya"
    sector = Column(String)   # e.g. "fintech", "agtech", "health"
    stage = Column(String)    # e.g. "idea", "mvp", "seed", "series_a"
    # Founder type drives AI personalisation:
    # "for_profit" | "non_profit" | "social_enterprise" | "cooperative"
    founder_type = Column(String, default="for_profit")
    # For non-profits / social enterprises: grant / DFI / impact focus
    impact_mission = Column(String)   # e.g. "Climate adaptation in sub-Saharan Africa"
    # Target raise amount free text
    funding_target = Column(String)
    readiness_score = Column(Float, default=0.0)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))

    # ── Classification fields (for investor matching) ──────────────────────
    # Narrower than `sector` — e.g. sector="Fintech", sub_vertical="Lending / Credit".
    sub_vertical             = Column(String, nullable=True)
    business_model           = Column(String, nullable=True)   # "B2B" | "B2C" | "B2B2C" | "Marketplace"
    target_customer_segment  = Column(String, nullable=True)   # "SMEs" | "Enterprise" | "Consumers" | "Underbanked" | "Government"
    monthly_revenue_range    = Column(String, nullable=True)   # bucketed, e.g. "1k_10k"
    funding_raised_range     = Column(String, nullable=True)   # bucketed, e.g. "pre_seed_50k_250k"
    # Full multi-country footprint — `country` above stays as the single
    # "primary" country (used where a scalar is still needed); this is the
    # complete list for founders operating pan-African or multi-country.
    operating_countries      = Column(JSONB, default=list)

    # ── Personalization fields ─────────────────────────────────────────────
    investor_persona   = Column(String, nullable=True)          # "VC", "Angel", "DFI", "Grant", "Impact"
    feedback_tone      = Column(String, default="balanced")     # "brutal", "coaching", "balanced"
    target_raise_usd   = Column(Float, nullable=True)
    traction_summary   = Column(Text, nullable=True)            # key traction metric free text
    hardest_objection  = Column(Text, nullable=True)
    saved_investor_ids = Column(JSONB, default=list)            # watchlist
    roadmap_data       = Column(JSONB, nullable=True)           # latest adaptive roadmap JSON
    # First-login feature picker (nav/agents/toolbox keys the founder chose to see).
    # null = never chosen -- every nav-gating read must fail OPEN on null, not hide
    # everything; an explicit (possibly empty-of-extras) list means they've onboarded.
    enabled_features   = Column(JSONB, nullable=True)
    ai_coach_persona   = Column(String, default="vc_partner")   # "vc_partner", "coach", "skeptic"
    
    # ── Knowledge Base (Claude Project Style) ──────────────────────────────
    # Stores the "Project" data used to persist context across agents without re-uploads.
    # { "deck_highlights": "", "gtm_strategy": "", "unit_economics": "", "competitive_advantage": "" }
    founder_dna = Column(JSONB, server_default="{}")       # Persistent project context
    founder_voice = Column(JSONB, server_default="{}")     # Communication style profile
    vault_data = Column(JSONB, server_default="{}")        # Toolbox saves and simulations
    
    user = relationship("User", back_populates="founder_profile")
    team_members = relationship("TeamMember", back_populates="founder", cascade="all, delete-orphan",
                                order_by="TeamMember.order_index")


class TeamMember(Base):
    __tablename__ = "team_members"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    founder_id = Column(UUID(as_uuid=True), ForeignKey("founder_profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    full_name = Column(String, nullable=False)
    role = Column(String, nullable=False)          # "CEO", "CTO", etc.
    bio = Column(Text, nullable=True)              # 2-sentence bio
    key_win = Column(String, nullable=True)        # "Exited fintech at $4M"
    linkedin_url = Column(String, nullable=True)
    order_index = Column(Integer, default=0)       # display order
    created_at = Column(DateTime, default=datetime.utcnow)

    founder = relationship("FounderProfile", back_populates="team_members")

class AdvisorProfile(Base):
    __tablename__ = "advisor_profiles"
    __table_args__ = (
        Index("ix_advisor_profiles_verified_rating", "verified", "avg_rating"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    full_name = Column(String, nullable=False)
    bio = Column(Text)
    expertise = Column(JSONB, server_default="[]")   # list of skill strings
    pricing = Column(JSONB, server_default="{}")     # {standard_usd, fast_usd, express_usd}
    verified = Column(Boolean, default=False)

    # Extended profile
    avatar_url = Column(String, nullable=True)
    linkedin_url = Column(String, nullable=True)
    portfolio_url = Column(String, nullable=True)
    calendar_link = Column(String, nullable=True)   # Calendly / Cal.com link
    years_experience = Column(Integer, nullable=True)

    # Focus areas (JSONB arrays)
    sector_focus = Column(JSONB, server_default="[]")    # e.g. ["fintech","agtech"]
    stage_focus = Column(JSONB, server_default="[]")     # e.g. ["pre-seed","seed"]
    geography = Column(JSONB, server_default="[]")       # e.g. ["Nigeria","Kenya"]
    languages = Column(JSONB, server_default='["English"]')

    # Availability
    # available | busy | on_leave | accepting_express_only
    availability_status = Column(String, default="available")
    max_active_jobs = Column(Integer, default=5)

    # Aggregate stats (updated via triggers / service)
    avg_rating = Column(Float, default=0.0)
    jobs_completed = Column(Integer, default=0)

    # Elite Advisor Profile Upgrades
    key_win = Column(String, nullable=True)                  # e.g., "Exited SaaS for $12M"
    advising_style = Column(String, nullable=True)           # e.g., "The Brutal Critic", "Financial Surgeon"
    notable_alumni = Column(JSONB, server_default="[]")      # e.g., ["Paystack", "Y Combinator"]
    min_founder_score = Column(Integer, default=0)           # Velvet Rope filter (e.g., 80+)
    packages = Column(JSONB, server_default="[]")            # Productized services e.g., [{"name": "Deck Roast", "price": 500}]

    # In-depth Vetting & Advisory Philosophy Questions
    vetting_sweet_spot = Column(Text, nullable=True)         # "What is your sweet spot when advising early-stage founders?"
    vetting_experience = Column(Text, nullable=True)         # "Which sectors/industries do you have the deepest direct operational experience in?"
    vetting_milestone = Column(Text, nullable=True)          # "Can you describe a key milestone you recently helped an early-stage startup achieve?"
    vetting_philosophy = Column(Text, nullable=True)         # "What is your typical turnaround time and advisory philosophy?"

    user = relationship("User", back_populates="advisor_profile")


class InvestorProfile(Base):
    __tablename__ = "investor_profiles"
    __table_args__ = (
        Index("ix_investor_profiles_verified", "verified"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    full_name = Column(String, nullable=False)
    firm_name = Column(String, nullable=True)
    title = Column(String, nullable=True)
    investor_type = Column(String, nullable=True)   # "VC" | "Angel" | "DFI" | "Family Office" | "Accelerator"
    linkedin_url = Column(String, nullable=True)
    website = Column(String, nullable=True)

    # Verification — true only via a matched work-email domain against an
    # existing InvestorListing, or manual admin approval as a fallback.
    verified = Column(Boolean, default=False)
    matched_listing_id = Column(UUID(as_uuid=True), ForeignKey("investor_listings.id", ondelete="SET NULL"), nullable=True)

    # Thesis / targeting — deliberately the same vocabulary as the founder
    # classification fields (sector, stage, country, business_model) so
    # compute_overlap_score can match investors <-> founders directly.
    check_size_min_usd = Column(Float, nullable=True)
    check_size_max_usd = Column(Float, nullable=True)
    target_sectors = Column(JSONB, server_default="[]")
    target_stages = Column(JSONB, server_default="[]")
    target_geographies = Column(JSONB, server_default="[]")
    target_business_models = Column(JSONB, server_default="[]")

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))

    # Flexible extra metadata (video_intro_url, etc.)
    extra_data = Column(JSONB, server_default="{}", nullable=True)

    user = relationship("User", back_populates="investor_profile")

class AuthToken(Base):
    __tablename__ = "auth_tokens"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    email = Column(String, index=True, nullable=False)
    token = Column(String, index=True, nullable=False)
    token_type = Column(String, nullable=False)  # e.g., 'otp', 'verify'
    expires_at = Column(DateTime, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
