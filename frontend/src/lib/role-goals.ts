// ── Goals for investors, accelerators and advisors ──────────────────────────
// Founders have lib/goals.ts (founder_goals). Everyone else answers MyGee's
// questions on first sign-in too (components/onboarding/RoleOnboarding.tsx),
// saved in user_goals (20261231470000_user_goals.sql). This file holds each
// audience's choices, turns a goal into a three-step plan and reads/saves the
// row. The plan logic is pure and tested (src/test/role-goals.test.ts).
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

export type Audience = "investor" | "accelerator" | "advisor";

export interface RoleStep { tool: string; why: string; href: string }
interface Choice { key: string; label: string }

// ── SECTION: Plan steps ──────────────────────────────────────────────────────
export const ROLE_STEPS: Record<string, RoleStep> = {
  thesis: { tool: "Your thesis", why: "Sectors, stages, places and cheque. Every list on Home reads it.", href: "/investor/dashboard?thesis=edit" },
  fits: { tool: "Rounds that fit you", why: "Startup rounds of the last 30 days in your thesis, with why each fits.", href: "/investor/dashboard" },
  deals: { tool: "Deals", why: "Every African startup round we've read, with its source.", href: "/market-intelligence?tab=deals" },
  trends: { tool: "Funding trends", why: "Where the money is going, by stage, country and sector.", href: "/market-intelligence?tab=pulse" },
  leads: { tool: "Lead investors", why: "Who leads rounds, at which stage, and who has gone quiet.", href: "/market-intelligence?tab=leads" },
  coinvestors: { tool: "Co-investors", why: "Who invests with whom, and who joins whose leads.", href: "/market-intelligence?tab=coinvestors" },
  your_list: { tool: "Your list", why: "Companies you saved or put in your pipeline, with news since their last round.", href: "/investor/dashboard#your-list" },
  founders: { tool: "Founders raising now", why: "Founders on VenturePrep who chose to be seen by investors, ranked by your thesis.", href: "/investor/dashboard#home-founders-h" },
  fund: { tool: "Your fund", why: "Claim your fund so its rounds are confirmed and founders can find you.", href: "/investor/dashboard#home-fund-h" },
  cohort: { tool: "Your cohort", why: "Invite founders and see how investor-ready each one is.", href: "/portal" },
  programmes: { tool: "Picked by programmes", why: "Startups other accelerators and competitions just picked.", href: "/investor/dashboard" },
  advisor_profile: { tool: "Your advisor profile", why: "What founders see before they book you.", href: "/advisor/panel?tab=profile" },
  shared: { tool: "Shared with you", why: "Deck reviews and practice debriefs founders asked you to comment on.", href: "/advisor/panel?tab=shared" },
  jobs: { tool: "Your sessions", why: "Requests from founders, and the work you've delivered.", href: "/advisor/panel" },
  insights: { tool: "Articles", why: "Write what you know; founders read it in Insights.", href: "/advisor/panel?tab=insights" },
  market_advisor: { tool: "Market", why: "Rounds and investors, so your advice is current.", href: "/market-intelligence" },
};

// ── SECTION: Choices per audience ────────────────────────────────────────────
export const KINDS: Choice[] = [
  { key: "VC", label: "Venture capital fund" },
  { key: "Angel", label: "Angel or angel network" },
  { key: "DFI", label: "Development finance (DFI)" },
  { key: "Family Office", label: "Family office" },
  { key: "Accelerator", label: "Accelerator or incubator" },
  { key: "Corporate", label: "Corporate investor" },
  { key: "Impact fund", label: "Impact fund" },
];

