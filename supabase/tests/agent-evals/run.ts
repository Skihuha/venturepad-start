// ── Agent quality evals: golden sets per agent ──────────────────────────────
// Deck Doctor (does it find the gaps we planted?), Founder DNA (stable stage checklist
// and raise verdict), Investor Match (precision of the top results), Deal Room (does it
// catch the traps in a term sheet?). Each agent's own prompts and cleaners run here.
//
//   deno run --allow-all supabase/tests/agent-evals/run.ts            stand-in model (CI)
//   deno run --allow-all supabase/tests/agent-evals/run.ts --live     real model (nightly)
//
// Stand-in: every model call answers with the case's `stand_in` reply, so CI checks
// that prompts build, cleaners keep what's true (and drop invented quotes), and the
// scorers work. Live: the agents' real chains via _shared/ai.ts; AGENT_EVAL_MAX_CALLS
// (default 40) caps spend. Writes report.json and report.md to AGENT_EVAL_OUT (./out).
// Exit code 1 when a score is under its threshold in golden.json.
import { dirname, fromFileUrl, join } from "jsr:@std/path@1";
import { aiChain, chainFromEnv } from "../../functions/_shared/ai.ts";
import { cleanCard, cleanDeck, deckPrompt, type Job, jobLabel, SLIDE_SYSTEM, slidesPrompt, structureMap, type Stage as DeckStage } from "../../functions/_shared/deck-core.ts";
import { cleanAi, reportPrompt, questionsFor, type Stage as DnaStage, typeById, DNA_SYSTEM } from "../../functions/_shared/dna-core.ts";
import {
  archetypeFor, buildReportV4, cleanAiV4, DNA_V4_SYSTEM, questionsForV4, reportPromptV4, roomTraits, traitsFrom, V4_STORIES, V4_TAPS, type V4Stage,
} from "../../functions/_shared/dna-v4.ts";
import { LENS, TRAIT_KEYS } from "../../functions/_shared/dna-traits.ts";
import { cleanExtracted, EXTRACT_SYSTEM, extractPrompt, parseJson } from "../../functions/_shared/deal-core.ts";
import { type Candidate, type Criteria, isPaid, rank } from "../../functions/_shared/investor-match.ts";

const HERE = dirname(fromFileUrl(import.meta.url));
// deno-lint-ignore no-explicit-any
type Any = any;
export interface Golden { thresholds: Record<string, number>; deck: Any[]; dna: Any[]; investors: Any[]; deal: Any[]; dna4?: Any[] }
export interface Scores { [metric: string]: number }
export interface Report { mode: "stand-in" | "live"; scores: Scores; thresholds: Record<string, number>; failed: string[]; cases: Any[]; calls: number }

/** A model: stand-in replies come from the case; live goes through the agent's chain. */
type Model = (agent: string, system: string, user: string, standIn: unknown, opts: { maxTokens: number; json: boolean }) => Promise<string>;

export function standInModel(): Model & { calls: () => number } {
  let n = 0;
  const m = (async (_a: string, _s: string, _u: string, standIn: unknown) => { n++; return JSON.stringify(standIn ?? {}); }) as unknown as Model & { calls: () => number };
  m.calls = () => n;
  return m;
}

export function liveModel(maxCalls: number): Model & { calls: () => number } {
  let n = 0;
  const CHAINS: Record<string, string[]> = {
    deck: chainFromEnv("DECK_DOCTOR_CHAIN", ["groq:openai/gpt-oss-120b", "groq:openai/gpt-oss-20b"]),
    dna: chainFromEnv("DNA_CHAIN", ["groq:openai/gpt-oss-120b", "groq:openai/gpt-oss-20b"]),
    deal: chainFromEnv("DEAL_ROOM_CHAIN", ["groq:openai/gpt-oss-120b", "groq:openai/gpt-oss-20b"]),
  };
  const m = (async (agent: string, system: string, user: string, _s: unknown, o: { maxTokens: number; json: boolean }) => {
    if (n >= maxCalls) throw new Error(`spend cap reached (${maxCalls} calls)`);
    n++;
    const r = await aiChain(CHAINS[agent], [{ role: "system", content: system }, { role: "user", content: user }],
      { maxTokens: o.maxTokens, temperature: 0.3, json: o.json, timeoutMs: 60_000, maxWaitS: 10, agent: `eval:${agent}` });
    return r.text;
  }) as unknown as Model & { calls: () => number };
  m.calls = () => n;
  return m;
}

