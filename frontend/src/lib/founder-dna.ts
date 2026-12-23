// ── Founder DNA client ───────────────────────────────────────────────────────
// The question bank, types and scoring live in one file shared with the Edge
// Function (supabase/functions/_shared/dna-core.ts), so the quiz in the browser and
// the report on the server can never disagree.
import { supabase } from "@/lib/supabase";
import { functionRegionHeaders } from "@/lib/backend-config";
import type { CheckResult, Dials, PlanTool, RaiseVerdict, Receipt, Stage, Tone } from "../../../supabase/functions/_shared/dna-core";

export * from "../../../supabase/functions/_shared/dna-core";
export * from "../../../supabase/functions/_shared/dna-v4.ts";
export * from "../../../supabase/functions/_shared/dna-traits.ts";
import { QUESTIONS } from "../../../supabase/functions/_shared/dna-core";
import type { RaiseStatus, V4Context, V4ReportData, V4Stage } from "../../../supabase/functions/_shared/dna-v4.ts";
import { EMPTY_CONTEXT } from "../../../supabase/functions/_shared/dna-v4.ts";

export interface DnaReport {
  session_id: string;
  version: 2 | 3;
  stage: Stage; tone: Tone; ai: boolean;
  dials: Dials; readiness_score: number;
  type: {
    id: string; name: string; emoji: string; hype: string; roast: string; strengths: string[]; risks: string[];
    investor_fit: string; cofounder: { id: string; name: string; emoji: string };
  };
  headline: string;
  receipts: Receipt[];
  investor_hears: string;
  plan: Array<{ action: string; tool: PlanTool }>;
  // v3 (Dec 2026)
  score_basis?: "checklist" | "specificity";
  checklist?: CheckResult[];
  raise?: RaiseVerdict | null;
  funding_calls?: Array<{ id: string; slug: string | null; title: string; organization: string | null; amount_display: string | null; deadline: string | null; is_rolling: boolean }>;
  investor_questions?: string[];
  /** older_scoring: the previous report used the old score, so nothing is compared. */
  since?: { at: string; older_scoring: boolean; prev_score?: number; fixes_done?: number; fixes_total?: number; now_yes?: string[] } | null;
  answers: { taps: string[]; texts: Array<{ id: string; question: string; answer: string }> };
  charged: number;
}

/** A v4 report as the founder-dna function returns it (and as report_data stores it). */
export type DnaV4Report = V4ReportData & {
  session_id: string;
  charged: number;
  funding_calls?: DnaReport["funding_calls"];
  answers: { taps: string[]; texts: Array<{ id: string; question: string; answer: string }> };
};

export type DnaErrorCode = "auth_required" | "insufficient_credits" | "junk" | "bad_request" | "bank_outdated" | "rate_limited" | "unavailable";
export class DnaError extends Error { constructor(message: string, public code: DnaErrorCode) { super(message); } }

