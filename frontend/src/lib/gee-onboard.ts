// ── Gee's onboarding helpers on the server (supabase/functions/gee-onboard) ───
// playBack: when a founder types their goal or 30-day win, Gee plays it back in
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

export async function transcribeAnswer(audio: Blob): Promise<string> {
  const fd = new FormData();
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