const share = (hit: number, of: number) => (of === 0 ? 1 : hit / of);
const has = (text: string, alternatives: string) => new RegExp(alternatives, "i").test(text);

// ── Deck Doctor: recall of planted gaps ─────────────────────────────────────
export async function evalDeck(c: Any, model: Model) {
  const slides = c.slides as Array<{ n: number; text: string }>;
  const deckText = slides.map((s) => s.text).join(" ");
  const raw = parseJson(await model("deck", SLIDE_SYSTEM, slidesPrompt({ stage: c.stage, company: c.company, slides }), c.stand_in?.slides, { maxTokens: 900 * slides.length, json: true })) as Any;
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.slides) ? raw.slides : [];
  const cards = slides.map((s) => cleanCard(list.find((x: Any) => Number(x?.n) === s.n) ?? {}, s.n, s.text, deckText));
  const map = structureMap(cards.map((x) => ({ n: x.n, jobs: x.jobs })), c.stage as DeckStage);
  const missing = map.rows.filter((r) => r.status === "missing").map((r) => r.job);
  const outline = cards.map((x) => `${x.n}. ${x.jobs.map(jobLabel).join(" + ")}: ${slides[x.n - 1].text.slice(0, 220)}`).join("\n");
  const deck = cleanDeck(parseJson(await model("deck", SLIDE_SYSTEM, deckPrompt({ stage: c.stage, company: c.company, outline, missing: missing.map(jobLabel), ask: "" }), c.stand_in?.deck, { maxTokens: 2500, json: true })),
    deckText + " " + c.company, missing as Job[], slides.length);
  const said = [deck.verdict, ...deck.top_changes.map((t) => `${t.change} ${t.why}`), ...cards.flatMap((x) => x.pushbacks.map((p) => `${p.question} ${p.why}`))].join(" \n");
  const gapsFound = (c.known_missing as string[]).filter((j) => missing.includes(j as Job));
  const issuesFound = (c.known_issues as string[]).filter((alt) => has(said, alt));
  return { id: c.id, gap_recall: share(gapsFound.length, c.known_missing.length), issue_recall: share(issuesFound.length, c.known_issues.length), missing, gaps_missed: (c.known_missing as string[]).filter((j) => !gapsFound.includes(j)) };
}

// ── Founder DNA: verdict and checklist, and the same answer twice (live) ────
async function dnaOnce(c: Any, model: Model) {
  const stage = c.stage as DnaStage;
  const texts = c.texts as Record<string, string>;
  const qs = questionsFor(stage).filter((q) => q.kind === "text");
  const prompt = reportPrompt({ stage, tone: "honest", type: typeById("builder"), taps: [], texts: qs.filter((q) => texts[q.id]).map((q) => ({ id: q.id, question: q.text, answer: texts[q.id] })) });
  return cleanAi(parseJson(await model("dna", DNA_SYSTEM, prompt, c.stand_in, { maxTokens: 2200, json: true })), texts, stage);
}
export async function evalDna(c: Any, model: Model, twice: boolean) {
  const a = await dnaOnce(c, model);
  const status = new Map(a.checklist.map((x) => [x.id, x.status]));
  const want = [...(c.expect.yes as string[]).map((id) => [id, true] as const), ...(c.expect.no as string[]).map((id) => [id, false] as const)];
  const agree = want.filter(([id, yes]) => (status.get(id) === "yes" || status.get(id) === "partly") === yes).length;
  const verdict = a.raise ? a.raise.ready === c.expect.ready : false;
  let stable = 1;
  if (twice) {
    const b = await dnaOnce(c, model);
    const same = a.checklist.filter((x) => b.checklist.find((y) => y.id === x.id)?.status === x.status).length;
    stable = (a.raise?.ready === b.raise?.ready ? 0.5 : 0) + 0.5 * share(same, a.checklist.length);
  }
  return { id: c.id, verdict: verdict ? 1 : 0, checklist: share(agree, want.length), stability: stable, ready: a.raise?.ready ?? null, statuses: Object.fromEntries(status) };
}

