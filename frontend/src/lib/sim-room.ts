// ── Pitch Simulator v2 client ─────────────────────────────────────────────
// Talks to the `sim-room` Edge Function (JWT required). The engine runs the
// meeting: opening ("tell me what you do"), a stage-specific arc weighted by
// what investors at that stage care about, at most one follow-up when an answer
// is unclear, then a verdict and a debrief with an IC memo.
import { supabase } from "@/lib/supabase";
import { functionRegionHeaders } from "@/lib/backend-config";

export type SimStage = "pre_seed" | "seed" | "series_a" | "series_b";
export type SimDifficulty = "easy" | "medium" | "hard" | "brutal";
export type SimMode = "coach" | "real";

export interface SimCoach { heard: string; strong_answer: string[]; better_answer: string }
export interface SimDimProgress { key: string; label: string; weight: number; status: "open" | "active" | "covered" | "gap"; score: number | null }
export interface SimProgress {
  covered: number; total: number; phase: number; dims: SimDimProgress[];
  current_dim: string; questions_asked: number; budget: number;
}
export interface SimMessage {
  role: "persona" | "founder";
  content: string;
  speaker?: number;
  speaker_name?: string;
  coach?: SimCoach | null;
  quality?: number | null;
  pending?: boolean;
  failed?: boolean;
}
export interface SimStartResult {
  id: string; stage: SimStage; difficulty: SimDifficulty; mode: SimMode; brief_mode: "read" | "cold";
  persona: { name: string; firm: string; geography?: string; title?: string };
  panel: { name: string; firm: string }[];
  messages: SimMessage[];
  progress: SimProgress;
  temperature: string;
  briefing: { read: boolean; company: string | null; used: string[]; past_focus: string[] };
}
export interface SimTurnResult {
  reply: SimMessage;
  coach: SimCoach | null;
  answer_quality: number | null;
  temperature: string;
  progress: SimProgress;
  move: string;
  auto_end: boolean;
}
export interface SimReport {
  engine: "v2";
  score: number;
  /** 0–1 share of the weighted areas the meeting reached */
  coverage: number;
  outcome: "term_sheet_interest" | "second_meeting" | "pass";
  outcome_reason: string;
  headline: string;
  ic_memo: { summary?: string; strengths?: string[]; concerns?: string[]; diligence_questions?: string[]; recommendation?: string } | null;
  dimensions: { key: string; label: string; weight: number; score: number | null; status: string; feedback: string }[];
  key_moments: { turn?: number; quote?: string; what_happened?: string; better_answer?: string }[];
  next_meeting_prep: string[];
  practice_focus: string;
  contradictions: string[];
  answers: { index: number; dim: string; quality: number; question: string; answer: string; coach: SimCoach | null }[];
  persona: { name: string; firm: string };
  stage: SimStage; difficulty: SimDifficulty; mode: SimMode;
}
export interface SimGuide { questions: number; areas: { key: string; label: string; weight: number; question: string; strong: string[] }[] }
export interface SimMemory {
  meetings: number;
  last: { score: number; outcome: string; practice_focus: string; persona: { name: string; firm: string }; stage: SimStage } | null;
  focus: string[];
  /** From the latest Founder DNA: the questions investors will ask this founder. */
  dna_questions?: string[];
  /** Investor Match: the investor they're preparing for, and what that investor will likely ask. */
  target_investor?: { name: string; questions: string[]; angle?: string };
  weak_areas: string[];
  arcs: Record<SimStage, string[]>;
  /** What a meeting at each stage covers, with the weights in use (stageGuide in _shared/sim-engine.ts). */
  guide?: Record<SimStage, SimGuide>;
  /** The stage on the founder's profile, when it says one. */
  profile_stage?: SimStage | null;
}

export type SimErrorCode = "auth_required" | "insufficient_credits" | "ai_unavailable" | "ended" | "empty" | "legacy" | "rate_limited" | "bad_request" | "unavailable";
export class SimError extends Error {
  constructor(message: string, public code: SimErrorCode, public status = 0) { super(message); }
}

async function call<T>(body: Record<string, unknown> | FormData): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new SimError("Your session has ended — sign in again.", "auth_required", 401);
  const { data, error } = await supabase.functions.invoke("sim-room", { headers: functionRegionHeaders(), body });
  if (error) {
    const ctx = (error as any).context as Response | undefined;
    let detail = "";
    let code = "";
    try {
      const b = ctx ? await ctx.clone().json() : null;
      detail = b?.error || "";
      code = b?.code || "";
    } catch { /* non-JSON body */ }
    const status = ctx?.status ?? 0;
    const known: SimErrorCode[] = ["auth_required", "insufficient_credits", "ai_unavailable", "ended", "empty", "legacy"];
    const c: SimErrorCode = known.includes(code as SimErrorCode) ? (code as SimErrorCode)
      : status === 401 ? "auth_required" : status === 402 ? "insufficient_credits" : status === 429 ? "rate_limited"
      : status === 503 ? "ai_unavailable" : status === 400 ? "bad_request" : "unavailable";
    throw new SimError(detail || "The meeting room is having trouble connecting. Try again in a moment.", c, status);
  }
  return data as T;
}

export const simRoom = {
  start: (a: { persona_id: string; panel_persona_id?: string; stage: SimStage; difficulty: SimDifficulty; mode: SimMode; brief_mode: "read" | "cold" }) =>
    call<SimStartResult>({ action: "start", ...a }),
  /** A programme's pitch: the server picks the investor, stage and difficulty, so scores compare. */
  startCheckpoint: (checkpoint_id: string) => call<SimStartResult>({ action: "start", checkpoint_id }),
  turn: (session_id: string, content: string, timed_out = false) =>
    call<SimTurnResult>({ action: "turn", session_id, content, timed_out }),
  end: (session_id: string) => call<SimReport>({ action: "end", session_id }),
  report: (session_id: string) => call<SimReport>({ action: "report", session_id }),
  history: (session_id: string) => call<{ id: string; status: string; messages: SimMessage[]; progress: SimProgress; temperature: string }>({ action: "history", session_id }),
  memory: () => call<SimMemory>({ action: "memory" }),
  transcribe: (audio: Blob) => {
    const fd = new FormData();
    fd.append("file", audio, "answer.webm");
    return call<{ text: string }>(fd);
  },
};

/** Read the investor's line aloud with the browser's built-in voice (no cost). */
export function speakLine(text: string, speakerIdx = 0): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en"));
  if (voices.length) u.voice = voices[speakerIdx % voices.length === 0 ? 0 : Math.min(speakerIdx * 3, voices.length - 1)];
  u.rate = 1.02;
  window.speechSynthesis.speak(u);
}
export function stopSpeaking(): void {
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}
