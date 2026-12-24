// ── One founder context for every agent and MyGee ──────────────────────────────
// Before this, each agent assembled its own partial picture (Deck Doctor read
// vault_identity, Investor Match read the profile and DNA, the Simulator read the
// deck review). Now they share one: the profile, Vault facts (identity, profile and
// MyGee's fact ledger, each with its source), conflicts between them, the latest
// Founder DNA, the latest Deck Doctor review and the Simulator's weak spots.
// A correction in one place (a fact fixed in MyGee, a new deck review) reaches all.
// Read-only; cached for a minute per user inside one function instance.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { collectFacts, type Fact, factsForPrompt, findConflicts } from "./gee/vault.ts";
import { deckBriefFromReview } from "./deck-core.ts";

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

export interface FounderContext {
  user_id: string;
  profile: { name: string | null; company: string | null; sector: string | null; stage: string | null; country: string | null; founder_type: string | null } | null;
  facts: Fact[];
  conflicts: Array<{ label: string; values: string[] }>;
  /** traits / room: Founder DNA v4 (six trait scores, and how investors read the strongest). */
  dna: { archetype: string | null; verdict: string | null; blind_spots: string[]; at: string; traits?: Record<string, { score: number; label: string }>; room?: string[] } | null;
  deck: { summary: string | null; concerns: string[]; score: number | null; at: string } | null;
  sim: { meetings: number; last_score: number | null; weak_areas: string[]; at: string | null };
  /** What the founder told MyGee they came to do (founder_goals). */
  goal: { goal: string; win_30d: string | null; raising: string | null } | null;
  /** The hub or accelerator cohort they're in now: what's next and what they were asked to do. */
  programme: { name: string; hub: string | null; day: number; days: number; next: string[]; actions: string[] } | null;
}

// Words for founder_goals keys (the browser's lib/goals.ts holds the same choices).
const GOAL_WORDS: Record<string, string> = {
  raise_first: "raise their first round", raise_next: "raise their next round", grant: "win a grant or competition",
  deck: "get their deck investor-ready", termsheet: "understand a term sheet they've received",
  meeting: "get ready for an investor meeting", explore: "look around",
};
const WIN_WORDS: Record<string, string> = {
  investor_shortlist: "a shortlist of investors who fit", first_meetings: "first meetings with investors",
  deck_ready: "a deck they're proud to send", deck_feedback: "honest feedback on the deck", how_much: "knowing how much to raise",
  data_room: "a data room investors can open", shortlist_calls: "funding calls they qualify for",
  application_ready: "an application in before the deadline", understand_terms: "knowing what every clause means",
  fair_valuation: "knowing if the valuation is fair", advisor_check: "someone to check the term sheet with",
  hard_questions: "good answers to the hard questions", know_investor: "knowing what the investor backs", where_i_stand: "knowing where they stand",
};
const RAISING_WORDS: Record<string, string> = { not_yet: "not raising yet", soon: "raising in the next 3 months", now: "raising now", term_sheet: "has a term sheet" };

const CACHE = new Map<string, { at: number; value: FounderContext }>();
const TTL_MS = 60_000;

/** The founder's live cohort, for prompts: names and dates only, no scores and nobody else's data. */
export async function loadProgramme(admin: SupabaseClient, uid: string): Promise<Row | null> {
  const { data } = await admin.rpc("cohort_context", { _user: uid });
  return (data as Row | null) ?? null;
}

