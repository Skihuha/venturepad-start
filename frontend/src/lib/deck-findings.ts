// ── Deck Doctor findings, grouped by how much they matter ────────────────────
// Turns a real review into the four groups MyGee walks the founder through. Nothing
// is invented: every item points at a slide card or a row of the standard-order
// map from the same review.
//   critical   a standard slide is missing, or a slide needs a rewrite
//   important  a slide needs fixes and an investor would push back on it, or a slide is out of order
//   minor      a slide needs wording fixes only
//   strengths  slides that already work
import type { MapRow, SlideCard } from "../../../supabase/functions/_shared/deck-core";

export interface DeckFinding { slide: number | null; title: string; detail: string }
export interface DeckFindingGroups { critical: DeckFinding[]; important: DeckFinding[]; minor: DeckFinding[]; strengths: DeckFinding[] }

const ISSUE_WORDS: Record<string, string> = {
  unclear: "unclear wording", unsupported: "a claim without proof", jargon: "jargon", risky: "a risky claim", wordy: "too many words", weak: "a weak line",
};

export function groupDeckFindings(cards: SlideCard[] = [], rows: MapRow[] = []): DeckFindingGroups {
  const g: DeckFindingGroups = { critical: [], important: [], minor: [], strengths: [] };
  for (const r of rows) {
    if (r.status === "missing") g.critical.push({ slide: null, title: `Missing: ${r.label}`, detail: "Investors expect this slide. There's a draft for it further down." });
  }
  for (const c of [...cards].sort((a, b) => a.n - b.n)) {
    const ask = c.pushbacks[0]?.question;
    if (c.verdict === "rewrite") {
      g.critical.push({ slide: c.n, title: `Slide ${c.n} needs a rewrite`, detail: ask ? `An investor would ask: “${ask}”` : c.doing || "It doesn't do its job yet." });
    } else if (c.verdict === "fix" && c.pushbacks.length > 0) {
      g.important.push({ slide: c.n, title: `Slide ${c.n}`, detail: `An investor would ask: “${ask}”` });
    } else if (c.verdict === "fix") {
      const e = c.edits[0];
      g.minor.push({ slide: c.n, title: `Slide ${c.n}`, detail: e ? `Fix ${ISSUE_WORDS[e.issue] ?? "the wording"}: “${e.from}”` : c.missing.length ? `Add: ${c.missing.join(", ")}` : "Small wording fixes." });
    } else {
      g.strengths.push({ slide: c.n, title: `Slide ${c.n}`, detail: c.doing || "Does its job." });
    }
  }
  for (const r of rows) {
    if (r.status === "out_of_order") g.important.push({ slide: r.slides[0] ?? null, title: `${r.label} is out of order`, detail: "Investors look for it in a set place. Move it." });
  }
  return g;
}

/** What MyGee points at first: the top critical gap, else the top improvement. */
export function firstFinding(g: DeckFindingGroups): DeckFinding | null {
  return g.critical[0] ?? g.important[0] ?? null;
}
