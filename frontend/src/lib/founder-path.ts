// ── Founder path: what's done, what's next, where you left off ───────────────
// Reads the founder's own rows (RLS keeps them private) to build Home's
// "Your path to investor-ready" checklist, the next step, "Continue where you
// left off", score history and saved funding deadlines.
import { supabase } from "@/lib/supabase";
import { loadDraft } from "@/lib/founder-dna";
import { loadGoal, pathOrder, goalNext, STEPS, type FounderGoal, type StepKey } from "@/lib/goals";
import { G_SKETCH } from "@/content/g-copy";
import { nairobiDay } from "@/lib/tz";
import { funnelFrom, type Funnel } from "@/lib/sketch";

export type PathKey = "dna" | "deck" | "sim" | "investors" | "dataroom" | "outreach";

export interface PathStep {
  key: PathKey;
  label: string;
  why: string;
  href: string;
  cta: string;
  done: boolean;
}

/** What Home's "Your next step" card shows: a path step, or a tool from the goal's plan. */
export interface NextStep { key: string; label: string; why: string; href: string; cta: string }

/** `open`: started and not finished, so it belongs in this week's list. */
export interface ContinueItem { label: string; detail: string; href: string; open?: boolean }

export interface FounderPath {
  steps: PathStep[];
  next: NextStep | null;
  /** The founder's goal (founder_goals), which tools they've used, and their tracker as a funnel. */
  goal: FounderGoal | null;
  done: Record<StepKey, boolean>;
  funnel: Funnel | null;
  doneCount: number;
  continueItems: ContinueItem[];
  history: { score: number; at: string }[];
  deadlines: { id: string; title: string; deadline: string | null; href: string }[];
  followUps: { id: string; name: string; due: string }[];
}

type Counts = Record<PathKey, number>;

/**
 * Pure: the ordered checklist from counts. The first undone step is "next".
 * `order` (from the founder's goal, lib/goals.ts pathOrder) puts the tools for
 * that goal first; without it the order is DNA → deck → simulator → investors.
 */
export function buildPath(c: Counts, order?: PathKey[]): { steps: PathStep[]; next: PathStep | null; doneCount: number } {
  const all: PathStep[] = [
    { key: "dna", label: "Know where you stand", why: "Founder DNA: investors back the founder first. Free, and every other tool uses it.", href: "/agent0", cta: "Start Founder DNA", done: c.dna > 0 },
    { key: "deck", label: "Fix your deck", why: "Deck Doctor reads every slide the way an investor does.", href: "/deck/review", cta: "Open Deck Doctor", done: c.deck > 0 },
    { key: "sim", label: "Practise the hard questions", why: "The Simulator pushes on your numbers before a real investor does.", href: "/simulation", cta: "Open the Simulator", done: c.sim > 0 },
    { key: "investors", label: "Find investors who fit", why: "The Investor Match shortlists funds for your sector, stage and country.", href: "/investor-agent", cta: "Open the Investor Match", done: c.investors > 0 },
    { key: "dataroom", label: "Share a data room", why: "Put your documents in the Vault and share one link with investors.", href: "/project", cta: "Open the Founder Vault", done: c.dataroom > 0 },
    { key: "outreach", label: "Track your outreach", why: "Keep every investor conversation and follow-up in one place.", href: "/crm", cta: "Open the investor tracker", done: c.outreach > 0 },
  ];
  const rank = (k: PathKey) => { const i = order?.indexOf(k) ?? -1; return i < 0 ? 99 + all.findIndex((s) => s.key === k) : i; };
  const steps = order ? [...all].sort((a, b) => rank(a.key) - rank(b.key)) : all;
  const next = steps.find((s) => !s.done) ?? null;
  return { steps, next, doneCount: steps.filter((s) => s.done).length };
}

async function count(table: string, column: string, value: string): Promise<number> {
  const { count: n, error } = await supabase.from(table as never).select("id", { count: "exact", head: true }).eq(column, value);
  return error ? 0 : n ?? 0;
}

