// ── investor-agent: a founder's best-fit investors, deep, not generic ────────
// Signed-in founders:
//   preview {criteria}            → counts (strong / good / worth a try), well-known names left
//                                   out, and warnings about the raise (free; no names).
//   find {criteria}               → the best strong/good fits we haven't given this founder before.
//                                   Each uses one "investor" allowance; "worth a
//                                   try" ones come free on top. Profiles stay unlocked for good.
//   Every list also carries: whether a plain AI chatbot would have named each investor
//   (chatbot check, cached 7 days), the fund's deal team and who to email first
//   (investor_team, filled by deal-radar and site reads), new funds (fund_news), and
//   pooled founder outcomes once 5+ founders contacted an investor.
//   enrich {run_id, investor_id}  → reads the investor's own site once: team, quotes on what they
//                                   invest in, public emails, apply page, cheque; and founders of
//                                   their portfolio companies. Only what is really on the page is
//                                   kept; cached 30 days and saved into the run (so emails have it).
//   draft {run_id, investor_id}   → first email, warm-intro ask to a founder they backed, LinkedIn note.
//   prep {run_id, investor_id}    → what this investor will ask you, your gaps, the angle to lead with.
//   practise {investor_id}        → the next Simulator meeting uses this investor's prep.
//   outcome {investor_id, status} → contacted / replied / meeting / passed / wrong data (moves the tracker).
//   notes {run_id}                → drafts, prep and outcomes for a list.
//   list / get {id}               → past lists.
// Scheduled (CRON_SECRET) or admin:
//   data_drive {limit}            → fills missing cheque, stages, apply page and public emails for
//                                   equity investors with an African record, from their own sites.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { serveWithCors } from "../_shared/cors.ts";
import { loadFounderContext } from "../_shared/founder-context.ts";
import { aiChain, chainFromEnv } from "../_shared/ai.ts";
import { parseJson } from "../_shared/deal-core.ts";
import { investorSite, peopleFrom } from "../_shared/site-people.ts";
import { allow, daily } from "../_shared/rate-limit.ts";
import { logError } from "../_shared/error-log.ts";
import { isAdminSession } from "../_shared/admin-check.ts";
import { authenticateScheduledRequest } from "../_shared/cron-secret.ts";
import { withErrorCode } from "../_shared/respond.ts";
import {
  AFRICA, AGNOSTIC, type AgentStage, type Candidate, COUNTRY_LABEL, type Criteria, dedupeByName, type FounderContext, fitWarnings,
  type InvestorKind, isPaid, type Person, rank, regionOf, type Scored, sectorTerms, type SiteFacts, stageTerms, typesFor,
  AFRICA_RE, countryRe, type Peer, peerTerms, pgRe,
} from "../_shared/investor-match.ts";
import {
  applyChatbot, baselineKey, baselinePrompt, isJunkInvestor, parseNames, type TeamPerson, whoToEmail, type WhoToEmail,
} from "../_shared/investor-edge.ts";
import {
  cleanDrafts, cleanPrep, draftPrompt, type FounderFacts, introVia, type InvestorFacts, OUTCOME_STAGE, OUTCOMES, prepPrompt, topCoinvestors,
} from "../_shared/agent-core.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json" } });
class HttpError extends Error { constructor(public status: number, message: string, public code?: string) { super(message); } }

const CREDITS_EACH = 2;                 // old credits per investor when there's no package
const CACHE_DAYS = 30;
const FREE_EXTRAS = 3;                  // "worth a try" fits given free on top
const CHAIN = () => chainFromEnv("INVESTOR_AGENT_CHAIN", ["groq:openai/gpt-oss-20b", "groq:openai/gpt-oss-120b", "groq:qwen/qwen3.8-27b"]);

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const body = await req.json().catch(() => ({}));
  const authHeader = req.headers.get("Authorization") ?? "";

  // The nightly data drive: the scheduler's secret, or an admin.
  if (body.action === "data_drive") {
    if (authenticateScheduledRequest(req) !== null) {
      const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
      const { data: { user } } = await userClient.auth.getUser();
      if (!user || !(await isAdminSession(admin, user.id, authHeader))) return json({ error: "Not allowed" }, 403);
    }
    try { return json(await dataDrive(admin, Number(body.limit) || 25)); }
    catch (e) { await logError("investor-agent", "data drive failed", String(e)); return json({ error: "Data drive failed" }, 500); }
  }

  if (!authHeader.startsWith("Bearer ")) return json({ error: "Sign in to find investors", code: "auth_required" }, 401);
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "Your session has ended — sign in again", code: "auth_required" }, 401);
  try {
    switch (body.action) {
      case "preview": return json(await preview(admin, user.id, body));
      case "find": return json(await find(admin, user.id, body));
      case "enrich": return json(await enrich(admin, user.id, body));
      case "draft": return json(await draft(admin, user.id, body));
      case "prep": return json(await prep(admin, user.id, body));
      case "practise": return json(await practise(admin, user.id, body));
      case "outcome": return json(await outcome(admin, user.id, body));
      case "notes": return json(await notes(admin, user.id, String(body.run_id ?? "")));
      case "list": return json(await list(admin, user.id));
      case "get": return json(await getRun(admin, user.id, String(body.id ?? "")));
      default: return json({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, code: e.code }, e.status);
    console.error("investor-agent", e);
    await logError("investor-agent", String((e as Error)?.message ?? e), { action: body.action }, user.id);
    return json({ error: "Something went wrong finding investors. You have not been charged." }, 500);
  }
});

