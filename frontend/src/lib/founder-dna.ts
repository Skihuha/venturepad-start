// ── Founder DNA client ───────────────────────────────────────────────────────
// The question bank, types and scoring live in one file shared with the Edge
// Function (supabase/functions/_shared/dna-core.ts), so the quiz in the browser and
// the report on the server can never disagree.
import { supabase } from "@/lib/supabase";
import { functionRegionHeaders } from "@/lib/backend-config";
import type { CheckResult, Dials, PlanTool, RaiseVerdict, Receipt, Stage, Tone } from "../../../supabase/functions/_shared/dna-core";

export * from "../../../supabase/functions/_shared/dna-core";
import { QUESTIONS } from "../../../supabase/functions/_shared/dna-core";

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

export type DnaErrorCode = "auth_required" | "insufficient_credits" | "junk" | "bad_request" | "unavailable";
export class DnaError extends Error { constructor(message: string, public code: DnaErrorCode) { super(message); } }

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("founder-dna", { headers: functionRegionHeaders(), body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let detail = "", code = "";
    try { const b = ctx ? await ctx.clone().json() : null; detail = b?.error || ""; code = b?.code || ""; } catch { /* not JSON */ }
    const status = ctx?.status ?? 0;
    const c: DnaErrorCode = (["auth_required", "insufficient_credits", "junk", "bad_request"] as string[]).includes(code) ? code as DnaErrorCode
      : status === 401 ? "auth_required" : status === 402 ? "insufficient_credits" : "unavailable";
    throw new DnaError(detail || "Couldn't reach Vee. Try again in a moment.", c);
  }
  return data as T;
}

export const founderDna = {
  followup: (question_id: string, answer: string, tone: Tone, stage: Stage) =>
    call<{ followup?: string | null; nudge?: string }>({ action: "followup", question_id, answer, tone, stage }),
  report: (b: { stage: Stage; tone: Tone; answers: Array<{ question_id: string; choice_id?: string; text?: string }>; followups: Array<{ question_id: string; question: string; answer: string }> }) =>
    call<DnaReport>({ action: "report", ...b }),
  /** Guests: the report goes to their email (no account). They must tick the consent box. */
  guestReport: (b: { stage: Stage; tone: Tone; answers: Array<{ question_id: string; choice_id?: string; text?: string }>; followups: Array<{ question_id: string; question: string; answer: string }>; email: string; consent: true; turnstile?: string }) =>
    call<{ ok: true; type: string; readiness_score: number }>({ action: "guest_report", ...b }),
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