const ago = (iso: string) => {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};

export async function loadFounderPath(): Promise<FounderPath | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const uid = user.id;

  const [dnaRes, deckRes, simRes, invRes, shareRes, profRes, histRes, savedRes, geeRes, goal, dealRes, adviceRes] = await Promise.all([
    supabase.from("agent0_sessions" as never).select("id, created_at, agent0_reports(archetype)").eq("user_id", uid).order("created_at", { ascending: false }).limit(10),
    supabase.from("deck_reviews" as never).select("id, title, created_at").eq("user_id", uid).eq("status", "done").order("created_at", { ascending: false }).limit(1),
    supabase.from("simulation_sessions" as never).select("id, status, created_at").eq("user_id", uid).order("created_at", { ascending: false }).limit(1),
    count("investor_agent_runs", "user_id", uid),
    count("dataroom_shares", "user_id", uid),
    supabase.from("founder_profiles").select("id").eq("user_id", uid).maybeSingle(),
    supabase.from("readiness_history" as never).select("score, created_at").eq("user_id", uid).order("created_at", { ascending: true }).limit(60),
    supabase.from("saved_opportunities" as never).select("opportunity_id, opportunities(id, title, deadline, application_url, source_url)").eq("user_id", uid).limit(20),
    // applications tracked with MyGee: one list of deadlines
    supabase.from("gee_applications" as never).select("id, name, url, deadline, status").eq("user_id", uid).is("deleted_at", null)
      .not("deadline", "is", null).not("status", "in", "(submitted,successful,unsuccessful,withdrawn,not_eligible)").limit(20),
    loadGoal().catch(() => null),
    count("deal_files", "user_id", uid),
    count("report_shares", "founder_id", uid),
  ]);

  const founderId = (profRes.data as { id: string } | null)?.id;
  let outreach = 0;
  let funnel: Funnel | null = null;
  let advisorRequests = 0;
  let followUps: FounderPath["followUps"] = [];
  if (founderId) {
    const [crm, req] = await Promise.all([
      supabase.from("crm_investor_entries" as never).select("stage_id").eq("founder_id", founderId).limit(1000),
      count("advisor_requests", "founder_id", founderId),
    ]);
    const crmRows = (crm.error ? [] : crm.data ?? []) as { stage_id: string | null }[];
    outreach = crmRows.length;
    funnel = funnelFrom(crmRows);
    advisorRequests = req;
    const { data: fu } = await supabase.from("crm_investor_entries" as never)
      .select("id, name, organization, next_follow_up").eq("founder_id", founderId)
      .not("next_follow_up", "is", null).lte("next_follow_up", nairobiDay(6)).order("next_follow_up").limit(10);
    followUps = ((fu ?? []) as any[]).map((r) => ({ id: r.id, name: r.organization || r.name || "Investor", due: r.next_follow_up }));
  }

  const dna = ((dnaRes.data ?? []) as any[]).filter((s) => {
    const r = Array.isArray(s.agent0_reports) ? s.agent0_reports[0] : s.agent0_reports;
    return r?.archetype && !/^(Generating|Processing)/.test(r.archetype);
  });
  const deck = (deckRes.data ?? []) as any[];
  const sim = (simRes.data ?? []) as any[];
  const path = buildPath({
    dna: dna.length, deck: deck.length, sim: sim.length, investors: invRes, dataroom: shareRes, outreach,
  }, goal ? pathOrder(goal) : undefined);
  const done: Record<StepKey, boolean> = {
    dna: dna.length > 0, deck: deck.length > 0, sim: sim.length > 0, investors: invRes > 0, dataroom: shareRes > 0,
    crm: outreach > 0, dealroom: dealRes > 0, funding: ((savedRes.data ?? []) as unknown[]).length > 0, advisors: adviceRes + advisorRequests > 0,
  };
  // With a goal, the next step is the first tool of the goal's plan not yet used
  // (a term-sheet founder is sent to the Deal Room, not Founder DNA); after that, the path.
  const g = goal ? goalNext(goal, done) : null;
  const next: NextStep | null = g
    ? { key: g, label: G_SKETCH[g]?.title ?? STEPS[g].tool, why: `${STEPS[g].tool}: ${STEPS[g].why}`, href: STEPS[g].href, cta: STEPS[g].cta }
    : path.next;

  const continueItems: ContinueItem[] = [];
  const draft = loadDraft();
  if (draft.step > 0) continueItems.push({ label: "Finish your Founder DNA", detail: `${draft.step} questions answered`, href: "/agent0", open: true });
  if (deck[0]) continueItems.push({ label: `Deck review: ${deck[0].title || "your deck"}`, detail: `Reviewed ${ago(deck[0].created_at)}`, href: `/deck/review?id=${deck[0].id}` });
  if (sim[0]) {
    const finished = sim[0].status === "completed";
    continueItems.push({ label: finished ? "Your last practice meeting" : "Finish your practice meeting", detail: `${finished ? "Finished" : "Started"} ${ago(sim[0].created_at)}`, href: "/simulation", open: !finished });
  }

  const today = nairobiDay();
  const saved = ((savedRes.data ?? []) as any[]).map((r) => r.opportunities).filter(Boolean);
  const savedLinks = new Set(saved.map((o) => String(o.application_url || o.source_url || "").replace(/[?#].*$/, "").toLowerCase()).filter(Boolean));
  const tracked = ((geeRes.data ?? []) as any[])
    .filter((a) => !a.url || !savedLinks.has(String(a.url).replace(/[?#].*$/, "").toLowerCase()))
    .map((a) => ({ id: `gee-${a.id}`, title: a.name, deadline: a.deadline, application_url: a.url, source_url: null }));
  const deadlines = [...saved, ...tracked]
    .filter((o) => o && (!o.deadline || o.deadline >= today))
    .sort((a, b) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999"))
    .slice(0, 8)
    .map((o) => ({ id: o.id, title: o.title, deadline: o.deadline, href: o.application_url || o.source_url || "/opportunities" }));

  return {
    steps: path.steps, next, doneCount: path.doneCount, continueItems, goal, done, funnel,
    history: ((histRes.data ?? []) as any[]).map((h) => ({ score: Number(h.score), at: h.created_at })),
    deadlines, followUps,
  };
}

// ── Readiness score: what would raise it ──────────────────────────────────────
// Same weights as cloud-routes' /dashboard/readiness (DNA 20, deck 40, sim 40).
const PILLARS = [
  { key: "dna", label: "Founder DNA", max: 20, start: "Take Founder DNA", improve: "Retake Founder DNA after you've worked on its advice", href: "/agent0" },
  { key: "deck", label: "Deck Doctor", max: 40, start: "Get your deck reviewed", improve: "Upload a new version of your deck", href: "/deck/review" },
  { key: "simulator", label: "Pitch Simulator", max: 40, start: "Finish a practice meeting", improve: "Do another practice meeting", href: "/simulation" },
] as const;

export interface RaiseTip { label: string; points: number; href: string }

/** Pure: the biggest gains first, from readiness.dimensions (0–100 each). */
export function raiseTips(dims: Record<string, number | undefined> | null | undefined): RaiseTip[] {
  const out: RaiseTip[] = [];
  for (const p of PILLARS) {
    const v = dims?.[p.key];
    if (v == null) out.push({ label: p.start, points: p.max, href: p.href });
    else {
      const gap = Math.round(p.max * (100 - Math.max(0, Math.min(100, v))) / 10) / 10;
      if (gap >= 1) out.push({ label: p.improve, points: gap, href: p.href });
    }
  }
  return out.sort((a, b) => b.points - a.points);
}