// ── Criteria ───────────────────────────────────────────────────────────────
const STAGES: AgentStage[] = ["pre_seed", "seed", "series_a", "growth"];
const KINDS: InvestorKind[] = ["vc", "angels", "accelerator", "impact", "debt"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readCriteria(raw: unknown): Criteria {
  const r = (raw ?? {}) as Record<string, unknown>;
  const sector = String(r.sector ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  if (sector.length < 2) throw new HttpError(400, "Tell us your sector first.", "bad_criteria");
  const stage = STAGES.includes(r.stage as AgentStage) ? r.stage as AgentStage : "seed";
  const country = /^[A-Z]{2}$/.test(String(r.country ?? "")) && AFRICA.includes(String(r.country)) ? String(r.country) : "";
  const raise = Number(r.raise_usd);
  const kinds = Array.isArray(r.kinds) ? (r.kinds as unknown[]).filter((k): k is InvestorKind => KINDS.includes(k as InvestorKind)) : [];
  return {
    sector, stage, country, raise_usd: Number.isFinite(raise) && raise > 0 ? Math.min(raise, 1e9) : null, kinds,
    count: Number(r.count) === 10 ? 10 : 5, include_known: r.include_known === true,
    years: [2, 3, 5].includes(Number(r.years)) ? Number(r.years) : 3,
  };
}

const like = (terms: string[]) => [...new Set(terms.map((t) => `%${t.toLowerCase().trim()}%`))];
const num = (x: unknown) => (x == null ? null : Number(x));

/** What the database needs to place companies for this search (sector, nearby sectors, country, since when). */
function placeArgs(cr: Criteria) {
  const t = peerTerms(cr.sector);
  const since = new Date(Date.now() - (cr.years ?? 3) * 365.25 * 86400_000).toISOString().slice(0, 10);
  return {
    _core: pgRe(t.core), _near: t.near ? pgRe(t.near) : "", _country: cr.country, _country_re: cr.country ? pgRe(countryRe(cr.country)) : "",
    _geo: cr.country ? [cr.country, ...regionOf(cr.country), "AFRICA"] : ["AFRICA"], _africa: AFRICA, _africa_re: pgRe(AFRICA_RE), _since: since,
  };
}

async function candidates(admin: SupabaseClient, cr: Criteria, exclude: string[], uid: string): Promise<Candidate[]> {
  const place = placeArgs(cr);
  const [{ data, error }, popular] = await Promise.all([
    admin.rpc("investor_agent_candidates", {
      _sector: like(sectorTerms(cr.sector)), _agnostic: like(AGNOSTIC), _stage: like(stageTerms(cr.stage)),
      _types: typesFor(cr.kinds), _exclude: exclude, ...place,
    }),
    recentlyGiven(admin, uid),
  ]);
  if (error) throw new Error(`candidates: ${error.message}`);
  // "Strategic investors" and the like are placeholders from old deal records, not firms.
  return (data ?? []).filter((c: Candidate) => !isJunkInvestor(c.name)).map((c: Candidate) => ({
    ...c, peers: Array.isArray(c.peers) ? c.peers as Peer[] : [], ticket_min_usd: num(c.ticket_min_usd), ticket_max_usd: num(c.ticket_max_usd), avg_round_usd: num(c.avg_round_usd),
    delivered_recent: popular.get(c.id) ?? 0,
  }));
}

/** How many other founders were given each investor in the last 90 days. */
async function recentlyGiven(admin: SupabaseClient, uid: string): Promise<Map<string, number>> {
  const since = new Date(Date.now() - 90 * 86400_000).toISOString();
  const { data } = await admin.from("investor_agent_runs").select("user_id, investor_ids").gt("created_at", since).neq("user_id", uid).limit(2000);
  const users = new Map<string, Set<string>>();
  for (const r of data ?? []) {
    for (const id of (r.investor_ids ?? []) as string[]) {
      if (!users.has(id)) users.set(id, new Set());
      users.get(id)!.add(r.user_id);
    }
  }
  return new Map([...users].map(([k, v]) => [k, v.size]));
}

// ── The founder's sector: who raised lately, and who backed them ──────────
interface MapRow {
  company: string; country: string | null; near: boolean; local: boolean; date: string | null; round: string | null;
  amount: string | null; source: string | null;
  /** Every investor in those rounds; in_list = in this founder's results. Empty in the free preview. */
  investors: { id: string; name: string; lead: boolean; in_list?: boolean }[];
  investor_count: number;
}
async function sectorMap(admin: SupabaseClient, cr: Criteria, listed: Set<string> | null): Promise<MapRow[]> {
  const { data, error } = await admin.rpc("investor_sector_map", placeArgs(cr));
  if (error) { console.warn("investor-agent sector map", error.message); return []; }
  // deno-lint-ignore no-explicit-any
  return ((data ?? []) as any[]).map((r) => ({
    company: r.company, country: r.country, near: !!r.near, local: !!r.local, date: r.last_round, round: r.round,
    amount: usd(r.amount_usd == null ? null : Number(r.amount_usd)), source: r.source,
    investors: listed
      ? ((r.investors ?? []) as { id: string; name: string; lead: boolean }[]).filter((i) => !isJunkInvestor(i.name))
        .map((i) => ({ ...i, in_list: listed.has(i.id) }))
        .sort((a, b) => Number(b.in_list) - Number(a.in_list) || Number(b.lead) - Number(a.lead) || a.name.localeCompare(b.name))
      : [],
    investor_count: ((r.investors ?? []) as { name: string }[]).filter((i) => !isJunkInvestor(i.name)).length,
  }));
}

async function delivered(admin: SupabaseClient, uid: string): Promise<string[]> {
  const { data } = await admin.from("investor_agent_runs").select("investor_ids").eq("user_id", uid);
  return [...new Set((data ?? []).flatMap((r: { investor_ids: string[] }) => r.investor_ids))];
}

// ── What we know about the founder (profile + latest Founder DNA + deck) ───
interface Founder { facts: FounderFacts; ctx: FounderContext; gaps: string[] }
async function founderOf(admin: SupabaseClient, uid: string): Promise<Founder> {
  const [{ data: fp }, { data: dna }, { data: deck }, shared] = await Promise.all([
    admin.from("founder_profiles").select("full_name, startup_name, sector, stage, country, business_model, monthly_revenue_range, target_raise_usd, funding_target, traction_summary").eq("user_id", uid).maybeSingle(),
    admin.from("agent0_sessions").select("agent0_reports(report_data)").eq("user_id", uid).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    admin.from("deck_reviews").select("result").eq("user_id", uid).eq("status", "done").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    loadFounderContext(admin, uid).catch(() => null),
  ]);
  // Vault facts (Gee's ledger included) fill what the profile doesn't say
  const vault = (k: string) => shared?.facts.find((x) => x.key === k && !x.outdated && !shared.conflicts.some((c) => c.label === x.label))?.value ?? null;
  // deno-lint-ignore no-explicit-any
  const report = (dna?.agent0_reports as Array<{ report_data: Record<string, any> }> | undefined)?.[0]?.report_data ?? {};
  const checklist = Array.isArray(report.checklist) ? report.checklist as Array<{ label: string; status: string; quote?: string }> : [];
  const raise = report.raise && typeof report.raise === "object" ? report.raise as Record<string, unknown> : null;
  // deno-lint-ignore no-explicit-any
  const f = (fp ?? {}) as Record<string, any>;
  // deno-lint-ignore no-explicit-any
  const deckVerdict = (deck?.result as Record<string, any> | undefined)?.deck?.verdict;
  const gaps = checklist.filter((c) => c.status !== "yes").map((c) => c.label).slice(0, 4);
  return {
    facts: {
      name: f.full_name, startup: f.startup_name, sector: f.sector, stage: f.stage, country: f.country, business_model: f.business_model,
      revenue: f.monthly_revenue_range ?? vault("revenue_monthly"),
      traction: f.traction_summary ? String(f.traction_summary).slice(0, 600) : vault("traction")?.slice(0, 600) ?? null,
      raising: f.target_raise_usd ? `US$${Number(f.target_raise_usd).toLocaleString("en-US")}` : f.funding_target ?? vault("funding_ask_usd"),
      proof: checklist.filter((c) => c.status === "yes" && c.quote).map((c) => `${c.label}: "${String(c.quote).slice(0, 200)}"`).slice(0, 4),
      gaps, deck_verdict: typeof deckVerdict === "string" ? deckVerdict.slice(0, 300) : null,
    },
    ctx: raise
      ? { raise_ready: raise.ready === true ? true : raise.ready === false ? false : null, raise_why: String(raise.why ?? "").slice(0, 300) || null, raise_before: String(raise.before ?? "").slice(0, 200) || null }
      : {},
    gaps,
  };
}

// ── The chatbot check ──────────────────────────────────────────────────────
// The founder's question, asked of a plain chatbot (no data of ours), cached 7 days per
// question. null = couldn't check this time (the list is still given, just not marked).
async function chatbotNames(admin: SupabaseClient, uid: string, cr: Criteria): Promise<string[] | null> {
  const key = baselineKey(cr);
  const week = new Date(Date.now() - 7 * 86400_000).toISOString();
  const { data: hit } = await admin.from("investor_chatbot_baseline").select("names").eq("key", key).gt("created_at", week).maybeSingle();
  if (hit?.names?.length) return hit.names as string[];
  if (!(await allow(admin, { key: `hour:investor-agent-chatbot:${uid}`, limit: 10, windowS: 3600 }))) return null;
  try {
    const p = baselinePrompt(cr, COUNTRY_LABEL[cr.country] ?? cr.country);
    const out = await aiChain(CHAIN(), [{ role: "system", content: p.system }, { role: "user", content: p.user }],
      { maxTokens: 700, temperature: 0, json: true, timeoutMs: 20_000, maxWaitS: 4 });
    const names = parseNames(parseJson(out.text));
    if (!names.length) return null;
    await admin.from("investor_chatbot_baseline").upsert({ key, names, created_at: new Date().toISOString() });
    return names;
  } catch (e) {
    console.warn("investor-agent chatbot check", String(e));
    return null;
  }
}

// ── preview ────────────────────────────────────────────────────────────────
// deno-lint-ignore no-explicit-any
async function preview(admin: SupabaseClient, uid: string, b: any) {
  const cr = readCriteria(b.criteria);
  const [seen, me, map] = await Promise.all([delivered(admin, uid), founderOf(admin, uid), sectorMap(admin, cr, null)]);
  const cands = await candidates(admin, cr, seen, uid);
  const ranked = rank(cands, cr);
  const by = (s: string) => ranked.filter((x) => x.strength === s).length;
  const paid = ranked.filter(isPaid);
  // The well-known names that would have made the list without "less obvious first".
  const names = new Map(cands.map((c) => [c.id, c.name]));
  const shown = new Set(paid.slice(0, cr.count).map((p) => p.id));
  const pushed = cr.include_known ? [] : rank(cands, { ...cr, include_known: true }).filter(isPaid).slice(0, cr.count)
    .filter((x) => x.well_known && !shown.has(x.id)).map((x) => names.get(x.id) ?? "");
  return {
    total: ranked.length, strong: by("strong"), good: by("good"), possible: by("possible"), paid: Math.min(paid.length, cr.count),
    free: Math.min(FREE_EXTRAS, ranked.length - paid.length), already_given: seen.length,
    well_known_left_out: pushed.filter(Boolean).slice(0, 4), warnings: fitWarnings(cr, me.ctx),
    // Free: the companies like yours that raised lately (investor names come with the list).
    sector_map: map, backers: ranked.filter((x) => x.tier === 1 || x.tier === 2).length,
  };
}

// ── find ───────────────────────────────────────────────────────────────────
// deno-lint-ignore no-explicit-any
async function find(admin: SupabaseClient, uid: string, b: any) {
  const cr = readCriteria(b.criteria);
  const seen = await delivered(admin, uid);
  const cands = await candidates(admin, cr, seen, uid);
  // What a plain chatbot would name for the same question: marked, and moved down unless asked for.
  const chatbot = await chatbotNames(admin, uid, cr);
  const ranked = applyChatbot(rank(cands, cr), new Map(cands.map((c) => [c.id, c.name])), chatbot, !!cr.include_known);
  const best = ranked.filter(isPaid).slice(0, cr.count);
  const extras = ranked.filter((x) => !isPaid(x)).slice(0, FREE_EXTRAS);
  if (!best.length && !extras.length) throw new HttpError(404, "We couldn't find investors that fit yet. Try a broader sector, “anywhere in Africa”, or more investor types. You have not been charged.", "no_match");

  // Charge one at a time; deliver as many strong/good fits as the founder could pay for.
  const paid: Scored[] = [];
  for (const s of best) {
    const { error } = await admin.rpc("sim_spend_credits", { _user: uid, _feature: "investor", _cost: CREDITS_EACH });
    if (error) {
      if (/insufficient_credits/.test(error.message)) break;
      throw new Error(`spend: ${error.message}`);
    }
    paid.push(s);
  }
  if (best.length && !paid.length) {
    throw new HttpError(402, `You have no investor profiles left. Get Day Access (KES 100) for 5 investors, or Raise Week for 30.`, "insufficient_credits");
  }

  const all = [...paid, ...extras];
  const ids = all.map((p) => p.id);
  const results = (await buildResults(admin, all, cr, cands, new Set(extras.map((x) => x.id))))
    .map((r) => ({ ...r, chatbot: chatbot ? !!(all.find((x) => x.id === r.id) as { chatbot?: boolean } | undefined)?.chatbot : null }));
  const { data: run, error } = await admin.from("investor_agent_runs")
    .insert({ user_id: uid, criteria: cr, investor_ids: ids, results, charged: paid.length }).select("id, created_at").single();
  if (error || !run) {
    for (const _ of paid) await admin.rpc("sim_refund_credits", { _user: uid, _feature: "investor", _cost: CREDITS_EACH, _reason: "investor agent save failed" });
    throw new Error(`save run: ${error?.message}`);
  }
  // Paid profiles stay open for good.
  if (paid.length) await admin.from("billing_unlocks").insert(paid.map((p) => ({ user_id: uid, investor_key: p.id, source: "agent", expires_at: "2099-12-31T00:00:00Z" })));
  return {
    id: run.id, created_at: run.created_at, criteria: cr, results: await withEnrichment(admin, results, cr),
    asked: cr.count, delivered: paid.length, free: extras.length, short: paid.length < best.length,
    chatbot_checked: !!chatbot, sector_map: await sectorMap(admin, cr, new Set([...ids, ...seen])),
  };
}

interface Depth {
  portfolio_total: number; sector_count: number; africa_count: number; deals_total: number; leads: number;
  typical_round: string | null; last_deal: string | null; coinvestors: string[]; founders_here: number;
  well_known: boolean; specialist: boolean; confirmed: boolean;
}
interface Result {
  id: string; slug: string; name: string; type: string; website: string | null; application_url: string | null;
  hq: string | null; countries: string[]; sectors: string[]; stages: string[]; ticket: string | null;
  score: number; strength: string; reasons: string[];
  /** 1 backed companies like yours lately, 2 backed them before, 3 nearby sectors, 4 only says so. */
  tier?: number; peers?: Peer[]; evidence: string[]; stated: string[]; free?: boolean; depth: Depth;
  portfolio: { id: string; name: string; website: string | null; country: string | null; sectors: string[]; relevant: boolean }[];
  deals: { company: string; stage: string | null; amount: string | null; date: string | null; source: string | null }[];
  contacts: { name: string; title: string | null; email: string | null; source: string | null }[];
  people?: Person[]; founders?: { company: string; people: Person[] }[]; facts?: SiteFacts | null; enriched?: boolean;
  /** true = a plain AI chatbot named them too; false = it didn't; null/absent = not checked. */
  chatbot?: boolean | null;
  /** The fund's people we can show, and the one to email first. */
  team?: TeamPerson[]; who?: WhoToEmail | null;
  fund_news?: { title: string; amount: string | null; date: string | null; url: string }[];
  /** Pooled, anonymous: shown only when 5+ founders contacted them. */
  outcomes?: { founders: number; replied: number; meetings: number; median_days: number | null } | null;
}

const usd = (n: number | null) => n == null ? null : n >= 1e6 ? `US$${+(n / 1e6).toFixed(1)}M` : `US$${Math.round(n / 1e3)}k`;

// deno-lint-ignore no-explicit-any
type Any = any;
async function buildResults(admin: SupabaseClient, scored: Scored[], cr: Criteria, cands: Candidate[], free: Set<string>): Promise<Result[]> {
  const ids = scored.map((s) => s.id);
  const terms = sectorTerms(cr.sector);
  const [inv, port, deals, contacts] = await Promise.all([
    admin.from("investors").select("id, slug, name, investor_type, website, application_url, hq_country, countries_focus, sectors_focus, stages_focus, ticket_min_usd, ticket_max_usd, ticket_display").in("id", ids),
    admin.from("investor_portfolio").select("investor_id, companies(id, name, website, hq_country, sectors)").in("investor_id", ids),
    admin.from("deal_investors").select("investor_id, deal_id, deals!inner(stage, round_label, amount_usd, date_announced, source_url, status, companies(name))").in("investor_id", ids).eq("deals.status", "published"),
    admin.from("investor_contacts").select("investor_id, contact_name, title, email, source").in("investor_id", ids),
  ]);
  // Co-investors: who else was in their deals.
  const dealIds = [...new Set(((deals.data ?? []) as Any[]).map((d) => d.deal_id))];
  const co = dealIds.length
    ? await admin.from("deal_investors").select("deal_id, investor_id, investors(name)").in("deal_id", dealIds.slice(0, 400))
    : { data: [] as Any[] };
  const coRows = ((co.data ?? []) as Any[]).map((r) => ({ deal_id: r.deal_id, investor_id: r.investor_id, name: r.investors?.name ?? "" }));
  const byId = new Map(((inv.data ?? []) as Any[]).map((i) => [i.id, i]));
  const cand = new Map(cands.map((c) => [c.id, c]));
  return scored.map((s) => {
    const i: Any = byId.get(s.id) ?? {};
    const c = cand.get(s.id);
    const pf = dedupeByName(((port.data ?? []) as Any[]).filter((p) => p.investor_id === s.id && p.companies).map((p) => {
      const x = p.companies;
      const relevant = (x.sectors ?? []).some((y: string) => terms.some((t) => y.toLowerCase().includes(t.trim())));
      return { id: x.id as string, name: x.name as string, website: x.website as string | null, country: x.hq_country as string | null, sectors: (x.sectors ?? []).slice(0, 3) as string[], relevant };
    }).sort((a, b) => Number(b.relevant) - Number(a.relevant) || Number(b.country === cr.country) - Number(a.country === cr.country) || Number(AFRICA.includes(b.country ?? "")) - Number(AFRICA.includes(a.country ?? ""))),
      (p) => p.name).slice(0, 8);
    const mine = ((deals.data ?? []) as Any[]).filter((d) => d.investor_id === s.id);
    const dl = dedupeByName(mine.map((d) => ({
      company: (d.deals.companies?.name ?? "—") as string, stage: (d.deals.round_label || d.deals.stage) as string | null,
      amount: usd(d.deals.amount_usd == null ? null : Number(d.deals.amount_usd)), date: d.deals.date_announced as string | null, source: d.deals.source_url as string | null,
    })).sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? ""))), (d) => `${d.company} ${d.date ?? ""}`).slice(0, 5);
    const ct = ((contacts.data ?? []) as Any[]).filter((x) => x.investor_id === s.id && (x.contact_name || x.email))
      .map((x) => ({ name: (x.contact_name || "Public email") as string, title: x.title as string | null, email: x.email as string | null, source: x.source as string | null })).slice(0, 4);
    const ticket = i.ticket_display || (i.ticket_min_usd || i.ticket_max_usd
      ? [usd(num(i.ticket_min_usd)), usd(num(i.ticket_max_usd))].filter(Boolean).join(" – ") : null);
    return {
      id: s.id, slug: i.slug, name: i.name, type: i.investor_type, website: i.website, application_url: i.application_url,
      hq: i.hq_country ? COUNTRY_LABEL[i.hq_country] ?? i.hq_country : null, countries: (i.countries_focus ?? []).slice(0, 8),
      sectors: (i.sectors_focus ?? []).slice(0, 8), stages: (i.stages_focus ?? []).slice(0, 5), ticket,
      score: s.score, strength: s.strength, tier: s.tier, peers: s.peers, reasons: s.reasons, evidence: s.evidence, stated: s.stated, free: free.has(s.id) || undefined,
      depth: {
        portfolio_total: c?.port_total ?? 0, sector_count: c?.port_sector ?? 0, africa_count: c?.port_africa ?? 0,
        deals_total: c?.deals_total ?? 0, leads: c?.leads ?? 0, typical_round: usd(c?.avg_round_usd ?? null), last_deal: c?.last_deal ?? null,
        coinvestors: topCoinvestors(coRows, s.id, new Set(mine.map((d) => d.deal_id as string))), founders_here: c?.delivered_recent ?? 0,
        well_known: s.well_known, specialist: s.specialist, confirmed: !!c?.confirmed,
      },
      portfolio: pf, deals: dl, contacts: ct,
    };
  });
}

