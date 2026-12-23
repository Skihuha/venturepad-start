// ── What to offer, and why, when a founder runs out ──────────────────────────
// The buying window opens with the founder's own work and one recommended
// package (docs/PAGE_FRAMEWORK.md). Everything said here comes from rows the
// founder owns; when there's no result yet, the line says what we'd do together.
import { supabase } from "@/lib/supabase";
import { nairobiDay, nairobiDayOf } from "@/lib/tz";
import type { GoalKey } from "@/lib/goals";
import type { Product, Unit } from "@/lib/billing";

export interface Work { deck?: { title: string; health: number } | null; sim?: { score: number } | null; goal?: GoalKey | null }

/** Pure: the package that fits what they ran out of and what they're working towards. */
export function recommend(products: Product[], need?: Unit | null, goal?: GoalKey | null): Product | undefined {
  const want = need === "termsheet" || need === "practice" || (!need && goal === "termsheet") ? "deal"
    : need === "dna" || need === "meeting" || goal === "meeting" ? "pitch"
    : "day";
  const has = (p?: Product) => !!p && (!need || (p.allowances[need] ?? 0) > 0);
  const pick = products.find((p) => p.id === want);
  return has(pick) ? pick : products.find(has) ?? products[0];
}

/** Pure: the opening line, from the founder's own results. */
export function offerCopy(need: Unit | null | undefined, w: Work | null | undefined): { title: string; line: string } {
  switch (need) {
    case "deck": return w?.deck
      ? { title: "Let's check your deck again", line: `"${w.deck.title}" scored ${w.deck.health} out of 100 last time. Make your changes and I'll read it again, slide by slide.` }
      : { title: "Let's go through your deck", line: "I'll read every slide the way an investor would and rewrite the weak ones with you." };
    case "meeting": return w?.sim
      ? { title: "Let's practise that pitch again", line: `Your last practice scored ${w.sim.score} out of 100. Go again on the questions that caught you out.` }
      : { title: "Let's practise your pitch", line: "A practice investor pushes on your numbers, then I show you where you lost them." };
    case "investor": return { title: "Let's look at more investors", line: "Who they've backed, who to write to first, and why they fit you." };
    case "termsheet": return { title: "Let's read your term sheet", line: "Each clause in plain words, and what the numbers mean for you." };
    case "practice": return { title: "Let's practise the negotiation", line: "Try your answers on a practice investor before the real call." };
    case "dna": return { title: "Let's do your Founder DNA again", line: "See what's changed in how investors will read you." };
    case "gee": return { title: "Let's write your next application", line: "I draft every answer from your Founder Vault. You approve each word. One use covers a whole application." };
    default: return { title: "Let's keep going", line: "Pick what's coming up and we'll work on it together." };
  }
}

/** Pure: exactly when a package bought now ends, in Nairobi time. */
export function endsLine(hours: number, now = new Date()): string {
  const end = new Date(now.getTime() + hours * 3600_000);
  const time = end.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" });
  const day = nairobiDayOf(end) === nairobiDay(1, now.getTime()) ? "tomorrow"
    : end.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Nairobi" });
  return `Pay now and it runs until ${day}, ${time} (Nairobi time).`;
}

export async function loadWork(): Promise<Work> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return {};
  const [deck, sim, goal] = await Promise.all([
    supabase.from("deck_reviews" as never).select("title, health").eq("user_id", user.id).eq("status", "done").not("health", "is", null).order("created_at", { ascending: false }).limit(1),
    supabase.from("simulation_sessions" as never).select("overall_score").eq("user_id", user.id).not("overall_score", "is", null).order("created_at", { ascending: false }).limit(1),
    supabase.from("founder_goals" as never).select("goal").eq("user_id", user.id).maybeSingle(),
  ]);
  const d = (deck.data as unknown as { title: string; health: number }[] | null)?.[0];
  const s = (sim.data as unknown as { overall_score: number }[] | null)?.[0];
  return {
    deck: d ? { title: d.title, health: Math.round(d.health) } : null,
    sim: s ? { score: Math.round(s.overall_score) } : null,
    goal: (goal.data as unknown as { goal: GoalKey } | null)?.goal ?? null,
  };
}