async function call<T>(body: Record<string, unknown> | FormData): Promise<T> {
  const { data, error } = await supabase.functions.invoke("founder-dna", { headers: functionRegionHeaders(), body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let detail = "", code = "";
    try { const b = ctx ? await ctx.clone().json() : null; detail = b?.error || ""; code = b?.code || ""; } catch { /* not JSON */ }
    const status = ctx?.status ?? 0;
    const c: DnaErrorCode = (["auth_required", "insufficient_credits", "junk", "bad_request", "bank_outdated", "rate_limited"] as string[]).includes(code) ? code as DnaErrorCode
      : status === 401 ? "auth_required" : status === 402 ? "insufficient_credits" : "unavailable";
    throw new DnaError(detail || "Couldn't reach MyGee. Try again in a moment.", c);
  }
  return data as T;
}

export const founderDna = {
  followup: (question_id: string, answer: string, tone: Tone, stage: Stage) =>
    call<{ followup?: string | null; nudge?: string }>({ action: "followup", question_id, answer, tone, stage }),
  report: (b: { stage: Stage; tone: Tone; answers: Array<{ question_id: string; choice_id?: string; text?: string }>; followups: Array<{ question_id: string; question: string; answer: string }> }) =>
    call<DnaReport>({ action: "report", ...b }),
  // ── v4 ──
  /** What the profile already knows (stage, raise status), to confirm with one tap. */
  path: () => call<{ bank_version: number; prefill: Partial<V4Context> }>({ action: "path" }),
  /** MyGee's one-line play-back of a story; null when MyGee has nothing trustworthy to say. */
  async playback(key: string, answer: string, tone: Tone): Promise<string | null> {
    const wait = new Promise<null>((r) => setTimeout(() => r(null), 5000));
    const ask = call<{ line: string | null }>({ action: "playback", key, answer, tone }).then((r) => r.line ?? null).catch(() => null);
    return Promise.race([ask, wait]);
  },
  /** A spoken story (phones) as text. */
  async transcribe(audio: Blob): Promise<string> {
    const fd = new FormData();
    const ext = audio.type.includes("mp4") ? "m4a" : audio.type.includes("ogg") ? "ogg" : "webm";
    fd.append("file", audio, `story.${ext}`);
    const r = await call<{ text?: string }>(fd);
    return String(r.text ?? "").trim();
  },
  reportV4: (b: { bank_version: number; tone: Tone; seed: number; context: V4Context; answers: Array<{ key: string; choice?: string; text?: string }> }) =>
    call<DnaV4Report>({ action: "report", ...b }),
  history: () => call<{ points: Array<{ session_id: string; date: string; traits: Record<string, number> }> }>({ action: "history" }),
  rate: (session_id: string, rating: number, note?: string) => call<{ ok: boolean }>({ action: "rate", session_id, rating, note }),
  /** A saved report (v2 or legacy) by session id; RLS keeps it to its owner. */
  async load(sessionId: string): Promise<Record<string, unknown> | null> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (supabase.from("agent0_reports" as any) as any).select("*").eq("session_id", sessionId).maybeSingle();
    if (!data) return null;
    return { ...(data.report_data ?? {}), session_id: sessionId, archetype: data.archetype, archetype_tag: data.archetype_tag, score: data.score, strengths: data.strengths, weaknesses: data.weaknesses };
  },
  /** The founder's latest report, if any. */
  async latest(): Promise<Record<string, unknown> | null> {
    const { data: s } = await supabase.auth.getSession();
    const uid = s.session?.user?.id;
    if (!uid) return null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (supabase.from("agent0_sessions" as any) as any).select("id").eq("user_id", uid).eq("status", "completed").order("created_at", { ascending: false }).limit(1);
    return data?.[0]?.id ? founderDna.load(data[0].id) : null;
  },
};

// ── Progress kept on the device, so signing in mid-quiz loses nothing ────────
// v3 added the money and team questions, so a v2 draft's step (a position) would
// point at the wrong question. Its answers are kept by id: resume at the first gap.
export const DNA_DRAFT_KEY = "vp-dna-draft-v3";
const OLD_DRAFT_KEY = "vp-dna-draft-v2";
export interface DnaDraft {
  stage: Stage | null; tone: Tone; step: number;
  taps: Record<string, string>; texts: Record<string, string>;
  followups: Record<string, { question: string; answer: string }>;
}
export const EMPTY_DRAFT: DnaDraft = { stage: null, tone: "roast", step: 0, taps: {}, texts: {}, followups: {} };
export function loadDraft(): DnaDraft {
  try {
    const now = localStorage.getItem(DNA_DRAFT_KEY);
    if (now) return { ...EMPTY_DRAFT, ...JSON.parse(now) };
    const old = localStorage.getItem(OLD_DRAFT_KEY);
    if (!old) return EMPTY_DRAFT;
    localStorage.removeItem(OLD_DRAFT_KEY);
    const d: DnaDraft = { ...EMPTY_DRAFT, ...JSON.parse(old) };
    if (d.step <= 0) return d;
    const gap = QUESTIONS.findIndex((q) => (q.kind === "tap" ? !d.taps[q.id] : !d.texts[q.id]));
    const moved = { ...d, step: gap < 0 ? QUESTIONS.length : gap };
    saveDraft(moved);
    return moved;
  } catch { return EMPTY_DRAFT; }
}
export function saveDraft(d: DnaDraft) { try { localStorage.setItem(DNA_DRAFT_KEY, JSON.stringify(d)); } catch { /* private mode */ } }
export function clearDraft() { try { localStorage.removeItem(DNA_DRAFT_KEY); } catch { /* ignore */ } }