// ── Enrichment: one read of their site (cached) + portfolio founders ──────
async function withEnrichment(admin: SupabaseClient, results: Result[], cr: Criteria | null): Promise<Result[]> {
  const ids = results.map((r) => r.id);
  const cos = results.flatMap((r) => r.portfolio.map((p) => p.id));
  const fresh = new Date(Date.now() - CACHE_DAYS * 86400_000).toISOString();
  const since = new Date(Date.now() - 730 * 86400_000).toISOString().slice(0, 10);
  const [ie, ce, tm, fn, oc] = await Promise.all([
    admin.from("investor_enrichment").select("investor_id, people, facts, facts_at").in("investor_id", ids),
    cos.length ? admin.from("company_enrichment").select("company_id, founders").in("company_id", cos).gt("fetched_at", fresh) : Promise.resolve({ data: [] }),
    admin.from("investor_team").select("investor_id, name, title, level, email, linkedin, sectors, countries, evidence, last_seen").in("investor_id", ids).limit(400),
    admin.from("fund_news").select("investor_id, title, amount_usd, url, announced_on").in("investor_id", ids).gte("announced_on", since).order("announced_on", { ascending: false }),
    admin.rpc("investor_outcome_stats", { _ids: ids }),
  ]);
  const terms = cr ? sectorTerms(cr.sector) : [];
  const team = new Map<string, TeamPerson[]>();
  for (const t of (tm.data ?? []) as Any[]) {
    const list = team.get(t.investor_id) ?? [];
    list.push({ name: t.name, title: t.title, level: t.level, email: t.email, linkedin: t.linkedin, sectors: t.sectors ?? [], countries: t.countries ?? [], evidence: t.evidence ?? [], last_seen: t.last_seen });
    team.set(t.investor_id, list);
  }
  const news = new Map<string, Result["fund_news"]>();
  for (const f of (fn.data ?? []) as Any[]) {
    const list = news.get(f.investor_id) ?? [];
    if (list.length < 2) list.push({ title: f.title, amount: usd(f.amount_usd == null ? null : Number(f.amount_usd)), date: f.announced_on, url: f.url });
    news.set(f.investor_id, list);
  }
  const stats = new Map<string, Result["outcomes"]>(((oc.data ?? []) as Any[]).map((o) => [o.investor_id, {
    founders: o.founders, replied: o.replied, meetings: o.meetings, median_days: o.median_days == null ? null : Number(o.median_days),
  }]));
  const rows = new Map<string, Any>(((ie.data ?? []) as Any[]).map((x) => [x.investor_id, x]));
  const cf = new Map<string, Person[]>((((ce as Any).data ?? []) as Any[]).map((x) => [x.company_id, x.founders as Person[]]));
  return results.map((r) => {
    const e = rows.get(r.id);
    return {
      ...r, enriched: !!e?.facts_at && e.facts_at > fresh,
      people: e?.people?.length ? e.people : r.people ?? [],
      facts: e?.facts ?? r.facts ?? null,
      founders: r.portfolio.filter((p) => (cf.get(p.id) ?? []).length).map((p) => ({ company: p.name, people: cf.get(p.id)! })),
      team: team.get(r.id) ?? [],
      who: whoToEmail(team.get(r.id) ?? [], terms, cr?.country ?? ""),
      fund_news: news.get(r.id) ?? [],
      outcomes: stats.get(r.id) ?? null,
    };
  });
}

