from .users import User, FounderProfile, AdvisorProfile, InvestorProfile, TeamMember, AuthToken
from .investor_application import InvestorApplication
from .reference import ReferenceTag, PromptCategory
from .agent0 import Agent0Session, Agent0Answer, Agent0Report
from .decks import DeckUpload, DeckAnalysis, DeckBuildSession
from .sessions import SimulationSession, SimulationTurn, VoiceSession, VideoSession, SavedPitchScript
from .listings import InvestorListing, ListingSector, ListingGeography, ScrapeJob, ListingQueue
from .advisor import AdvisorRequest, AdvisorMessage, AdvisorDeliverable, AdvisorTransaction, AdvisorReassignment, AdvisorReview
from .prompts import Prompt, PromptSession, PromptQueue, PromptScrapeJob
from .platform import DashboardActivity, AdminAuditLog
from .notifications import Notification
from .advisor_application import AdvisorApplication
from .credits import UserCredits, CreditTransaction
from .articles import Article, ArticleLike
from .analytics import UserSession, PageVisit
from .vault import VaultFile, VaultAccessGrant, DataRoomShare, DataRoomView
from .group_sessions import GroupSession, GroupSessionAttendee
from .referral import ReferralCode, Referral
from .crm import CRMInvestorEntry, CRMCustomStage, FounderICP, CRMInvestorInteraction, CRMOutreachTemplate, InvestorConnection
from .finance import FinanceSession, FinanceTurn
from .specialized_agents import SpecializedAgentSession, SpecializedAgentTurn
from .chat import ChatConversation, ChatMessage, KnowledgeChunk
from .testimonial import Testimonial
from .networking_event import NetworkingEvent
from .accelerator import Organization, Cohort, CohortMember
from .skills import Skill
from .canonical_v2 import (
    InvestorOrg, Fund, InvestorPerson, PersonAffiliation, CompanyOperatingMarket,
    FundingRound, Instrument, InvestmentTicket,
    InstrumentSAFE, InstrumentConvertibleNote, InstrumentPricedEquity, InstrumentGrant, InstrumentVentureDebt,
    OutcomeAcquisition, OutcomeClosure,
    SourceCapture, FieldProvenance, FieldLock, InvestorCoverageLedger
)
from .events_v2 import EventOrganizer, EventSeries, CanonicalEvent

# Expose all models for Alembic base
__all__ = [
    "User", "FounderProfile", "AdvisorProfile", "InvestorProfile", "TeamMember", "AuthToken",
    "InvestorApplication",
    "ReferenceTag", "PromptCategory",
    "Agent0Session", "Agent0Answer", "Agent0Report",
    "DeckUpload", "DeckAnalysis", "DeckBuildSession",
    "SimulationSession", "SimulationTurn", "VoiceSession", "VideoSession", "SavedPitchScript",
    "InvestorListing", "ListingSector", "ListingGeography", "ScrapeJob", "ListingQueue",
    "AdvisorRequest", "AdvisorMessage", "AdvisorDeliverable", "AdvisorTransaction",
    "AdvisorReassignment", "AdvisorReview",
    "Prompt", "PromptSession", "PromptQueue", "PromptScrapeJob",
    "DashboardActivity", "AdminAuditLog",
    "Notification", "AdvisorApplication",
    "UserCredits", "CreditTransaction",
    "Article", "ArticleLike",
    "UserSession", "PageVisit",
    "VaultFile", "VaultAccessGrant", "DataRoomShare", "DataRoomView",
    "GroupSession", "GroupSessionAttendee",
    "ReferralCode", "Referral",
    "CRMInvestorEntry", "CRMCustomStage", "FounderICP", "CRMInvestorInteraction", "CRMOutreachTemplate", "InvestorConnection",
    "FinanceSession", "FinanceTurn",
    "SpecializedAgentSession", "SpecializedAgentTurn",
    "ChatConversation", "ChatMessage", "KnowledgeChunk",
    "Testimonial",
    "NetworkingEvent",
    "Organization", "Cohort", "CohortMember",
    "Skill",
    "FundraisingRound", "PlaybookProgress", "OutreachPerformance",
    "Company", "Deal", "Founder", "CompanyFounder",
    "ErrorLog",
    "Subscription",
    # Canonical v2 models (Sections 16, 17, 18)
    "InvestorOrg", "Fund", "InvestorPerson", "PersonAffiliation", "CompanyOperatingMarket",
    "FundingRound", "Instrument", "InvestmentTicket",
    "InstrumentSAFE", "InstrumentConvertibleNote", "InstrumentPricedEquity", "InstrumentGrant", "InstrumentVentureDebt",
    "OutcomeAcquisition", "OutcomeClosure",
    "SourceCapture", "FieldProvenance", "FieldLock", "InvestorCoverageLedger",
    # Events v2 models (Section 14)
    "EventOrganizer", "EventSeries", "CanonicalEvent",
]

