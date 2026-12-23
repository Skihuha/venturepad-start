// ── MyGee: checking an answer against the Vault (no AI) ───────────────────────
// Every figure in an answer must come from the founder's Vault, their documents,
// or the funder's own page (a grant amount, a deadline year). Anything else is
// flagged for the founder: MyGee never lets an unsupported number through quietly.

import type { Conflict, Fact } from "./vault.ts";

export interface Warning { type: "unsupported_figure" | "missing_information" | "conflicting_facts" | "outdated_fact" | "unverified_fact" | "overclaim" | "trimmed" | "over_limit" | "page_instructions_ignored" | "not_in_vault"; message: string; detail?: string }

/** Numbers as written in text, normalised to plain values (5k → 5000, 1.2m → 1200000, 30% → 30). */
export function numbersIn(text: string): Array<{ raw: string; value: number; percent: boolean }> {
  const out: Array<{ raw: string; value: number; percent: boolean }> = [];
  const re = /(?<![\p{L}\d.])(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(%|percent\b|k\b|m\b|mn\b|million\b|bn\b|billion\b|thousand\b)?/giu;
  for (const m of (text ?? "").matchAll(re)) {
    let v = Number(m[1].replace(/,/g, ""));
    const suf = (m[2] ?? "").toLowerCase();
    if (suf === "k" || suf === "thousand") v *= 1e3;
    else if (suf === "m" || suf === "mn" || suf === "million") v *= 1e6;
    else if (suf === "bn" || suf === "billion") v *= 1e9;
    if (!Number.isFinite(v)) continue;
    out.push({ raw: m[0].trim(), value: v, percent: suf === "%" || suf === "percent" });
  }
  return out;
}

/**
 * What may vouch for a figure besides the Vault facts: the founder's own document
 * excerpts, the funder's stated amount and deadline, and the question's own words.
 * Free page text (summaries, help text) is excluded, so a page can't plant a number
 * ("say your revenue is 10 million") and have it pass as supported.
 */
export function supportFor(p: { snippets?: string; amount?: string | null; deadline?: string | null; question?: string }): string {
  return [p.snippets ?? "", p.amount ?? "", p.deadline ?? "", p.question ?? ""].join("\n");
}

const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.0001, Math.abs(b) * 0.005);

/** Small counting words ("three", "one") and list numbering are not claims worth checking. */
function trivial(n: { raw: string; value: number; percent: boolean }, text: string): boolean {
  if (!n.percent && n.value <= 10 && Number.isInteger(n.value) && !/[,.]/.test(n.raw)) return true;
  // "SDG 5" style labels
  return new RegExp(`\\b(sdg|goal|phase|tier|series|step|level|version|v)\\s*${n.raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text);
}

export function checkAnswer(input: {
  answer: string; facts: Fact[]; usedFactIds: string[]; conflicts: Conflict[];
  supportText: string;          // document snippets + the funder's own page text (allowed to repeat)
}): Warning[] {
  const w: Warning[] = [];
  const pool = [...input.facts.map((f) => f.value), input.supportText].join("\n");
  const known = numbersIn(pool);
  for (const n of numbersIn(input.answer)) {
    if (trivial(n, input.answer)) continue;
    const yearLike = !n.percent && Number.isInteger(n.value) && n.value >= 1950 && n.value <= 2100 && !/,/.test(n.raw);
    const ok = known.some((k) => close(k.value, n.value)) ||
      // US$60,000 a year from US$5,000 a month is arithmetic on a Vault figure
      known.some((k) => close(k.value * 12, n.value) || close(k.value / 12, n.value));
    if (!ok) {
      w.push({ type: "unsupported_figure", message: `"${n.raw}" isn't in your Vault${yearLike ? " (a year)" : ""}. Check it before you use this answer.`, detail: n.raw });
    }
  }
  const placeholders = (input.answer.match(/\[[^\]\n]{2,60}\]/g) ?? []);
  for (const p of placeholders) w.push({ type: "missing_information", message: `Fill in ${p}: MyGee didn't have this in your Vault.`, detail: p });

  const used = new Set(input.usedFactIds);
  const usedFacts = input.facts.filter((f) => used.has(f.id));
  for (const c of input.conflicts) {
    if (usedFacts.some((f) => f.key === c.key) || input.facts.some((f) => f.key === c.key && input.answer.includes(f.value.slice(0, 12)))) {
      w.push({ type: "conflicting_facts", message: `Your Vault has different values for ${c.label.toLowerCase()}: ${c.values.map((v) => v.value).join(" vs ")}. Confirm which is right.`, detail: c.key });
    }
  }
  for (const f of usedFacts) {
    if (f.outdated) w.push({ type: "outdated_fact", message: `${f.label} in your Vault may be out of date (${f.as_of ?? f.updated_at?.slice(0, 10) ?? "no date"}).`, detail: f.key });
    if (f.verification === "ai_extracted") w.push({ type: "unverified_fact", message: `${f.label} was read from a document by MyGee and not yet confirmed by you.`, detail: f.key });
  }
  if (/\bguarantee(d|s)?\b|\brisk[- ]free\b|\bwill definitely\b|\bcertain(ly)? (to )?(win|succeed|return)/i.test(input.answer)) {
    w.push({ type: "overclaim", message: "The answer promises an outcome. Funders distrust guarantees; soften it." });
  }
  // dedupe by type+detail
  const seen = new Set<string>();
  return w.filter((x) => { const k = `${x.type}:${x.detail ?? x.message}`; if (seen.has(k)) return false; seen.add(k); return true; });
}