async function ownRun(admin: SupabaseClient, uid: string, runId: string) {
  if (!UUID.test(runId)) throw new HttpError(404, "We couldn't find that list.");
  const { data: run } = await admin.from("investor_agent_runs").select("id, user_id, investor_ids, results, criteria").eq("id", runId).maybeSingle();
  if (!run || run.user_id !== uid) throw new HttpError(404, "We couldn't find that list.");
  return run as { id: string; user_id: string; investor_ids: string[]; results: Result[]; criteria: Criteria };
}
function resultIn(run: { investor_ids: string[]; results: Result[] }, invId: string): Result {
  const r = run.investor_ids.includes(invId) ? run.results.find((x) => x.id === invId) : null;
  if (!r) throw new HttpError(404, "We couldn't find that investor in your list.");
  return r;
}

/** Read an investor's site once (people + facts) and cache it. */
async function readInvestorSite(admin: SupabaseClient, id: string, name: string, website: string | null) {
  const x = await investorSite(website, name, CHAIN());
  if (!x.ok) return x;
  const now = new Date().toISOString();
  const { data: had } = await admin.from("investor_enrichment").select("investor_id").eq("investor_id", id).maybeSingle();
  const row = { people: x.people, facts: x.facts, facts_at: now, sources: x.facts.sources, fetched_at: now };
  if (had) await admin.from("investor_enrichment").update(row).eq("investor_id", id);
  else await admin.from("investor_enrichment").insert({ investor_id: id, ...row });
  // Everyone named on their own team pages joins the fund's deal team, with the page as proof.
  for (const p of x.people) {
    await admin.rpc("investor_team_add", {
      _investor: id, _name: p.name, _title: p.role || null, _email: null, _linkedin: p.linkedin && /linkedin\.com\/in\//i.test(p.linkedin) ? p.linkedin : null,
      _evidence: { kind: "team_page", url: p.source || x.facts.sources[0] || website || "" }, _sectors: [], _countries: [],
    });
  }
  return x;
}

