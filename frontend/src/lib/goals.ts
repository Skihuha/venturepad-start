// ── Founder goals: what the founder came here to do ──────────────────────────
// The first-sign-in interview (components/onboarding/OnboardingFlow.tsx) asks
// the main goal, what would get them over the line in 30 days and where the
// raise stands. This file holds the choices, turns answers into a short plan
// (which tools, in which order) and reads/saves the founder's row in
// founder_goals. The plan logic is pure and tested (src/test/goals.test.ts).
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type { PathKey } from "@/lib/founder-path";

// ── SECTION: Choices ─────────────────────────────────────────────────────────
export type GoalKey = "raise_first" | "raise_next" | "grant" | "deck" | "termsheet" | "meeting" | "explore";
export type RaisingStatus = "not_yet" | "soon" | "now" | "term_sheet";
export type StepKey = "dna" | "deck" | "sim" | "investors" | "dataroom" | "crm" | "dealroom" | "funding" | "advisors";

export const GOALS: { key: GoalKey; label: string }[] = [
  { key: "raise_first", label: "Raise my first round" },
  { key: "raise_next", label: "Raise my next round" },
  { key: "grant", label: "Win a grant or competition" },
  { key: "deck", label: "Get my deck investor-ready" },
  { key: "termsheet", label: "Understand a term sheet I've got" },
  { key: "meeting", label: "Get ready for an investor meeting" },
  { key: "explore", label: "Just looking around" },
];

/** What a win in the next 30 days could be, and which tools get there (in order). */
export const WINS: Record<string, { label: string; steps: StepKey[] }> = {
  investor_shortlist: { label: "A shortlist of investors who fit", steps: ["investors", "crm"] },
  first_meetings: { label: "First meetings with investors", steps: ["investors", "sim", "crm"] },
  deck_ready: { label: "A deck I'm proud to send", steps: ["deck", "sim"] },
  deck_feedback: { label: "Honest feedback before investors see it", steps: ["deck", "advisors"] },
  how_much: { label: "Knowing how much to raise", steps: ["dna", "dealroom"] },
  data_room: { label: "A data room investors can open", steps: ["dataroom"] },
  shortlist_calls: { label: "Funding calls I actually qualify for", steps: ["funding"] },
  application_ready: { label: "An application in before the deadline", steps: ["funding", "dataroom"] },
  understand_terms: { label: "Knowing what every clause means", steps: ["dealroom"] },
  fair_valuation: { label: "Knowing if the valuation is fair", steps: ["dealroom"] },
  advisor_check: { label: "Someone to check it with me", steps: ["advisors", "dealroom"] },
  hard_questions: { label: "Good answers to the hard questions", steps: ["sim"] },
  know_investor: { label: "Knowing what this investor backs", steps: ["investors", "sim"] },
  where_i_stand: { label: "Knowing where I stand", steps: ["dna"] },
};

export const WINS_FOR: Record<GoalKey, string[]> = {
  raise_first: ["investor_shortlist", "deck_ready", "first_meetings", "how_much"],
  raise_next: ["investor_shortlist", "data_room", "first_meetings", "deck_ready"],
  grant: ["shortlist_calls", "application_ready", "deck_ready"],
  deck: ["deck_ready", "deck_feedback", "first_meetings"],
  termsheet: ["understand_terms", "fair_valuation", "advisor_check"],
  meeting: ["hard_questions", "know_investor", "deck_ready"],
  explore: ["where_i_stand", "investor_shortlist", "shortlist_calls"],
};

/** The order to suggest tools in when the 30-day win doesn't settle it. */
const GOAL_STEPS: Record<GoalKey, StepKey[]> = {
  raise_first: ["dna", "deck", "investors", "sim"],
  raise_next: ["investors", "dataroom", "sim", "crm"],
  grant: ["funding", "dna", "deck"],
  deck: ["deck", "sim", "investors"],
  termsheet: ["dealroom", "advisors"],
  meeting: ["sim", "deck", "investors"],
  explore: ["dna", "deck", "investors"],
};

export const RAISING: { key: RaisingStatus; label: string }[] = [
  { key: "not_yet", label: "Not raising yet" },
  { key: "soon", label: "Raising in the next 3 months" },
  { key: "now", label: "Raising now" },
  { key: "term_sheet", label: "I have a term sheet" },
];

export const HEARD_FROM: { key: string; label: string }[] = [
  { key: "whatsapp", label: "WhatsApp" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "x", label: "X (Twitter)" },
  { key: "instagram", label: "Instagram" },
  { key: "tiktok", label: "TikTok" },
  { key: "youtube", label: "YouTube" },
  { key: "facebook", label: "Facebook" },
  { key: "google", label: "Google" },
  { key: "ai_chat", label: "ChatGPT, Claude or another assistant" },
  { key: "friend", label: "A friend" },
  { key: "event", label: "An event or accelerator" },
  { key: "other", label: "Somewhere else" },
];

export const STEPS: Record<StepKey, { tool: string; why: string; href: string; cta: string }> = {
  dna: { tool: "Founder DNA", why: "Investors back the founder first. Free: what kind of founder you are and how investors will read you.", href: "/agent0", cta: "Start Founder DNA" },
  deck: { tool: "Deck Doctor", why: "Reads every slide the way an investor does and rewrites the weak ones.", href: "/deck/review", cta: "Open Deck Doctor" },
  sim: { tool: "Pitch Simulator", why: "A practice meeting that pushes on your numbers.", href: "/simulation", cta: "Open the Simulator" },
  investors: { tool: "Investor Match", why: "Funds that have backed startups like yours, with the reason for each.", href: "/investor-agent", cta: "Open the Investor Match" },
  dataroom: { tool: "Founder Vault", why: "Your documents in one place, shared with one link.", href: "/project", cta: "Open the Founder Vault" },
  crm: { tool: "Investor tracker", why: "Every investor conversation and follow-up in one list.", href: "/crm", cta: "Open the tracker" },
  dealroom: { tool: "Deal Room", why: "Each clause in plain words, and what the numbers mean for you.", href: "/term-sheet", cta: "Open the Deal Room" },
  funding: { tool: "Funding calls", why: "Open grants, competitions and programmes, with deadlines.", href: "/opportunities", cta: "See funding calls" },
  advisors: { tool: "Advisors", why: "People who have raised before, to check your work with you.", href: "/advisors", cta: "Find an advisor" },
};