export const ROLE_GOALS: Record<Audience, (Choice & { steps: string[] })[]> = {
  investor: [
    { key: "find_deals", label: "Find deals that fit my thesis", steps: ["thesis", "fits", "deals"] },
    { key: "meet_founders", label: "Get founders who fit to come to me", steps: ["thesis", "fund", "founders"] },
    { key: "follow_market", label: "Follow the African funding market", steps: ["trends", "leads", "deals"] },
    { key: "find_coinvestors", label: "Find co-investors", steps: ["coinvestors", "leads", "thesis"] },
    { key: "track_companies", label: "Keep track of companies I watch", steps: ["your_list", "fits", "deals"] },
  ],
  accelerator: [
    { key: "find_startups", label: "Find startups for my next cohort", steps: ["thesis", "programmes", "founders"] },
    { key: "cohort_ready", label: "Get my cohort investor-ready", steps: ["cohort", "coinvestors", "leads"] },
    { key: "track_cohort", label: "Track how my cohort is doing", steps: ["cohort", "your_list", "deals"] },
    { key: "demo_day", label: "Bring the right investors to demo day", steps: ["leads", "coinvestors", "cohort"] },
  ],
  advisor: [
    { key: "find_founders", label: "Find founders to help", steps: ["advisor_profile", "jobs", "shared"] },
    { key: "paid_sessions", label: "Get paid sessions", steps: ["advisor_profile", "jobs", "insights"] },
    { key: "review_work", label: "Review decks and pitches", steps: ["shared", "jobs", "advisor_profile"] },
    { key: "publish", label: "Share what I know", steps: ["insights", "advisor_profile", "market_advisor"] },
  ],
};

/** "Where are you now?" per audience (stored in user_goals.stage). Investors answer the kind instead. */
export const ROLE_STAGE: Record<Exclude<Audience, "investor">, { q: string; options: Choice[] }> = {
  accelerator: {
    q: "Where is your programme right now?",
    options: [
      { key: "recruiting", label: "Recruiting the next cohort" },
      { key: "running", label: "A cohort is running" },
      { key: "demo_day", label: "Demo day is coming" },
      { key: "between", label: "Between cohorts" },
    ],
  },
  advisor: {
    q: "Where do founders get the most from you?",
    options: [
      { key: "fundraising", label: "Fundraising strategy" },
      { key: "deck", label: "Decks and storytelling" },
      { key: "financials", label: "Financial models" },
      { key: "legal", label: "Term sheets and legal" },
      { key: "go_to_market", label: "Go-to-market" },
    ],
  },
};

/** The weekly slot MyGee offers to put in the calendar, per audience. */
export const SLOT: Record<Audience | "founder", { title: string; minutes: number; href: string; days: number[]; time: string }> = {
  founder: { title: "Pitch practice with VenturePrep", minutes: 20, href: "/simulation", days: [1, 3, 5], time: "19:00" },
  investor: { title: "Deal review with VenturePrep", minutes: 30, href: "/investor/dashboard", days: [1], time: "08:30" },
  accelerator: { title: "Cohort check-in with VenturePrep", minutes: 30, href: "/portal", days: [1], time: "09:00" },
  advisor: { title: "Office hours with VenturePrep", minutes: 30, href: "/advisor/panel", days: [3], time: "17:00" },
};

// ── SECTION: Pure logic ──────────────────────────────────────────────────────
/** Pure: who answers which questions. Admins none; investors become accelerators when they say so. */
export function audienceFor(role: string | null | undefined, investorType?: string | null): Audience | "founder" | null {
  if (role === "founder") return "founder";
  if (role === "advisor") return "advisor";
  if (role === "investor") return (investorType ?? "").toLowerCase().startsWith("accelerat") ? "accelerator" : "investor";
  return null;
}

/** Pure: the plan for a goal: three steps, the first is where to start. Unknown goal → the audience's first. */
export function rolePlan(audience: Audience, goal: string | null | undefined, hasThesis = false): string[] {
  const g = ROLE_GOALS[audience].find((x) => x.key === goal) ?? ROLE_GOALS[audience][0];
  // A thesis already saved (e.g. drafted by MyGee during onboarding) moves "Your thesis" to the end.
  if (!hasThesis || !g.steps.includes("thesis")) return g.steps;
  return [...g.steps.filter((s) => s !== "thesis"), "thesis"];
}

