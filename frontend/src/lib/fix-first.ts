// ── Fix this first: one list from Founder DNA, Deck Doctor and the Simulator ─
// Pure ranking over the founder's own latest results; nothing is invented. A topic
// that shows up in both the deck and the pitch comes first, because an investor will
// meet it twice. Loading lives at the bottom (RLS keeps rows private).
import { supabase } from "@/lib/supabase";
import { groupDeckFindings } from "@/lib/deck-findings";
import type { MapRow, SlideCard } from "../../../supabase/functions/_shared/deck-core";

export type FixSource = "sim" | "deck" | "dna";
export type Topic = "problem" | "market" | "traction" | "money" | "team" | "ask" | "competition" | "customers";
export interface FixItem {
  id: string; title: string; detail: string; why: string; sources: FixSource[];
  href: string; cta: string; points: number;
  /** A Founder DNA to-do the founder can tick. */
  dnaId?: string;
}
export interface DnaFixRow { id: string; text: string; done_at: string | null; session_id: string; idx: number; tool?: string | null }
export interface SimResult { dimensions: { key: string; label: string; weight: number; score: number | null; feedback?: string }[] }
export interface DeckResult { cards: SlideCard[]; rows: MapRow[] }
export interface FixInput { dna: DnaFixRow[]; deck: DeckResult | null; sim: SimResult | null }

const TOPIC_NAME: Record<Topic, string> = {
  problem: "The problem", market: "Your market", traction: "Traction", money: "Your unit economics", team: "Your team",
  ask: "What you're asking for", competition: "Competition", customers: "How you get customers",
};
const SIM_TOPIC: Record<string, Topic> = {
  problem_insight: "problem", early_signal: "traction", market: "market", founder_team: "team", ask: "ask", traction: "traction",
  customers_gtm: "customers", unit_economics: "money", team: "team", round: "ask", growth_metrics: "traction", gtm_efficiency: "customers",
  moat: "competition", plan: "ask", scale_metrics: "traction", efficiency: "money", market_position: "competition", org: "team", profitability: "money",
};
const DECK_TOPIC: Record<string, Topic> = {
  problem: "problem", why_now: "market", market: "market", traction: "traction", business_model: "money", financials: "money",
  gtm: "customers", competition: "competition", team: "team", ask: "ask",
};
const DNA_TOOL: Record<string, { cta: string; href: string }> = {
  simulation: { cta: "Practise it", href: "/simulation" }, deck: { cta: "Open Deck Doctor", href: "/deck/review" },
  vault: { cta: "Open Founder Vault", href: "/project" }, deal: { cta: "Open Deal Room", href: "/term-sheet" },
  investor_agent: { cta: "Open Investor Match", href: "/investor-agent" }, funding: { cta: "See funding calls", href: "/opportunities" },
  tracker: { cta: "Open Investor tracker", href: "/crm" }, events: { cta: "See events", href: "/sessions" },
};
const DECK_HREF = "/deck/review", SIM_HREF = "/simulation";