// deno-lint-ignore no-explicit-any
async function enrich(admin: SupabaseClient, uid: string, b: any) {
  const run = await ownRun(admin, uid, String(b.run_id ?? ""));
  const invId = String(b.investor_id ?? "");
  const r = resultIn(run, invId);

  const fresh = new Date(Date.now() - CACHE_DAYS * 86400_000).toISOString();
  const { data: cached } = await admin.from("investor_enrichment").select("investor_id").eq("investor_id", invId).gt("facts_at", fresh).maybeSingle();
  // Founders of up to 2 relevant portfolio companies with a website.
  const cos = r.portfolio.filter((p) => p.website).sort((a, b) => Number(b.relevant) - Number(a.relevant)).slice(0, 2);
  const { data: cosCached } = cos.length
    ? await admin.from("company_enrichment").select("company_id").in("company_id", cos.map((c) => c.id)).gt("fetched_at", fresh)
    : { data: [] as { company_id: string }[] };
  const have = new Set((cosCached ?? []).map((c: { company_id: string }) => c.company_id));

  // One at a time: parallel page reads + AI calls trip the AI rate limit.
  let failed = 0;
  if (!cached && !(await readInvestorSite(admin, invId, r.name, r.website)).ok) failed++;
  for (const c of cos.filter((c) => !have.has(c.id))) {
    const x = await peopleFrom(c.website, c.name, "founders", CHAIN());
    if (x.ok) await admin.from("company_enrichment").upsert({ company_id: c.id, founders: x.people, sources: x.sources, fetched_at: new Date().toISOString() });
    else failed++;
  }
  if (failed) await logError("investor-agent", "enrich: site or AI unavailable", { investor: r.name, failed }, uid);
  const [out] = await withEnrichment(admin, [r], run.criteria);
  // Keep what we found in the saved list, so it re-opens and emails in full.
  await admin.from("investor_agent_runs").update({ results: run.results.map((x) => (x.id === invId ? { ...out, enriched: undefined } : x)) }).eq("id", run.id);
  return { ...out, enriched: failed === 0, retry: failed > 0 };
}