/** Pure: a typed goal → the nearest choice. Never fails. */
export function guessRoleGoal(audience: Audience, text: string): string {
  const t = text.toLowerCase();
  const hit = (re: RegExp, key: string) => (re.test(t) ? key : null);
  const found = audience === "investor"
    ? hit(/co-?invest|syndicat|partner/, "find_coinvestors") ?? hit(/trend|market|data|report|follow/, "follow_market")
      ?? hit(/inbound|come to me|founders? (find|reach)|be found/, "meet_founders") ?? hit(/track|watch|portfolio|pipeline/, "track_companies")
    : audience === "accelerator"
      ? hit(/demo ?day|investors? to/, "demo_day") ?? hit(/ready|prepare|train/, "cohort_ready") ?? hit(/track|progress|monitor/, "track_cohort")
      : hit(/paid|earn|income|book/, "paid_sessions") ?? hit(/review|deck|pitch|feedback/, "review_work") ?? hit(/write|article|publish|share/, "publish");
  return found ?? ROLE_GOALS[audience][0].key;
}

// ── SECTION: Read and save ───────────────────────────────────────────────────
export interface UserGoal {
  audience: Audience;
  goal: string;
  goal_text: string | null;
  stage: string | null;
  win: string | null;
  win_text: string | null;
  heard_from: string | null;
  heard_from_text: string | null;
  practice_days: number[] | null;
  practice_time: string | null;
  updated_at?: string;
}

const clip = (s: string | null | undefined, n: number) => { const v = (s ?? "").trim().replace(/\s+/g, " "); return v ? v.slice(0, n) : null; };

/** Pure: the row to save, trimmed to the database's limits. */
export function toUserGoalRow(userId: string, g: Omit<UserGoal, "updated_at">) {
  const key = (s: string | null | undefined) => (s && /^[a-z_]{2,30}$/.test(s) ? s : null);
  return {
    user_id: userId, audience: g.audience, goal: key(g.goal) ?? ROLE_GOALS[g.audience][0].key, goal_text: clip(g.goal_text, 300),
    stage: key(g.stage), win: key(g.win), win_text: clip(g.win_text, 300), heard_from: key(g.heard_from), heard_from_text: clip(g.heard_from_text, 120),
    practice_days: g.practice_days?.length ? [...new Set(g.practice_days.filter((d) => d >= 0 && d <= 6))].sort() : null,
    practice_time: g.practice_time && /^([01]\d|2[0-3]):[0-5]\d$/.test(g.practice_time) ? g.practice_time : null,
  };
}

export async function loadUserGoal(): Promise<UserGoal | null> {
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  // "Couldn't check who you are" isn't "no goal": that opened the questions, which can't be
  // closed, over the app of someone who had already answered them.
  if (userError) throw userError;
  if (!user) return null;
  const { data, error } = await supabase.from("user_goals" as never).select("*").eq("user_id", user.id).maybeSingle();
  if (error) throw error;
  return (data as UserGoal | null) ?? null;
}

export async function saveUserGoal(userId: string, g: Omit<UserGoal, "updated_at">): Promise<void> {
  const { error } = await supabase.from("user_goals" as never).upsert(toUserGoalRow(userId, g) as never, { onConflict: "user_id" });
  if (error) throw error;
}

/** Saves only the calendar slot (after the goal row exists). */
export async function savePractice(table: "user_goals" | "founder_goals", userId: string, days: number[] | null, time: string | null): Promise<void> {
  const { error } = await supabase.from(table as never).update({ practice_days: days?.length ? days : null, practice_time: days?.length ? time : null } as never).eq("user_id", userId);
  if (error) throw error;
}

export function useUserGoal(enabled = true) {
  return useQuery({ queryKey: ["user-goal"], queryFn: loadUserGoal, enabled, staleTime: 5 * 60_000, retry: 1 });
}