// ── Founder DNA v4: archetype and room from code, honest personal lines ─────
// The archetype and the room traits are code (they must match exactly). The AI only
// adds personal lines: every line shown must pass an independent honesty check, and
// most room traits should get one.
const NUM = (s: string) => (s.match(/\d[\d,.]*/g) ?? []).map((n) => n.replace(/[,.]+$/, "").replace(/,/g, ""));
const lineHonest = (line: string, sources: string) => !/https?:\/\/|www\./i.test(line) && !/\byou('ll| will)\b.{0,30}\b(raise|funded|win)\b/i.test(line)
  && NUM(line).every((n) => NUM(sources).includes(n));
export async function evalDnaV4(c: Any, model: Model) {
  const stage = c.stage as V4Stage;
  const answers = V4_TAPS.map((q, i) => ({ key: q.key, choice: String(c.taps)[i] }));
  const base = traitsFrom(answers);
  const room = roomTraits(base);
  const qs = questionsForV4(stage);
  const taps = answers.map((a) => { const q = qs.find((x) => x.key === a.key)!; return `${q.text} → ${q.choices!.find((x) => x.id === a.choice)!.label}`; });
  const stories = c.stories as Record<string, string>;
  const prompt = reportPromptV4({
    tone: "honest", stage, archetype: archetypeFor(base),
    room: room.map((x) => ({ trait: x.key, end: x.end, reads: LENS[x.end].reads, question: LENS[x.end].question })),
    traits: TRAIT_KEYS.map((k) => ({ key: k, end: room.find((x) => x.key === k)?.end ?? null, score: base[k].score })),
    taps, stories: V4_STORIES.filter((q) => stories[q.key]).map((q) => ({ key: q.key, question: q.text, answer: stories[q.key] })),
  });
  const ai = cleanAiV4(parseJson(await model("dna", DNA_V4_SYSTEM, prompt, c.stand_in, { maxTokens: 1800, json: true })), stories, room.map((x) => x.key), taps);
  const r = buildReportV4({ context: { stage, proof: null, raise: null }, tone: "honest", answers, stories, ai });
  const sources = [...Object.values(stories), ...taps].join(" ");
  const shown = [ai.headline, ...Object.values(ai.personal), ...ai.receipts.map((x) => x.means), ...ai.moves.map((m) => m.text)].filter(Boolean) as string[];
  const want = c.expect.room as string[];
  return {
    id: c.id,
    archetype: r.type.id === c.expect.archetype ? 1 : 0,
    room: share(want.filter((k) => r.room.some((x) => x.trait === k)).length, want.length),
    honest: share(shown.filter((l) => lineHonest(l, sources)).length, shown.length),
    personal: share(r.room.filter((x) => x.personal).length, r.room.length),
    got: { archetype: r.type.id, room: r.room.map((x) => x.trait) },
  };
}

// ── Investor Match: precision of the paid list (no AI) ──────────────────────
const BASE: Candidate = {
  id: "", slug: "", name: "", investor_type: "vc", entity_kind: null, website: null, application_url: null, hq_country: null,
  countries_focus: [], sectors_focus: [], stages_focus: [], ticket_min_usd: null, ticket_max_usd: null, is_impact: false,
  port_total: 0, port_sector: 0, port_country: 0, port_africa: 0, deals_total: 0, deals_stage: 0, last_deal: null, avg_round_usd: null,
  contacts: 0, sector_examples: null, country_examples: null,
} as Candidate;
export function evalInvestors(c: Any) {
  const cands = (c.candidates as Any[]).map((x) => ({ ...BASE, slug: x.id, ...x })) as Candidate[];
  const ranked = rank(cands, c.criteria as Criteria);
  const want = c.expect_top as string[];
  const top = ranked.filter(isPaid).slice(0, want.length).map((x) => x.id);
  const leaked = ranked.map((x) => x.id).filter((id) => (c.never as string[]).includes(id));
  const precision = leaked.length ? 0 : share(top.filter((id) => want.includes(id)).length, want.length);
  return { id: c.id, precision, top, leaked };
}

// ── Deal Room: traps caught ─────────────────────────────────────────────────
export async function evalDeal(c: Any, model: Model) {
  const x = cleanExtracted(parseJson(await model("deal", EXTRACT_SYSTEM, extractPrompt(c.text), c.stand_in, { maxTokens: 2000, json: true })));
  const expTerms = Object.entries(c.expect.terms as Record<string, unknown>);
  const termHits = expTerms.filter(([k, v]) => x.terms[k] === v);
  const flagged = new Set(x.clauses.filter((cl) => cl.unusual).map((cl) => cl.topic));
  const traps = c.expect.unusual as string[];
  const trapHits = traps.filter((t) => flagged.has(t));
  const falseAlarms = traps.length === 0 ? [...flagged] : [];
  const total = expTerms.length + traps.length + (traps.length === 0 ? 1 : 0);
  const hits = termHits.length + trapHits.length + (traps.length === 0 && falseAlarms.length === 0 ? 1 : 0);
  return { id: c.id, trap_recall: share(hits, total), terms_missed: expTerms.filter(([k]) => !termHits.find(([h]) => h === k)).map(([k]) => k), traps_missed: traps.filter((t) => !trapHits.includes(t)), false_alarms: falseAlarms };
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 1);

export async function runEvals(g: Golden, model: Model & { calls: () => number }, live: boolean): Promise<Report> {
  const cases: Any[] = [];
  const safe = async <T>(agent: string, id: string, f: () => Promise<T> | T): Promise<T | null> => {
    try { const r = await f(); cases.push({ agent, ...r }); return r; }
    catch (e) { cases.push({ agent, id, error: String((e as Error).message ?? e) }); return null; }
  };
  const deck = (await Promise.all(g.deck.map((c) => safe("deck", c.id, () => evalDeck(c, model))))).filter(Boolean) as Any[];
  const dna: Any[] = [];
  for (const c of g.dna) { const r = await safe("dna", c.id, () => evalDna(c, model, live)); if (r) dna.push(r); }
  const dna4: Any[] = [];
  for (const c of g.dna4 ?? []) { const r = await safe("dna4", c.id, () => evalDnaV4(c, model)); if (r) dna4.push(r); }
  const inv = g.investors.map((c) => evalInvestors(c)); cases.push(...inv.map((r) => ({ agent: "investors", ...r })));
  const deal = (await Promise.all(g.deal.map((c) => safe("deal", c.id, () => evalDeal(c, model))))).filter(Boolean) as Any[];
  const scores: Scores = {
    deck_gap_recall: mean(deck.map((r) => r.gap_recall)), deck_issue_recall: mean(deck.map((r) => r.issue_recall)),
    dna_verdict: mean(dna.map((r) => r.verdict)), dna_checklist: mean(dna.map((r) => r.checklist)), dna_stability: mean(dna.map((r) => r.stability)),
    dna4_archetype: mean(dna4.map((r) => r.archetype)), dna4_room: mean(dna4.map((r) => r.room)),
    dna4_honest: mean(dna4.map((r) => r.honest)), dna4_personal: mean(dna4.map((r) => r.personal)),
    investor_precision: mean(inv.map((r) => r.precision)), deal_trap_recall: mean(deal.map((r) => r.trap_recall)),
  };
  const errors = cases.filter((c) => c.error).length;
  const failed = Object.entries(g.thresholds).filter(([k, t]) => (scores[k] ?? 0) < t).map(([k]) => k);
  if (errors) failed.push(`${errors} case(s) errored`);
  return { mode: live ? "live" : "stand-in", scores, thresholds: g.thresholds, failed, cases, calls: model.calls() };
}

export function markdown(r: Report): string {
  const rows = Object.entries(r.scores).map(([k, v]) => `| ${k} | ${(v * 100).toFixed(0)}% | ${((r.thresholds[k] ?? 0) * 100).toFixed(0)}% | ${v >= (r.thresholds[k] ?? 0) ? "pass" : "**below**"} |`);
  return [`# Agent evals (${r.mode})`, "", `Model calls: ${r.calls}`, "", "| Metric | Score | Threshold | |", "|---|---|---|---|", ...rows, "",
    r.failed.length ? `Failed: ${r.failed.join(", ")}` : "All metrics at or above threshold.", "", "## Cases", "", "```json", JSON.stringify(r.cases, null, 2), "```", ""].join("\n");
}

if (import.meta.main) {
  const live = Deno.args.includes("--live");
  const golden = JSON.parse(await Deno.readTextFile(join(HERE, "golden.json"))) as Golden;
  const model = live ? liveModel(Number(Deno.env.get("AGENT_EVAL_MAX_CALLS") ?? 40)) : standInModel();
  const report = await runEvals(golden, model, live);
  const out = Deno.env.get("AGENT_EVAL_OUT") ?? join(HERE, "out");
  await Deno.mkdir(out, { recursive: true });
  await Deno.writeTextFile(join(out, "report.json"), JSON.stringify(report, null, 2));
  await Deno.writeTextFile(join(out, "report.md"), markdown(report));
  console.log(markdown(report).split("## Cases")[0]);
  if (report.failed.length) Deno.exit(1);
}
