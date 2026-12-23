// ── MyGee: reusing answers the founder approved before ────────────────────────
import { questionKey } from "./text.ts";

const STOP = new Set(["the", "and", "your", "you", "our", "for", "with", "what", "how", "are", "does", "this", "that", "please", "describe", "tell", "about", "explain", "provide", "briefly", "give", "from", "have", "has", "who", "why", "which", "will", "into", "its", "their", "plan", "many", "much", "number", "list"]);
// Funders ask the same thing in different words. Each word is stemmed, then mapped to one
// name for its idea, so "What challenge does your company address?" meets "What problem
// does your startup solve?". Plain rules: no model, no embeddings provider needed.
const SAME: Array<[string, string[]]> = [
  ["company", ["startup", "business", "venture", "organisation", "organization", "enterprise", "firm", "company"]],
  ["customer", ["customer", "client", "user", "buyer", "consumer", "beneficiary"]],
  ["revenue", ["revenue", "sale", "turnover", "income", "earning"]],
  ["problem", ["problem", "challenge", "pain", "issue", "gap"]],
  ["solve", ["solve", "address", "tackle", "fix"]],
  ["product", ["product", "solution", "service", "offering", "innovation", "technology"]],
  ["team", ["team", "founder", "cofounder", "co-founder", "management", "staff"]],
  ["competitor", ["competitor", "competition", "alternative", "rival"]],
  ["market", ["market", "sector", "industry", "segment"]],
  ["traction", ["traction", "progress", "milestone", "achievement", "result"]],
  ["funding", ["funding", "fund", "investment", "raise", "capital", "money", "grant", "financing"]],
  ["impact", ["impact", "sdg", "social", "environmental", "community"]],
  ["growth", ["growth", "grow", "scale", "expand", "expansion"]],
  ["model", ["model", "monetisation", "monetization", "pricing", "price"]],
  ["use", ["use", "spend", "allocate", "deploy"]],
];
const CANON = new Map<string, string>();
for (const [name, words] of SAME) for (const w of words) CANON.set(w, name);

/** A light stemmer: plural, -ing, -ed, -ation endings. */
export function stem(w: string): string {
  if (w.length > 5 && w.endsWith("ation")) return w.slice(0, -5) + "e";
  if (w.length > 5 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 4 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith("es") && /(ss|sh|ch|x)es$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}
const canon = (w: string) => CANON.get(w) ?? CANON.get(stem(w)) ?? CANON.get(stem(w) + "e") ?? stem(w);

export const tokens = (q: string) => new Set(questionKey(q).split(" ").filter((w) => w.length > 2 && !STOP.has(w)).map(canon));

/** 0..1: share of meaningful words two questions have in common (Jaccard). */
export function similarity(a: string, b: string): number {
  const A = tokens(a), B = tokens(b);
  if (!A.size || !B.size) return 0;
  let both = 0;
  for (const w of A) if (B.has(w)) both++;
  return both / (A.size + B.size - both);
}

export interface MemoryRow { id: string; question: string; answer: string; category: string; fact_keys: string[]; facts_hash: string; updated_at: string }
export interface MemoryMatch { id: string; question: string; answer: string; similarity: number; same_category: boolean; outdated: boolean; updated_at: string }

/**
 * Best earlier answers for a question. `currentHash(keys)` gives today's fingerprint of the
 * facts an answer relied on: a different fingerprint means the Vault changed since approval.
 */
export async function rankMemory(question: string, categories: string[], rows: MemoryRow[], currentHash: (keys: string[]) => Promise<string>, min = 0.34): Promise<MemoryMatch[]> {
  const scored = rows.map((r) => ({ r, s: similarity(question, r.question) + (categories.includes(r.category) ? 0.1 : 0) }))
    .filter((x) => x.s >= min).sort((a, b) => b.s - a.s).slice(0, 5);
  const out: MemoryMatch[] = [];
  for (const { r, s } of scored) {
    out.push({ id: r.id, question: r.question, answer: r.answer, similarity: Math.min(1, Number(s.toFixed(2))), same_category: categories.includes(r.category),
      outdated: (await currentHash(r.fact_keys)) !== r.facts_hash, updated_at: r.updated_at });
  }
  return out;
}
