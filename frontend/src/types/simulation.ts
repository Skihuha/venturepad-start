// ═══════════════════════════════════════════════════════════════════
// FILE: types/simulation.ts
// PURPOSE: All TypeScript interfaces for Investor Simulation feature
// SOURCE OF TRUTH: mirrors backend/app/schemas/sessions.py
//                  and backend/app/routers/simulation.py response shapes
// ═══════════════════════════════════════════════════════════════════

// ── SECTION: Session & Persona Types ──────────────────────────────

export interface SimPersona {
  id: string;
  name: string;
  type: string;           // e.g. "vc", "angel", "accelerator"
  difficulty: string;     // "easy" | "medium" | "hard" | "brutal"
  geography: string;
  avatar_url: string;
  description: string;
  firm?: string;
  last_investments?: string[];
}

export interface SimSession {
  id: string;
  persona: SimPersona;
  messages: SimMessage[];
  status: string;         // "active" | "ended" | "auto_ended"
  started_at: string;
  // Extended fields set during session lifecycle
  current_phase?: number;
  founder_segment?: string;
  understanding_confidence?: number;
  overall_score?: number;
}

// ── SECTION: Message Types ────────────────────────────────────────

export interface SimMessage {
  id?: string;
  role: string;           // "founder" | "persona"
  content: string;
  timestamp?: string;
  // Runtime fields returned by /message endpoint (not persisted)
  temperature?: TemperatureSignal;
  temperature_numeric?: number;
  is_silence_move?: boolean;
  auto_end?: boolean;
  verdict_signal?: string | null;
  topics_covered?: number;
  topics_total?: number;
  phase?: number;
}

// ── SECTION: Report Types ─────────────────────────────────────────

export interface SimDimensionFeedback {
  name: string;
  score: number;
  feedback: string;
}

export interface SimKeyMoment {
  moment: string;
  what_worked?: string;
  what_to_improve?: string;
}

export interface TrustLossMoment {
  trigger: string;  // exact quote or paraphrase from founder that lost trust
  reason: string;   // why this specific moment undermined credibility
}

export interface VerbalForensics {
  filler_density?: number;
  hedge_count?: number;
  precision_ratio?: number;
  silence_fills?: number;
  filler_count?: number;
  numbers_cited?: string[];
}

export interface SimReport {
  session_id: string;
  overall_verdict: string;  // "Investor Ready" | "Strong Foundation" | "Needs Work" | "Early Stage"
  score: number;
  // ── 4-Step Brutal Critic Analysis ──────────────────────────────
  step1_real_talk: string;          // What you were actually saying
  step2_broken_logic: string[];     // Where reasoning breaks down
  step3_avoidance_cost: string;     // What you dodged & what it costs
  step4_expert_gap: string[];       // What an expert would do differently
  next_session_focus: string;       // One specific thing to fix next
  trust_loss_moments: TrustLossMoment[];
  verbal_forensics?: VerbalForensics;
  // ── Legacy / compatibility fields ──────────────────────────────
  core_thesis?: string;
  critical_weak_points?: string[];
  expert_founder_actions?: string[];
  next_session_strategy?: string;
}

// ── SECTION: UI State Types ───────────────────────────────────────

export type Screen = "lobby" | "room" | "debrief";

export type TemperatureSignal =
  | "engaged"
  | "curious"
  | "neutral"
  | "skeptical"
  | "checking_out";

export interface TopicProgress {
  covered: number;
  total: number;
  phase: number;
}

// ── SECTION: API Response Types ───────────────────────────────────

/** Response from POST /simulation/{id}/message */
export interface SendMessageResponse {
  role: string;
  content: string;
  temperature: TemperatureSignal;
  temperature_numeric: number;
  is_silence_move: boolean;
  auto_end: boolean;
  verdict_signal: string | null;
  topics_covered: number;
  topics_total: number;
  phase: number;
}

/** Response from GET /simulation/personas */
export interface PersonasResponse {
  personas: SimPersona[];
}

/** Response from POST /simulation/start */
export type StartSessionResponse = SimSession;