// ── Writing help and pitch prep ────────────────────────────────────────────
async function aiLimit(admin: SupabaseClient, uid: string, kind: string) {
  if (!(await allow(admin, { key: `hour:investor-agent-ai:${uid}`, limit: 20, windowS: 3600 }, daily("investor-agent-ai", uid, 60)))) {
    throw new HttpError(429, "You've used the writing help a lot today. Try again later.", "limit");
  }
  await admin.from("ai_usage").insert({ user_id: uid, kind });
}

function investorFactsOf(r: Result): InvestorFacts {
  const relevant = r.portfolio.filter((p) => p.relevant).map((p) => p.name).slice(0, 5);
  const who = r.who ?? null;
  const person = who ? { name: who.name, role: who.title ?? "" } : r.people?.[0] ?? null;
  const contact = r.contacts.find((c) => c.name && c.name !== "Public email");
  return {
    name: r.name, type: r.type, hq: r.hq, ticket: r.ticket, evidence: r.evidence ?? r.reasons, quotes: (r.facts?.quotes ?? []).map((q) => q.text).slice(0, 3),
    relevant_portfolio: relevant, intro_via: introVia(r.founders ?? [], relevant),
    contact: person ? `${person.name}${person.role ? ` (${person.role})` : ""}` : contact ? `${contact.name}${contact.title ? ` (${contact.title})` : ""}` : null,
  };
}

