// ============================================
// VenturePrep API Types — Frontend Contract
// ============================================

// ---- Auth & Users ----
export interface User {
  id: string;
  email: string;
  full_name: string;
  role: "founder" | "advisor" | "admin" | "investor" | "programme";
  avatar_url: string | null;
  created_at: string;
  // Personalization fields
  founder_type: "for_profit" | "non_profit" | "social_enterprise" | "cooperative";
  sector: string;
  stage: string;
  country: string;
  impact_mission?: string;
  funding_target?: string;
}

export interface AuthSession {
  access_token: string;
  refresh_token: string;
  user: User;
}

// ---- Readiness Score ----
export interface ReadinessScore {
  overall: number;
  deck_score: number;
  simulation_score: number;
  voice_score: number;
  video_score: number;
  tier: "low" | "mid" | "high" | "ready";
  updated_at: string;
}

export interface ReadinessHistory {
  scores: Array<{
    score: number;
    date: string;
    module: string;
  }>;
}

// ---- Agent0 ----
export interface Agent0Question {
  id: number;
  level: number;
  level_label: string;
  text: string;
  choices: Array<{
    id: string;
    label: string;
    weight: number;
  }>;
}

export interface Agent0Session {
  session_id: string;
  current_question: number;
  score_progress: number;
  answers: Array<{
    question_id: number;
    choice_id: string;
  }>;
  archetype_preview: string | null;
}

export interface Agent0Report {
  session_id: string;
  archetype: string;
  archetype_description: string;
  strengths: string[];
  blind_spots: string[];
  next_steps: string[];
  share_url: string;
  card_image_url: string;
}

// ---- Deck Studio ----
export type SlideVerdict = "pass" | "concern" | "fail" | "pending";

export interface DeckUpload {
  id: string;
  filename: string;
  status: "processing" | "complete" | "failed";
  uploaded_at: string;
  slide_count: number;
}

export interface SlideAnalysis {
  slide_number: number;
  slide_title: string;
  verdict: SlideVerdict;
  reaction: string;
  fixes: Array<{
    id: string;
    description: string;
    resolved: boolean;
  }>;
  thumbnail_url: string;
}

export interface DeckAnalysis {
  deck_id: string;
  overall_score: number;
  slides: SlideAnalysis[];
  version: number;
  analyzed_at: string;
}

export interface DeckBuildSession {
  id: string;
  business_type: string;
  investor_type: string;
  slides: DeckBuildSlide[];
  created_at: string;
}

export interface DeckBuildSlide {
  slide_number: number;
  title: string;
  content_draft: string;
  status: "draft" | "accepted" | "rejected" | "rewriting";
}

// ---- Simulation ----
export type SimDifficulty = "friendly" | "neutral" | "hostile";
export type SimGeography = "east_africa" | "west_africa" | "global";

export interface SimPersona {
  id: string;
  name: string;
  type: string;
  difficulty: SimDifficulty;
  geography: SimGeography;
  avatar_url: string;
  description: string;
}

export interface SimSession {
  id: string;
  persona: SimPersona;
  messages: SimMessage[];
  status: "active" | "ended";
  started_at: string;
}

export interface SimMessage {
  id: string;
  role: "founder" | "persona";
  content: string;
  timestamp: string;
}

export interface SimReport {
  session_id: string;
  overall_verdict: string;
  score: number;
  dimensions: Array<{
    name: string;
    score: number;
    feedback: string;
  }>;
}

// ---- Voice Analysis ----
export interface VoiceSession {
  id: string;
  status: "recording" | "analyzing" | "complete";
  duration_seconds: number;
  hints: VoiceHint[];
  report: VoiceReport | null;
}

export interface VoiceHint {
  id: string;
  type: "pace" | "filler" | "clarity" | "energy";
  message: string;
  timestamp: number;
}

export interface VoiceReport {
  session_id: string;
  overall_score: number;
  dimensions: Array<{
    name: string;
    score: number;
    feedback: string;
  }>;
}