/** Forget a founder's cached context (call after writing something it reads). */
export function forgetFounderContext(uid: string) { CACHE.delete(uid); }

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Builds the context from rows; kept separate from the queries so it can be tested. */
export function buildFounderContext(uid: string, rows: {
  identity?: Row | null; profile?: Row | null; ledger?: Row[]; dnaReport?: Row | null; dnaAt?: string | null;
  review?: Row | null; reviewAt?: string | null; simReports?: Row[]; simAt?: string | null; goal?: Row | null; programme?: Row | null;
}): FounderContext {
  const facts = collectFacts({ identity: rows.identity ?? null, profile: rows.profile ?? null, ledger: rows.ledger ?? [] });
  const p = rows.profile;
  const d = rows.dnaReport;
  const brief = rows.review ? deckBriefFromReview(rows.review) : null;
  const sims = rows.simReports ?? [];
  return {
    user_id: uid,
    profile: p ? { name: str(p.full_name), company: str(p.startup_name), sector: str(p.sector), stage: str(p.stage), country: str(p.country), founder_type: str(p.founder_type) } : null,
    facts,
    conflicts: findConflicts(facts).map((c) => ({ label: c.label, values: c.values.map((v) => v.value) })),
    dna: d ? {
      archetype: str(d.archetype) ?? str(d.type?.name) ?? null,
      // v3 reports: raise = { ready, money, why, before }
      verdict: d.raise && typeof d.raise === "object"
        ? `${d.raise.ready ? "ready to raise" : "not ready yet"}${str(d.raise.money) ? ` (${d.raise.money})` : ""}${str(d.raise.why) ? `: ${d.raise.why}` : ""}`.slice(0, 300)
        : null,
      // blind spots: the risks the report found in the founder's own answers
      blind_spots: String(d.version) === "4"
        // v4: what an investor reads into the founder's strongest traits
        ? (Array.isArray(d.room) ? d.room : []).map((r: Row) => str(r.reads)).filter(Boolean).slice(0, 3) as string[]
        : (Array.isArray(d.receipts) ? d.receipts : []).filter((r: Row) => r?.kind === "risk").map((r: Row) => str(r.means)).filter(Boolean).slice(0, 3) as string[],
      at: rows.dnaAt ?? "",
      ...(String(d.version) === "4" ? {
        traits: Object.fromEntries((Array.isArray(d.traits) ? d.traits : []).filter((t: Row) => str(t.key) && typeof t.score === "number")
          .map((t: Row) => [t.key, { score: t.score, label: str(t.label) ?? "Balanced" }])),
        room: (Array.isArray(d.room) ? d.room : []).filter((r: Row) => str(r.label))
          .map((r: Row) => `${r.label}: investors may think "${str(r.reads) ?? ""}" and ask "${str(r.question) ?? ""}"`).slice(0, 3),
      } : {}),
    } : null,
    deck: rows.review ? {
      summary: brief?.deck_summary ?? null, concerns: brief?.deck_concerns ?? [],
      score: typeof rows.review.health === "number" ? rows.review.health : null,
      at: rows.reviewAt ?? "",
    } : null,
    sim: {
      meetings: sims.length,
      last_score: typeof sims[0]?.score === "number" ? sims[0].score : null,
      weak_areas: [...new Set(sims.flatMap((r) => (r.dimensions ?? []).filter((x: Row) => x.score !== null && x.score < 50).map((x: Row) => String(x.label))))].slice(0, 4),
      at: rows.simAt ?? null,
    },
    goal: rows.goal && str(rows.goal.goal) ? {
      // a typed goal is the founder's own words; keep it short
      goal: (str(rows.goal.goal_text) ?? GOAL_WORDS[rows.goal.goal] ?? rows.goal.goal).slice(0, 300),
      win_30d: (str(rows.goal.win_30d_text) ?? WIN_WORDS[rows.goal.win_30d] ?? null)?.slice(0, 300) ?? null,
      raising: RAISING_WORDS[rows.goal.raising_status] ?? null,
    } : null,
    programme: rows.programme?.name ? {
      name: String(rows.programme.name).slice(0, 120), hub: str(rows.programme.hub), day: Number(rows.programme.day) || 0, days: Number(rows.programme.days) || 0,
      next: (rows.programme.next ?? []).map(String).slice(0, 3), actions: (rows.programme.actions ?? []).map(String).slice(0, 3),
    } : null,
  };
}