async function saveNote(admin: SupabaseClient, uid: string, investorId: string, runId: string | null, patch: Record<string, unknown>) {
  const { error } = await admin.from("investor_agent_notes").upsert(
    { user_id: uid, investor_id: investorId, ...(runId ? { run_id: runId } : {}), ...patch, updated_at: new Date().toISOString() },
    { onConflict: "user_id,investor_id" },
  );
  if (error) throw new Error(`note: ${error.message}`);
}

// deno-lint-ignore no-explicit-any
async function draft(admin: SupabaseClient, uid: string, b: any) {
  const run = await ownRun(admin, uid, String(b.run_id ?? ""));
  const [r] = await withEnrichment(admin, [resultIn(run, String(b.investor_id ?? ""))], run.criteria);
  await aiLimit(admin, uid, "agent_draft");
  const me = await founderOf(admin, uid);
  const p = draftPrompt(me.facts, investorFactsOf(r));
  const out = await aiChain(CHAIN(), [{ role: "system", content: p.system }, { role: "user", content: p.user }], { maxTokens: 1100, temperature: 0.4, json: true, timeoutMs: 30_000 });
  const drafts = cleanDrafts(parseJson(out.text));
  if (!drafts) throw new HttpError(502, "The writing help didn't answer properly. Try again.");
  await saveNote(admin, uid, r.id, run.id, { drafts });
  return { drafts };
}

// deno-lint-ignore no-explicit-any
async function prep(admin: SupabaseClient, uid: string, b: any) {
  const run = await ownRun(admin, uid, String(b.run_id ?? ""));
  const [r] = await withEnrichment(admin, [resultIn(run, String(b.investor_id ?? ""))], run.criteria);
  await aiLimit(admin, uid, "agent_prep");
  const me = await founderOf(admin, uid);
  const warnings = fitWarnings(run.criteria, me.ctx).filter((w) => !w.startsWith("Your Founder DNA"));
  const p = prepPrompt({ ...me.facts, gaps: me.gaps }, investorFactsOf(r));
  const out = await aiChain(CHAIN(), [{ role: "system", content: p.system }, { role: "user", content: p.user }], { maxTokens: 900, temperature: 0.3, json: true, timeoutMs: 30_000 });
  const prepped = cleanPrep(parseJson(out.text), me.gaps, warnings);
  if (!prepped) throw new HttpError(502, "The prep didn't come back properly. Try again.");
  await saveNote(admin, uid, r.id, run.id, { prep: { ...prepped, investor: r.name, type: r.type } });
  return { prep: prepped };
}

/** The next Simulator meeting uses this investor's prep (read by sim-room). */
// deno-lint-ignore no-explicit-any
async function practise(admin: SupabaseClient, uid: string, b: any) {
  const id = String(b.investor_id ?? "");
  if (!UUID.test(id)) throw new HttpError(400, "Unknown investor");
  const { data } = await admin.from("investor_agent_notes").select("id, prep").eq("user_id", uid).eq("investor_id", id).maybeSingle();
  if (!data?.prep) throw new HttpError(400, "Get the prep for this investor first.");
  await admin.from("investor_agent_notes").update({ practise_at: new Date().toISOString() }).eq("id", data.id);
  return { ok: true };
}

