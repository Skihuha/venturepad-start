// ── MyGee's onboarding helpers on the server (supabase/functions/gee-onboard) ───
// playBack: when a founder types their goal or 30-day win, MyGee plays it back in
//   its own words and (for the goal) says which goal it's closest to. Waits at
//   most PLAYBACK_WAIT_MS; on any failure the flow uses its template line, so
//   onboarding never stalls on the model.
// transcribeAnswer: a spoken answer on a phone, as text the founder can edit.
// voiceAnswersOn: phones only (touch, no hover) with a microphone and recorder.
import { supabase } from "@/lib/supabase";
import { functionRegionHeaders } from "@/lib/backend-config";
import type { GoalKey } from "@/lib/goals";

export const PLAYBACK_WAIT_MS = 5000;
const GOAL_KEYS: GoalKey[] = ["raise_first", "raise_next", "grant", "deck", "termsheet", "meeting", "explore"];

export interface PlayBack { line: string; goal: GoalKey | null }

/** Pure: the server's answer, or null when there's nothing usable. */
export function readPlayBack(data: unknown): PlayBack | null {
  const d = data as { line?: unknown; goal?: unknown } | null;
  if (!d || typeof d.line !== "string" || !d.line.trim() || d.line.length > 200) return null;
  const goal = typeof d.goal === "string" && (GOAL_KEYS as string[]).includes(d.goal) ? d.goal as GoalKey : null;
  return { line: d.line.trim(), goal };
}

export async function playBack(step: "goal" | "win", text: string, goalLabel?: string | null): Promise<PlayBack | null> {
  const call = supabase.functions.invoke("gee-onboard", { headers: functionRegionHeaders(), body: { step, text, goal_label: goalLabel ?? undefined } })
    .then(({ data, error }) => (error ? null : readPlayBack(data)))
    .catch(() => null);
  const wait = new Promise<null>((r) => setTimeout(() => r(null), PLAYBACK_WAIT_MS));
  return Promise.race([call, wait]);
}

export class VoiceError extends Error {}

/** purpose "chat": hold to talk in Ask MyGee and MyGee chat (its own limits on the server). */
export async function transcribeAnswer(audio: Blob, purpose: "onboard" | "chat" = "onboard"): Promise<string> {
  const fd = new FormData();
  if (purpose === "chat") fd.append("purpose", "chat");
  const ext = audio.type.includes("mp4") ? "m4a" : audio.type.includes("ogg") ? "ogg" : "webm";
  fd.append("file", audio, `answer.${ext}`);
  const { data, error } = await supabase.functions.invoke("gee-onboard", { headers: functionRegionHeaders(), body: fd });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let detail = "";
    try { detail = ctx ? (await ctx.clone().json())?.error ?? "" : ""; } catch { /* not JSON */ }
    throw new VoiceError(detail || "I couldn't hear that just now. Type your answer instead.");
  }
  return String((data as { text?: unknown })?.text ?? "").trim();
}

export function voiceAnswersOn(): boolean {
  if (typeof window === "undefined") return false;
  return !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined"
    && window.matchMedia?.("(hover: none) and (pointer: coarse)").matches === true;
}

// ── Investors: MyGee drafts the thesis from their own words ────────────────────
export interface ThesisDraft {
  investor_type: string | null;
  target_sectors: string[];
  target_geographies: string[];
  thesis_stages: string[];
  target_business_models: string[];
  thesis_instruments: string[];
  thesis_impact: string[];
  thesis_keywords: string[];
  check_size_min_usd: number | null;
  check_size_max_usd: number | null;
  summary: string | null;
}

/** Null when MyGee couldn't read a thesis from the words; throws VoiceError-style messages on limits. */
export async function draftThesis(text: string, kind?: string | null): Promise<ThesisDraft | null> {
  const { data, error } = await supabase.functions.invoke("gee-onboard", { headers: functionRegionHeaders(), body: { step: "thesis", text, kind: kind ?? undefined } });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let detail = "";
    try { detail = ctx ? (await ctx.clone().json())?.error ?? "" : ""; } catch { /* not JSON */ }
    throw new VoiceError(detail || "I couldn't read that just now. Fill in the thesis yourself, or try again.");
  }
  const d = (data as { draft?: ThesisDraft | null })?.draft;
  return d && Array.isArray(d.target_sectors) ? d : null;
}