export async function loadFounderContext(admin: SupabaseClient, uid: string, opts: { fresh?: boolean } = {}): Promise<FounderContext> {
  const hit = CACHE.get(uid);
  if (!opts.fresh && hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const [identity, profile, ledger, dna, review, goal, programme] = await Promise.all([
    admin.from("vault_identity").select("profile,dna,updated_at").eq("user_id", uid).maybeSingle(),
    admin.from("founder_profiles").select("id,full_name,startup_name,website,country,sector,sub_vertical,stage,founder_type,business_model,target_customer_segment,traction_summary,impact_mission,monthly_revenue_range,funding_raised_range,target_raise_usd,operating_countries,created_at")
      .eq("user_id", uid).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    admin.from("gee_facts").select("*").eq("user_id", uid).is("deleted_at", null).order("created_at").limit(500),
    admin.from("agent0_sessions").select("created_at, agent0_reports(report_data, archetype)").eq("user_id", uid).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    admin.from("deck_reviews").select("result, created_at").eq("user_id", uid).eq("status", "done").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    admin.from("founder_goals").select("goal, goal_text, win_30d, win_30d_text, raising_status").eq("user_id", uid).maybeSingle(),
    loadProgramme(admin, uid).catch(() => null),
  ]);
  let simReports: Row[] = [];
  let simAt: string | null = null;
  const founderId = (profile.data as Row | null)?.id;
  if (founderId) {
    const { data } = await admin.from("simulation_sessions").select("reasoning_state, created_at").eq("founder_id", founderId).eq("status", "completed").order("created_at", { ascending: false }).limit(5);
    const done = (data ?? []).filter((s: Row) => s.reasoning_state?._report?.engine === "v2");
    simReports = done.map((s: Row) => s.reasoning_state._report).slice(0, 3);
    simAt = done[0]?.created_at ?? null;
  }
  const rep = (dna.data as Row | null)?.agent0_reports;
  const r0 = Array.isArray(rep) ? rep[0] : rep;
  const value = buildFounderContext(uid, {
    identity: identity.data as Row | null, profile: profile.data as Row | null, ledger: (ledger.data ?? []) as Row[],
    dnaReport: r0 ? { archetype: r0.archetype, ...(r0.report_data ?? {}) } : null, dnaAt: (dna.data as Row | null)?.created_at ?? null,
    review: (review.data as Row | null)?.result ?? null, reviewAt: (review.data as Row | null)?.created_at ?? null,
    simReports, simAt, goal: goal.error ? null : (goal.data as Row | null), programme,
  });
  CACHE.set(uid, { at: Date.now(), value });
  return value;
}

/**
 * The context as a compact block for a prompt. It is the founder's own data, but
 * deck text and facts can contain anything, so callers fence it like page text.
 */
export function contextForPrompt(c: FounderContext, opts: { maxChars?: number; include?: Array<"facts" | "dna" | "deck" | "sim"> } = {}): string {
  const inc = new Set(opts.include ?? ["facts", "dna", "deck", "sim"]);
  const parts: string[] = [];
  if (c.profile) parts.push(`Founder: ${[c.profile.name, c.profile.company && `of ${c.profile.company}`].filter(Boolean).join(" ")}; ${[c.profile.sector, c.profile.stage, c.profile.country].filter(Boolean).join(", ")}`);
  if (c.goal) parts.push(`Goal (the founder's own choice or words): ${c.goal.goal}${c.goal.win_30d ? `; a win in the next 30 days: ${c.goal.win_30d}` : ""}${c.goal.raising ? `; ${c.goal.raising}` : ""}`);
  if (c.programme) parts.push(`Programme: ${c.programme.name}${c.programme.hub ? ` by ${c.programme.hub}` : ""}, day ${c.programme.day} of ${c.programme.days}.${c.programme.next.length ? ` Next milestones: ${c.programme.next.join("; ")}.` : ""}${c.programme.actions.length ? ` Asked by the programme: ${c.programme.actions.join("; ")}.` : ""}`);
  if (inc.has("facts") && c.facts.length) parts.push(`Facts (with sources):\n${factsForPrompt(c.facts)}`);
  if (inc.has("facts") && c.conflicts.length) parts.push(`These facts disagree, don't pick one: ${c.conflicts.map((x) => `${x.label} (${x.values.join(" vs ")})`).join("; ")}`);
  if (inc.has("dna") && c.dna) {
    const traits = c.dna.traits ? Object.entries(c.dna.traits).map(([k, t]) => `${k} ${t.label} (${t.score})`).join(", ") : "";
    parts.push(`Founder DNA: ${[c.dna.archetype, c.dna.verdict && `raise verdict: ${c.dna.verdict}`, traits && `traits: ${traits}`].filter(Boolean).join("; ")}${c.dna.room?.length ? `\nIn an investor meeting: ${c.dna.room.join("; ")}` : c.dna.blind_spots.length ? `; blind spots: ${c.dna.blind_spots.join("; ")}` : ""}`);
  }
  if (inc.has("deck") && c.deck) parts.push(`Latest deck review: ${c.deck.summary ?? ""}${c.deck.concerns.length ? ` Concerns: ${c.deck.concerns.join("; ")}` : ""}`);
  if (inc.has("sim") && c.sim.meetings) parts.push(`Pitch practice: ${c.sim.meetings} meeting(s)${c.sim.last_score != null ? `, last score ${c.sim.last_score}` : ""}${c.sim.weak_areas.length ? `; weak on ${c.sim.weak_areas.join(", ")}` : ""}`);
  const out = parts.join("\n");
  const max = opts.maxChars ?? 6000;
  return out.length > max ? `${out.slice(0, max)}…` : out;
}