// ── SECTION: Answers → plan ──────────────────────────────────────────────────
export interface GoalAnswers {
  goal: GoalKey;
  goal_text?: string | null;
  win_30d?: string | null;
  win_30d_text?: string | null;
  raising_status?: RaisingStatus | null;
  heard_from?: string | null;
  heard_from_text?: string | null;
}

/** Pure: up to three tools, the first is where to start. */
export function planFor(a: Pick<GoalAnswers, "goal" | "win_30d">): StepKey[] {
  const fromWin = (a.win_30d && WINS[a.win_30d]?.steps) || [];
  const out: StepKey[] = [];
  for (const s of [...fromWin, ...(GOAL_STEPS[a.goal] ?? GOAL_STEPS.explore)]) if (!out.includes(s)) out.push(s);
  return out.slice(0, 3);
}

/** Pure: the order of Home's path checklist for this goal (goal's tools first). */
export function pathOrder(a: Pick<GoalAnswers, "goal" | "win_30d"> | null | undefined): PathKey[] {
  const base: PathKey[] = ["dna", "deck", "sim", "investors", "dataroom", "outreach"];
  if (!a) return base;
  const asPath = (s: StepKey): PathKey | null => (s === "crm" ? "outreach" : (base as string[]).includes(s) ? (s as PathKey) : null);
  const first = [...planFor(a), ...GOAL_STEPS[a.goal]].map(asPath).filter((k): k is PathKey => !!k);
  const out: PathKey[] = [];
  for (const k of [...first, ...base]) if (!out.includes(k)) out.push(k);
  return out;
}

/** Pure: the first tool in the founder's plan they haven't used yet (null when all are done). */
export function goalNext(a: Pick<GoalAnswers, "goal" | "win_30d">, done: Partial<Record<StepKey, boolean>>): StepKey | null {
  return planFor(a).find((k) => !done[k]) ?? null;
}

/** Pure: when the founder types the goal, the nearest choice. Never fails. */
export function guessGoal(text: string): GoalKey {
  const t = text.toLowerCase();
  if (/term ?sheet|\bsafe\b|valuation|clause|convertible|cap table/.test(t)) return "termsheet";
  if (/grant|competition|accelerator|incubator|prize|challenge|fellowship|programme|program\b/.test(t)) return "grant";
  if (/meeting|pitch(ing)? (to|day|event)|demo day|call with/.test(t)) return "meeting";
  if (/deck|slides|pitch deck/.test(t)) return "deck";
  if (/series [a-d]|next round|bridge|follow[- ]on|second round/.test(t)) return "raise_next";
  if (/rais|invest|fund|round|capital|money|angel|\bvc\b|pre-?seed|seed/.test(t)) return "raise_first";
  return "explore";
}

/** Pure: skip "where is your raise?" when the goal already says it. */
export function asksRaising(goal: GoalKey): boolean {
  return !["termsheet", "grant", "explore"].includes(goal);
}

export function raisingFor(goal: GoalKey): RaisingStatus | null {
  return goal === "termsheet" ? "term_sheet" : null;
}

const clip = (s: string | null | undefined, n: number) => {
  const v = (s ?? "").trim().replace(/\s+/g, " ");
  return v ? v.slice(0, n) : null;
};

/** Pure: the row to save, trimmed to the database's limits. */
export function toRow(userId: string, a: GoalAnswers) {
  return {
    user_id: userId,
    goal: a.goal,
    goal_text: clip(a.goal_text, 300),
    win_30d: a.win_30d && WINS[a.win_30d] ? a.win_30d : null,
    win_30d_text: clip(a.win_30d_text, 300),
    raising_status: a.raising_status ?? raisingFor(a.goal),
    heard_from: a.heard_from && HEARD_FROM.some((h) => h.key === a.heard_from) ? a.heard_from : null,
    heard_from_text: clip(a.heard_from_text, 120),
  };
}

// ── SECTION: Read and save ───────────────────────────────────────────────────
export type FounderGoal = GoalAnswers & { updated_at: string; practice_days?: number[] | null; practice_time?: string | null };

export async function loadGoal(): Promise<FounderGoal | null> {
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  // "Couldn't check who you are" isn't "no goal": that opened the questions, which can't be
  // closed, over the app of someone who had already answered them.
  if (userError) throw userError;
  if (!user) return null;
  const { data, error } = await supabase.from("founder_goals" as never).select("*").eq("user_id", user.id).maybeSingle();
  if (error) throw error;
  return (data as FounderGoal | null) ?? null;
}

export async function saveGoal(userId: string, a: GoalAnswers): Promise<void> {
  const { error } = await supabase.from("founder_goals" as never).upsert(toRow(userId, a) as never, { onConflict: "user_id" });
  if (error) throw error;
}

export function useFounderGoal(enabled = true) {
  return useQuery({ queryKey: ["founder-goal"], queryFn: loadGoal, enabled, staleTime: 5 * 60_000, retry: 1 });
}