/** Everything worth fixing, biggest first. */
export function rankFixes({ dna, deck, sim }: FixInput): FixItem[] {
  const out: FixItem[] = [];
  const byTopic = new Map<Topic, FixItem>();

  for (const d of sim?.dimensions ?? []) {
    if (d.score === null || d.score >= 70 || !(d.weight > 0)) continue;
    const item: FixItem = {
      id: `sim:${d.key}`, title: d.label, sources: ["sim"], href: SIM_HREF, cta: "Practise it",
      detail: d.feedback?.trim() || "Your answers here were thin in your last practice meeting.",
      why: `You scored ${Math.round(d.score)} out of 100 here in practice. It's ${Math.round(d.weight)}% of the meeting at your stage.`,
      points: (d.score < 50 ? 50 : 25) + d.weight,
    };
    out.push(item);
    const t = SIM_TOPIC[d.key], old = t && byTopic.get(t);
    if (t && (!old || old.points < item.points)) byTopic.set(t, item);
  }

  if (deck) {
    const g = groupDeckFindings(deck.cards, deck.rows);
    const jobsOf = (n: number | null) => deck.cards.find((c) => c.n === n)?.jobs ?? [];
    const add = (f: { slide: number | null; title: string; detail: string }, points: number, why: string) => {
      const row = f.slide === null ? deck.rows.find((r) => f.title === `Missing: ${r.label}`) : undefined;
      const topic = (row ? [row.job] : jobsOf(f.slide)).map((j) => DECK_TOPIC[j]).find((t) => t && byTopic.get(t));
      const same = topic && byTopic.get(topic);
      if (same) {
        if (same.sources.includes("deck")) return; // one topic, one line
        same.sources.push("deck"); same.points += 30; same.title = TOPIC_NAME[topic!];
        same.why = "It came up in your deck and again in your practice meeting.";
        same.detail = f.slide === null ? `Your deck has no slide for it. ${same.detail}` : `Slide ${f.slide}: ${f.detail} ${same.detail}`;
        return;
      }
      out.push({ id: `deck:${f.slide ?? row?.job ?? f.title}:${f.title}`, title: f.title, detail: f.detail, why, sources: ["deck"], href: DECK_HREF, cta: "Open Deck Doctor", points });
    };
    for (const f of g.critical) add(f.slide === null ? { ...f, detail: "Your deck has no slide for this. Deck Doctor has a draft for it." } : f, f.slide === null ? 65 : 60, f.slide === null ? "Investors expect this slide at your stage." : "This slide doesn't do its job yet.");
    for (const f of g.important) add(f, 40, "An investor is likely to stop here.");
  }

  for (const f of dna) {
    if (f.done_at) continue;
    const t = (f.tool && DNA_TOOL[f.tool]) || { cta: "See your report", href: "/agent0" };
    out.push({ id: `dna:${f.id}`, dnaId: f.id, title: f.text, detail: "", why: "From your Founder DNA.", sources: ["dna"], points: 30 - f.idx, ...t });
  }
  return out.sort((a, b) => b.points - a.points);
}

/** Tools with no result yet, so the founder knows what the list can't see. */
export function unchecked(i: { dnaAny: boolean; deck: unknown; sim: unknown }): { label: string; href: string }[] {
  return [
    !i.dnaAny && { label: "Take Founder DNA", href: "/agent0" },
    !i.deck && { label: "Check your deck", href: DECK_HREF },
    !i.sim && { label: "Practise your pitch", href: SIM_HREF },
  ].filter(Boolean) as { label: string; href: string }[];
}

export async function loadFixInput(): Promise<FixInput> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { dna: [], deck: null, sim: null };
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const [dna, deck, sim] = await Promise.all([
    (supabase.from("dna_fixes" as any) as any).select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(12),
    (supabase.from("deck_reviews" as any) as any).select("cards:result->cards, rows:result->map->rows").eq("user_id", user.id).eq("status", "done").order("created_at", { ascending: false }).limit(1),
    (supabase.from("simulation_sessions" as any) as any).select("dimensions:reasoning_state->_report->dimensions").eq("user_id", user.id).eq("status", "completed").order("updated_at", { ascending: false }).limit(1),
  ]);
  /* eslint-enable @typescript-eslint/no-explicit-any */
  const failed = dna.error ?? deck.error ?? sim.error;
  if (failed) throw failed;
  const rows = (dna.data ?? []) as DnaFixRow[];
  const d = deck.data?.[0], s = sim.data?.[0];
  return {
    dna: rows.filter((f) => f.session_id === rows[0].session_id).sort((a, b) => a.idx - b.idx),
    deck: d && Array.isArray(d.cards) ? { cards: d.cards, rows: Array.isArray(d.rows) ? d.rows : [] } : null,
    sim: s && Array.isArray(s.dimensions) ? { dimensions: s.dimensions } : null,
  };
}