// deno-lint-ignore no-explicit-any
async function outcome(admin: SupabaseClient, uid: string, b: any) {
  const id = String(b.investor_id ?? "");
  const status = b.status === null ? null : String(b.status ?? "");
  if (!UUID.test(id) || (status !== null && !OUTCOMES.includes(status))) throw new HttpError(400, "Unknown outcome");
  const runId = UUID.test(String(b.run_id ?? "")) ? String(b.run_id) : null;
  if (runId) resultIn(await ownRun(admin, uid, runId), id);
  else {
    // Only investors this founder was given.
    const { count } = await admin.from("investor_agent_runs").select("id", { count: "exact", head: true }).eq("user_id", uid).contains("investor_ids", [id]);
    if (!count) throw new HttpError(404, "We couldn't find that investor in your lists.");
  }
  const note = typeof b.note === "string" ? b.note.trim().slice(0, 1000) : undefined;
  await saveNote(admin, uid, id, runId, { status, ...(note !== undefined ? { note } : {}) });
  // Move the investor along in the founder's tracker, if it's there.
  const stage = status ? OUTCOME_STAGE[status] : null;
  let tracker = false;
  if (stage) {
    const { data } = await admin.from("crm_investors").update({ stage_id: stage, last_contact: new Date().toISOString().slice(0, 10), updated_at: new Date().toISOString() })
      .eq("user_id", uid).eq("investor_listing_id", id).select("id");
    tracker = !!data?.length;
  }
  return { ok: true, status, tracker };
}

async function notes(admin: SupabaseClient, uid: string, runId: string) {
  const run = await ownRun(admin, uid, runId);
  const { data } = await admin.from("investor_agent_notes").select("investor_id, status, note, drafts, prep, practise_at").eq("user_id", uid).in("investor_id", run.investor_ids);
  return { notes: data ?? [] };
}

// ── list / get ─────────────────────────────────────────────────────────────
async function list(admin: SupabaseClient, uid: string) {
  const { data } = await admin.from("investor_agent_runs").select("id, criteria, charged, created_at, results").eq("user_id", uid).order("created_at", { ascending: false }).limit(30);
  return { runs: ((data ?? []) as Any[]).map((r) => ({ id: r.id, criteria: r.criteria, charged: r.charged, created_at: r.created_at, names: ((r.results ?? []) as Result[]).map((x) => x.name) })) };
}

async function getRun(admin: SupabaseClient, uid: string, id: string) {
  if (!UUID.test(id)) throw new HttpError(404, "We couldn't find that list.");
  const { data: run } = await admin.from("investor_agent_runs").select("id, user_id, criteria, results, charged, created_at").eq("id", id).maybeSingle();
  if (!run || run.user_id !== uid) throw new HttpError(404, "We couldn't find that list.");
  const cr = run.criteria as Criteria;
  const [results, map] = await Promise.all([
    withEnrichment(admin, run.results as Result[], cr),
    cr?.sector ? sectorMap(admin, cr, new Set(await delivered(admin, uid))) : Promise.resolve([]),
  ]);
  return { id: run.id, criteria: run.criteria, created_at: run.created_at, delivered: run.charged, results, sector_map: map };
}

// ── Data drive: fill directory gaps from investors' own sites ──────────────
async function dataDrive(admin: SupabaseClient, limit: number) {
  const started = Date.now();
  const { data: queue, error } = await admin.rpc("investor_data_queue", { _limit: Math.min(Math.max(limit, 1), 60) });
  if (error) throw new Error(`queue: ${error.message}`);
  let read = 0, filled = 0, failed = 0;
  for (const q of (queue ?? []) as { id: string; name: string; website: string }[]) {
    if (Date.now() - started > 120_000) break;          // stay inside the function's time limit
    const x = await readInvestorSite(admin, q.id, q.name, q.website);
    const now = new Date().toISOString();
    if (!x.ok) { failed++; await admin.from("investors").update({ site_facts_at: now }).eq("id", q.id); continue; }
    read++;
    // Only fill what's empty, and only from what their own site says.
    const { data: inv } = await admin.from("investors").select("ticket_min_usd, ticket_max_usd, stages_focus, application_url").eq("id", q.id).maybeSingle();
    const patch: Record<string, unknown> = { site_facts_at: now };
    if (inv && inv.ticket_min_usd == null && inv.ticket_max_usd == null && (x.facts.ticket_min_usd || x.facts.ticket_max_usd)) {
      patch.ticket_min_usd = x.facts.ticket_min_usd; patch.ticket_max_usd = x.facts.ticket_max_usd;
    }
    if (inv && !(inv.stages_focus ?? []).length && x.facts.stages.length) patch.stages_focus = x.facts.stages;
    if (inv && !inv.application_url && x.facts.apply_url) patch.application_url = x.facts.apply_url;
    if (Object.keys(patch).length > 1) filled++;
    await admin.from("investors").update(patch).eq("id", q.id);
    if (x.facts.emails.length) {
      const { data: known } = await admin.from("investor_contacts").select("email").eq("investor_id", q.id);
      const have = new Set(((known ?? []) as { email: string | null }[]).map((k) => (k.email ?? "").toLowerCase()));
      const add = x.facts.emails.filter((e) => !have.has(e)).map((email) => ({ investor_id: q.id, contact_name: "Public email", email, source: x.facts.sources[0] ?? q.website }));
      if (add.length) await admin.from("investor_contacts").insert(add);
    }
  }
  return { queued: (queue ?? []).length, read, filled, failed, seconds: Math.round((Date.now() - started) / 1000) };
}