// ---- Video Analysis ----
export interface VideoSession {
  id: string;
  status: "recording" | "analyzing" | "complete";
  duration_seconds: number;
  report: VideoReport | null;
}

export interface VideoReport {
  session_id: string;
  overall_score: number;
  dimensions: Array<{
    name: string;
    score: number;
    feedback: string;
  }>;
}

// ---- Investor Database ----
export type ListingCategory = "grants" | "accelerators" | "vcs" | "angels" | "competitions";
export type VerificationStatus = "ai_verified" | "human_verified" | "unverified";

export interface InvestorListing {
  id: string;
  title: string;
  organization: string;
  category: ListingCategory;
  sector_focus: string[];
  geography: string[];
  stage: string[];
  deadline: string | null;
  amount_range: string;
  url: string;
  verification: VerificationStatus;
  description: string;
}

export interface InvestorSearchParams {
  category?: ListingCategory;
  sector?: string;
  geography?: string;
  stage?: string;
  query?: string;
  page?: number;
}

// ---- Advisor Portal ----
export type JobStatus = "pending" | "accepted" | "in_progress" | "delivered" | "completed" | "disputed";

export interface AdvisorProfile {
  id: string;
  user_id: string;
  full_name: string;
  bio: string;
  expertise_areas: string[];
  sector_focus: string[];
  hourly_rate_usd: number;
  review_price_usd: number;
  avatar_url: string | null;
  rating: number;
  jobs_completed: number;
}

export interface AdvisorJob {
  id: string;
  founder_id: string;
  founder_name: string;
  advisor_id: string;
  service_type: string;
  description: string;
  status: JobStatus;
  files: Array<{ name: string; url: string }>;
  price_usd: number;
  created_at: string;
  deadline: string;
  messages: AdvisorMessage[];
}

export interface AdvisorMessage {
  id: string;
  sender_id: string;
  sender_role: "founder" | "advisor";
  content: string;
  created_at: string;
}

export interface AdvisorApplication {
  id: string;
  email: string;
  full_name: string;
  bio: string;
  expertise_areas: string[];
  sector_focus: string[];
  linkedin_url: string;
  portfolio_url: string | null;
  why_join: string;
  status: "pending" | "approved" | "rejected";
  rejection_reason: string | null;
  created_at: string;
}

// ---- Prompt Library ----
export interface Prompt {
  id: string;
  title: string;
  category: string;
  content: string;
  variables: string[];
  usage_count: number;
  created_at: string;
}

// ---- Admin ----
export interface AdminStats {
  total_users: number;
  active_users_30d: number;
  total_decks_analyzed: number;
  total_simulations: number;
  avg_readiness_score: number;
  llm_cost_by_module: Record<string, number>;
  advisor_jobs: {
    pending: number;
    active: number;
    completed: number;
    overdue: number;
  };
}

// ---- Notifications ----
export interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  created_at: string;
  action_url: string | null;
}

// ---- Shared ----
export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  per_page: number;
  total_pages: number;
}

export interface ApiError {
  detail: string;
  status_code: number;
}

// ---- Module Progress ----
export interface ModuleProgress {
  module: string;
  label: string;
  icon: string;
  progress: number;
  status: "not_started" | "in_progress" | "completed";
  last_activity: string | null;
  cta_label: string;
  cta_url: string;
}

// ---- Activity Timeline ----
export interface ActivityItem {
  id: string;
  module: string;
  action: string;
  description: string;
  timestamp: string;
}

// ---- Account Settings ----
export interface AccountSettings {
  full_name: string;
  email: string;
  avatar_url: string | null;
  notification_preferences: {
    email_deck_analysis: boolean;
    email_advisor_updates: boolean;
    email_score_changes: boolean;
  };
  subscription: {
    plan: "free" | "pro" | "team";
    status: "active" | "canceled" | "past_due";
    current_period_end: string;
  } | null;
}