// ── v4: progress on the device, and which version this visitor gets ─────────
export const DNA_V4_DRAFT_KEY = "vp-dna-draft-v4";
export interface DnaV4Draft {
  bank_version: number;
  /** Shuffles the option order; kept so a refresh shows the same order. */
  seed: number;
  tone: Tone;
  context: V4Context;
  /** Context values that came from the profile and still need a one-tap confirm. */
  prefilled: Partial<Record<"stage" | "raise", boolean>>;
  /** Index into the flow's steps (lib/dna-flow.ts). */
  step: number;
  taps: Record<string, string>;
  stories: Record<string, string>;
  playbacks: Record<string, string>;
}
export function emptyV4Draft(seed = Math.floor(Math.random() * 1e9)): DnaV4Draft {
  return { bank_version: 4, seed, tone: "honest", context: { ...EMPTY_CONTEXT }, prefilled: {}, step: 0, taps: {}, stories: {}, playbacks: {} };
}
export function loadV4Draft(): DnaV4Draft {
  try {
    const raw = localStorage.getItem(DNA_V4_DRAFT_KEY);
    if (raw) {
      const d = { ...emptyV4Draft(), ...JSON.parse(raw) } as DnaV4Draft;
      if (d.bank_version === 4) return d;
    }
  } catch { /* fall through */ }
  return emptyV4Draft();
}
export function saveV4Draft(d: DnaV4Draft) { try { localStorage.setItem(DNA_V4_DRAFT_KEY, JSON.stringify(d)); } catch { /* private mode */ } }
export function clearV4Draft() { try { localStorage.removeItem(DNA_V4_DRAFT_KEY); } catch { /* ignore */ } }

const ARM_KEY = "vp-dna-arm";
/**
 * v3 or v4 for this device. While v4 is compared with v3, admins set the share of
 * new visitors on v4 (app setting dna_v4_share, 0-100). A founder who already
 * started one version keeps it; ?dna=v3 / ?dna=v4 forces one (for testing).
 */
export function pickArm(o: { share: number; forced?: string | null; bucket?: number; hasV3Draft: boolean; hasV4Draft: boolean }): "v3" | "v4" {
  if (o.forced === "v3" || o.forced === "v4") return o.forced;
  if (o.hasV4Draft) return "v4";
  if (o.hasV3Draft) return "v3";
  const share = Number.isFinite(o.share) ? Math.max(0, Math.min(100, o.share)) : 50;
  return (o.bucket ?? 0) < share ? "v4" : "v3";
}
export async function dnaArm(forced?: string | null): Promise<"v3" | "v4"> {
  let bucket = 0;
  try {
    const b = localStorage.getItem(ARM_KEY);
    bucket = b !== null && /^\d+$/.test(b) ? Number(b) : Math.floor(Math.random() * 100);
    localStorage.setItem(ARM_KEY, String(bucket));
  } catch { /* storage blocked: random */ bucket = Math.floor(Math.random() * 100); }
  let share = 50;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (supabase.from("app_settings" as any) as any).select("value").eq("key", "dna_v4_share").maybeSingle();
    if (data && typeof data.value === "number") share = data.value;
  } catch { /* default */ }
  let hasV3Draft = false, hasV4Draft = false;
  try {
    hasV4Draft = !!localStorage.getItem(DNA_V4_DRAFT_KEY);
    const v3 = localStorage.getItem(DNA_DRAFT_KEY);
    hasV3Draft = !!v3 && (JSON.parse(v3).step ?? 0) > 0;
  } catch { /* none */ }
  return pickArm({ share, forced, bucket, hasV3Draft, hasV4Draft });
}

export type { RaiseStatus, V4Context, V4Stage };
