// ── Investor Match: writing help (first email, intro ask) and pitch prep ─────
// Pure functions (tested in agent-core_test.ts). The AI gets only the founder's own
// facts and what we know about the investor; anything missing becomes a [placeholder].

export interface FounderFacts {
  name?: string | null; startup?: string | null; sector?: string | null; stage?: string | null; country?: string | null;
  business_model?: string | null; revenue?: string | null; raising?: string | null; traction?: string | null;
  /** Checklist items the Founder DNA ticked "yes", with the founder's own words. */
  proof?: string[];
  /** Checklist items still "no" / "partly". */
  gaps?: string[];
  deck_verdict?: string | null;
}

export interface InvestorFacts {
  name: string; type?: string | null; hq?: string | null; ticket?: string | null;
  evidence?: string[]; quotes?: string[]; relevant_portfolio?: string[];
  /** A founder they backed who could introduce, e.g. "Jane Doe (CEO, Pesa)". */
  intro_via?: string | null;
  contact?: string | null;
}

export const TRUTH = "Use only the facts given. Never invent numbers, customers, names, investors or results. " +
  "Where a fact is missing, write a short placeholder in square brackets, such as [monthly revenue].";

const line = (k: string, v: unknown) => (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length) ? "" : `${k}: ${Array.isArray(v) ? v.join("; ") : v}`);

export function founderBlock(f: FounderFacts): string {
  const out = [
    line("Founder", f.name), line("Startup", f.startup), line("Sector", f.sector), line("Stage", f.stage), line("Country", f.country),
    line("Business model", f.business_model), line("Monthly revenue", f.revenue), line("Raising", f.raising),
    line("Traction (founder's words)", f.traction), line("Proof they have (their own words)", f.proof), line("Deck review verdict", f.deck_verdict),
  ].filter(Boolean);
  return out.length ? out.join("\n") : "(The founder hasn't filled in a profile yet.)";
}

export function investorBlock(i: InvestorFacts): string {
  return [
    `Investor: ${i.name}`, line("Type", i.type), line("Based in", i.hq), line("Cheque", i.ticket),
    line("What they have done", i.evidence), line("In their own words (from their website)", i.quotes?.map((q) => `"${q}"`)),
    line("Companies they backed in this sector", i.relevant_portfolio), line("A founder they backed who could introduce", i.intro_via),
    line("Who to address", i.contact),
  ].filter(Boolean).join("\n");
}

export function draftPrompt(f: FounderFacts, i: InvestorFacts): { system: string; user: string } {
  return {
    system: `You write short, direct fundraising outreach for African founders. No clichés, no flattery, no "I hope this finds you well".
Make it specific to this investor: point to one thing they actually backed or said. ${TRUTH}`,
    user: `${founderBlock(f)}\n\n${investorBlock(i)}\n\nReturn JSON:
{"subject": "email subject, under 70 characters",
 "email": "a first email to the investor, at most 130 words: who we are in one line, the proof, why them (one specific thing they backed or said), a small clear ask",
 "intro_ask": ${i.intro_via ? `"a message to ${i.intro_via} asking for a warm introduction, at most 90 words, easy to say yes to, with a 2-line blurb they can forward"` : "null"},
 "linkedin": "a LinkedIn connection note under 280 characters"}`,
  };
}

export interface Drafts { subject: string; email: string; intro_ask: string | null; linkedin: string }
const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[ \t]+/g, " ").trim().slice(0, max) : "");
export function cleanDrafts(raw: unknown): Drafts | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  const email = str(r.email, 1400);
  if (email.length < 40) return null;
  return { subject: str(r.subject, 90) || "Introduction", email, intro_ask: str(r.intro_ask, 1000) || null, linkedin: str(r.linkedin, 300) };
}

export function prepPrompt(f: FounderFacts, i: InvestorFacts): { system: string; user: string } {
  return {
    system: `You prepare an African founder for a first meeting with a specific investor.
Base the questions on what this investor has backed and says, and on the gaps in the founder's facts. ${TRUTH}`,
    user: `${founderBlock(f)}\n${line("Gaps an investor will spot", f.gaps)}\n\n${investorBlock(i)}\n\nReturn JSON:
{"questions": ["5 questions this investor is likely to ask this founder, sharp and specific, one sentence each"],
 "angle": "one sentence: the angle to lead with for this investor, tied to what they backed or said",
 "avoid": "one sentence: what would put this investor off, based on the facts given"}`,
  };
}

export interface Prep { questions: string[]; angle: string; avoid: string; gaps: string[]; warnings: string[] }
export function cleanPrep(raw: unknown, gaps: string[], warnings: string[]): Prep | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  const questions = (Array.isArray(r.questions) ? r.questions : []).map((q) => str(q, 240)).filter((q) => q.length > 10).slice(0, 5);
  if (questions.length < 2) return null;
  return { questions, angle: str(r.angle, 300), avoid: str(r.avoid, 300), gaps: gaps.slice(0, 4), warnings: warnings.slice(0, 3) };
}

/** Where a founder they backed could open the door: "Jane Doe (CEO, Pesa)". */
export function introVia(founders: { company: string; people: { name: string; role: string }[] }[], relevant: string[]): string | null {
  const ordered = [...founders].sort((a, b) => Number(relevant.includes(b.company)) - Number(relevant.includes(a.company)));
  const f = ordered.find((x) => x.people.length);
  if (!f) return null;
  const p = f.people[0];
  return `${p.name} (${p.role ? `${p.role}, ` : ""}${f.company})`;
}

/** Tracker stage for an outcome. */
export const OUTCOME_STAGE: Record<string, string | null> = { contacted: "outreach", replied: "outreach", meeting: "first-call", passed: null, wrong_data: null };
export const OUTCOMES = Object.keys(OUTCOME_STAGE);

/** The most frequent co-investors in an investor's deals (names), excluding itself. */
export function topCoinvestors(rows: { deal_id: string; name: string; investor_id: string }[], self: string, theirDeals: Set<string>, n = 3): string[] {
  const count = new Map<string, number>();
  for (const r of rows) if (r.investor_id !== self && theirDeals.has(r.deal_id) && r.name) count.set(r.name, (count.get(r.name) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([k]) => k);
}
