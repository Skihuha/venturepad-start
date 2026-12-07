// ── investor-agent: a founder's 5 (or 10) best-fit investors ────────────────
// Signed-in founders only.
//   preview {criteria}        → how many investors fit (free; no names).
//   find {criteria}           → the best N we haven't given this founder before. Each one
//                               uses one "investor" allowance (or 2 old credits); we deliver
//                               as many as were paid for. Profiles stay unlocked for good.
//   enrich {run_id, investor_id} → key people (from the investor's own website) and founders
//                               of relevant portfolio companies (from their websites). Only
//                               names that are really on the page are kept; cached 30 days.
//   list / get {id}           → past runs.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { aiChain, chainFromEnv } from "../_shared/ai.ts";
import { parseJson } from "../_shared/deal-core.ts";
import {
  AFRICA, AGNOSTIC, type AgentStage, type Candidate, COUNTRY_LABEL, type Criteria, htmlText, type InvestorKind,
  pageLinks, type Person, rank, regionOf, sectorTerms, stageTerms, teamPages, typesFor, verifyPeople,
} from "../_shared/investor-match.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
class HttpError extends Error { constructor(public status: number, message: string, public code?: string) { super(message); } }

const CREDITS_EACH = 2;                 // old credits per investor when there's no package
const CACHE_DAYS = 30;
const CHAIN = () => chainFromEnv("INVESTOR_AGENT_CHAIN", ["groq:openai/gpt-oss-20b", "groq:openai/gpt-oss-120b", "groq:qwen/qwen3.8-27b"]);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Sign in to find investors", code: "auth_required" }, 401);
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return json({ error: "Your session has ended — sign in again", code: "auth_required" }, 401);
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  try {
    const body = await req.json().catch(() => ({}));
    switch (body.action) {
      case "preview": return json(await preview(admin, user.id, body));
      case "find": return json(await find(admin, user.id, body));
      case "enrich": return json(await enrich(admin, user.id, body));
      case "list": return json(await list(admin, user.id));
      case "get": return json(await getRun(admin, user.id, String(body.id ?? "")));
      default: return json({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, code: e.code }, e.status);
    console.error("investor-agent", e);
    return json({ error: "Something went wrong finding investors. You have not been charged." }, 500);
  }
});

// ── Criteria ───────────────────────────────────────────────────────────────
const STAGES: AgentStage[] = ["pre_seed", "seed", "series_a", "growth"];
const KINDS: InvestorKind[] = ["vc", "angels", "accelerator", "impact", "debt"];

function readCriteria(raw: unknown): Criteria {
  const r = (raw ?? {}) as Record<string, unknown>;
  const sector = String(r.sector ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  if (sector.length < 2) throw new HttpError(400, "Tell us your sector first.", "bad_criteria");
  const stage = STAGES.includes(r.stage as AgentStage) ? r.stage as AgentStage : "seed";
  const country = /^[A-Z]{2}$/.test(String(r.country ?? "")) && AFRICA.includes(String(r.country)) ? String(r.country) : "";
  const raise = Number(r.raise_usd);
  const kinds = Array.isArray(r.kinds) ? (r.kinds as unknown[]).filter((k): k is InvestorKind => KINDS.includes(k as InvestorKind)) : [];
  return { sector, stage, country, raise_usd: Number.isFinite(raise) && raise > 0 ? Math.min(raise, 1e9) : null, kinds, count: Number(r.count) === 10 ? 10 : 5 };
}

const like = (terms: string[]) => [...new Set(terms.map((t) => `%${t.toLowerCase().trim()}%`))];

async function candidates(admin: SupabaseClient, cr: Criteria, exclude: string[]): Promise<Candidate[]> {
  const geo = cr.country ? [cr.country, ...regionOf(cr.country), "AFRICA"] : ["AFRICA"];
  const { data, error } = await admin.rpc("investor_agent_candidates", {
    _sector: like(sectorTerms(cr.sector)), _agnostic: like(AGNOSTIC), _stage: like(stageTerms(cr.stage)), _country: cr.country,
    _geo: geo, _africa: AFRICA, _types: typesFor(cr.kinds), _exclude: exclude,
  });
  if (error) throw new Error(`candidates: ${error.message}`);
  return (data ?? []).map((c: Candidate) => ({ ...c, ticket_min_usd: num(c.ticket_min_usd), ticket_max_usd: num(c.ticket_max_usd), avg_round_usd: num(c.avg_round_usd) }));
}
const num = (x: unknown) => (x == null ? null : Number(x));

async function delivered(admin: SupabaseClient, uid: string): Promise<string[]> {
  const { data } = await admin.from("investor_agent_runs").select("investor_ids").eq("user_id", uid);
  return [...new Set((data ?? []).flatMap((r: { investor_ids: string[] }) => r.investor_ids))];
}

// ── preview ────────────────────────────────────────────────────────────────
async function preview(admin: SupabaseClient, uid: string, b: any) {
  const cr = readCriteria(b.criteria);
  const seen = await delivered(admin, uid);
  const ranked = rank(await candidates(admin, cr, seen), cr);
  const by = (s: string) => ranked.filter((x) => x.strength === s).length;
  return { total: ranked.length, strong: by("strong"), good: by("good"), possible: by("possible"), already_given: seen.length };
}

// ── find ───────────────────────────────────────────────────────────────────
async function find(admin: SupabaseClient, uid: string, b: any) {
  const cr = readCriteria(b.criteria);
  const seen = await delivered(admin, uid);
  const ranked = rank(await candidates(admin, cr, seen), cr).slice(0, cr.count);
  if (!ranked.length) throw new HttpError(404, "We couldn't find investors that fit yet. Try a broader sector, “anywhere in Africa”, or more investor types. You have not been charged.", "no_match");

  // Charge one at a time; deliver as many as the founder could pay for.
  const paid: typeof ranked = [];
  for (const s of ranked) {
    const { error } = await admin.rpc("sim_spend_credits", { _user: uid, _feature: "investor", _cost: CREDITS_EACH });
    if (error) {
      if (/insufficient_credits/.test(error.message)) break;
      throw new Error(`spend: ${error.message}`);
    }
    paid.push(s);
  }
  if (!paid.length) {
    throw new HttpError(402, `You have no investor profiles left. Get Day Access (KES 100) for 5 investors, or Raise Week for 30.`, "insufficient_credits");
  }

  const ids = paid.map((p) => p.id);
  const results = await buildResults(admin, ids, paid, cr);
  const { data: run, error } = await admin.from("investor_agent_runs")
    .insert({ user_id: uid, criteria: cr, investor_ids: ids, results, charged: ids.length }).select("id, created_at").single();
  if (error || !run) {
    for (const _ of ids) await admin.rpc("sim_refund_credits", { _user: uid, _feature: "investor", _cost: CREDITS_EACH, _reason: "investor agent save failed" });
    throw new Error(`save run: ${error?.message}`);
  }
  // Their profile pages stay open for good.
  await admin.from("billing_unlocks").insert(ids.map((id) => ({ user_id: uid, investor_key: id, source: "agent", expires_at: "2099-12-31T00:00:00Z" })));
  return {
    id: run.id, created_at: run.created_at, criteria: cr, results: await withEnrichment(admin, results),
    asked: cr.count, delivered: ids.length, short: ids.length < ranked.length,
  };
}

interface Result {
  id: string; slug: string; name: string; type: string; website: string | null; application_url: string | null;
  hq: string | null; countries: string[]; sectors: string[]; stages: string[]; ticket: string | null;
  score: number; strength: string; reasons: string[];
  portfolio: { id: string; name: string; website: string | null; country: string | null; sectors: string[]; relevant: boolean }[];
  deals: { company: string; stage: string | null; amount: string | null; date: string | null; source: string | null }[];
  contacts: { name: string; title: string | null; email: string | null; source: string | null }[];
  people?: Person[]; founders?: { company: string; people: Person[] }[]; enriched?: boolean;
}

const usd = (n: number | null) => n == null ? null : n >= 1e6 ? `US$${+(n / 1e6).toFixed(1)}M` : `US$${Math.round(n / 1e3)}k`;

async function buildResults(admin: SupabaseClient, ids: string[], scored: ReturnType<typeof rank>, cr: Criteria): Promise<Result[]> {
  const terms = sectorTerms(cr.sector);
  const [inv, port, deals, contacts] = await Promise.all([
    admin.from("investors").select("id, slug, name, investor_type, website, application_url, hq_country, countries_focus, sectors_focus, stages_focus, ticket_min_usd, ticket_max_usd, ticket_display").in("id", ids),
    admin.from("investor_portfolio").select("investor_id, companies(id, name, website, hq_country, sectors)").in("investor_id", ids),
    admin.from("deal_investors").select("investor_id, deals!inner(stage, round_label, amount_usd, date_announced, source_url, status, companies(name))").in("investor_id", ids).eq("deals.status", "published"),
    admin.from("investor_contacts").select("investor_id, contact_name, title, email, source").in("investor_id", ids),
  ]);
  const byId = new Map((inv.data ?? []).map((i: any) => [i.id, i]));
  return scored.map((s) => {
    const i: any = byId.get(s.id) ?? {};
    const pf = (port.data ?? []).filter((p: any) => p.investor_id === s.id && p.companies).map((p: any) => {
      const c = p.companies;
      const relevant = (c.sectors ?? []).some((x: string) => terms.some((t) => x.toLowerCase().includes(t.trim())));
      return { id: c.id, name: c.name, website: c.website, country: c.hq_country, sectors: (c.sectors ?? []).slice(0, 3), relevant };
    }).sort((a: any, b: any) => Number(b.relevant) - Number(a.relevant) || Number(b.country === cr.country) - Number(a.country === cr.country) || Number(AFRICA.includes(b.country)) - Number(AFRICA.includes(a.country)))
      .slice(0, 8);
    const dl = (deals.data ?? []).filter((d: any) => d.investor_id === s.id).map((d: any) => ({
      company: d.deals.companies?.name ?? "—", stage: d.deals.round_label || d.deals.stage, amount: usd(d.deals.amount_usd == null ? null : Number(d.deals.amount_usd)),
      date: d.deals.date_announced, source: d.deals.source_url,
    })).sort((a: any, b: any) => String(b.date ?? "").localeCompare(String(a.date ?? ""))).slice(0, 5);
    const ct = (contacts.data ?? []).filter((c: any) => c.investor_id === s.id && c.contact_name)
      .map((c: any) => ({ name: c.contact_name, title: c.title, email: c.email, source: c.source })).slice(0, 4);
    const ticket = i.ticket_display || (i.ticket_min_usd || i.ticket_max_usd
      ? [usd(num(i.ticket_min_usd)), usd(num(i.ticket_max_usd))].filter(Boolean).join(" – ") : null);
    return {
      id: s.id, slug: i.slug, name: i.name, type: i.investor_type, website: i.website, application_url: i.application_url,
      hq: i.hq_country ? COUNTRY_LABEL[i.hq_country] ?? i.hq_country : null, countries: (i.countries_focus ?? []).slice(0, 8),
      sectors: (i.sectors_focus ?? []).slice(0, 8), stages: (i.stages_focus ?? []).slice(0, 5), ticket,
      score: s.score, strength: s.strength, reasons: s.reasons, portfolio: pf, deals: dl, contacts: ct,
    };
  });
}

// ── Enrichment: people from websites (cached) ─────────────────────────────
async function withEnrichment(admin: SupabaseClient, results: Result[]): Promise<Result[]> {
  const ids = results.map((r) => r.id);
  const cos = results.flatMap((r) => r.portfolio.map((p) => p.id));
  const fresh = new Date(Date.now() - CACHE_DAYS * 86400_000).toISOString();
  const [ie, ce] = await Promise.all([
    admin.from("investor_enrichment").select("investor_id, people").in("investor_id", ids).gt("fetched_at", fresh),
    cos.length ? admin.from("company_enrichment").select("company_id, founders").in("company_id", cos).gt("fetched_at", fresh) : Promise.resolve({ data: [] }),
  ]);
  const ip = new Map<string, Person[]>((ie.data ?? []).map((x: any) => [x.investor_id, x.people as Person[]]));
  const cf = new Map<string, Person[]>(((ce as any).data ?? []).map((x: any) => [x.company_id, x.founders as Person[]]));
  return results.map((r) => ({
    ...r, enriched: ip.has(r.id),
    people: ip.get(r.id) ?? [],
    founders: r.portfolio.filter((p) => (cf.get(p.id) ?? []).length).map((p) => ({ company: p.name, people: cf.get(p.id)! })),
  }));
}

const UA = "Mozilla/5.0 (compatible; VenturePrepBot/1.0; +https://ventureprep.app)";

async function fetchPage(u: string, ms = 7000): Promise<{ html: string; url: string } | null> {
  try {
    const target = /^https?:\/\//i.test(u) ? u : `https://${u}`;
    const res = await fetch(target, { headers: { "User-Agent": UA, Accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(ms) });
    if (!res.ok || !/html/i.test(res.headers.get("content-type") ?? "html")) return null;
    const html = (await res.text()).slice(0, 600_000);
    return { html, url: res.url || target };
  } catch { return null; }
}

const PEOPLE_SYSTEM = `You read text copied from an organisation's website and list the people named on it who work there.
Answer with JSON only: {"people":[{"name":"Full Name","role":"their title","linkedin":"url or null"}]}.
Copy names exactly as written. Only people the text says work at the organisation (partners, founders, directors, team).
Never add anyone who is not in the text. If nobody is named, return {"people":[]}.`;

/** People who work at an organisation, read from its website (home + team/about pages). */
/** `ok` is false when the site couldn't be read or the AI never answered — such a result
 *  is not cached, so the next view tries again. */
async function peopleFrom(website: string | null, org: string, focus: "team" | "founders"): Promise<{ people: Person[]; sources: string[]; ok: boolean }> {
  if (!website) return { people: [], sources: [], ok: true };
  const home = await fetchPage(website);
  if (!home) return { people: [], sources: [], ok: false };
  const pages = [home, ...(await Promise.all(teamPages(pageLinks(home.html, home.url), home.url, focus === "team" ? 2 : 1).map((u) => fetchPage(u, 6000))))]
    .filter((p): p is { html: string; url: string } => !!p);
  const people: Person[] = [];
  const sources: string[] = [];
  let answered = 0;
  // Team pages first: that's where names are.
  for (const p of pages.slice(1).concat(pages[0])) {
    const text = htmlText(p.html);
    if (text.length < 80) continue;
    const links = pageLinks(p.html, p.url);
    const want = focus === "team" ? "the investment team: partners, managing directors, principals, founders of the firm" : "the founders, co-founders and CEO of the company";
    try {
      const r = await aiChain(CHAIN(), [
        { role: "system", content: PEOPLE_SYSTEM },
        { role: "user", content: `Organisation: ${org}\nPage: ${p.url}\nList ${want}.\nLinkedIn links on the page:\n${links.filter((l) => /linkedin\.com\/in\//i.test(l)).slice(0, 40).join("\n") || "(none)"}\n\nPage text:\n"""\n${text.slice(0, 9000)}\n"""` },
      ], { maxTokens: 700, temperature: 0, json: true, timeoutMs: 15_000, maxWaitS: 5 });
      answered++;
      const found = verifyPeople(parseJson(r.text), text, links, p.url, focus === "team" ? 6 : 3)
        .filter((x) => !people.some((y) => y.name.toLowerCase() === x.name.toLowerCase()));
      if (found.length) { people.push(...found); sources.push(p.url); }
    } catch (e) { console.warn("investor-agent people", org, String(e)); }
    if (people.length >= (focus === "team" ? 6 : 3)) break;
  }
  return { people, sources, ok: answered > 0 || people.length > 0 };
}

async function enrich(admin: SupabaseClient, uid: string, b: any) {
  const runId = String(b.run_id ?? "");
  const invId = String(b.investor_id ?? "");
  const { data: run } = await admin.from("investor_agent_runs").select("id, user_id, investor_ids, results").eq("id", runId).maybeSingle();
  if (!run || run.user_id !== uid || !run.investor_ids.includes(invId)) throw new HttpError(404, "We couldn't find that investor in your list.");
  const r = (run.results as Result[]).find((x) => x.id === invId);
  if (!r) throw new HttpError(404, "We couldn't find that investor in your list.");

  const fresh = new Date(Date.now() - CACHE_DAYS * 86400_000).toISOString();
  const { data: cached } = await admin.from("investor_enrichment").select("investor_id").eq("investor_id", invId).gt("fetched_at", fresh).maybeSingle();
  // Founders of up to 3 relevant portfolio companies with a website.
  const cos = r.portfolio.filter((p) => p.website).sort((a, b) => Number(b.relevant) - Number(a.relevant)).slice(0, 3);
  const { data: cosCached } = cos.length
    ? await admin.from("company_enrichment").select("company_id").in("company_id", cos.map((c) => c.id)).gt("fetched_at", fresh)
    : { data: [] as { company_id: string }[] };
  const have = new Set((cosCached ?? []).map((c: { company_id: string }) => c.company_id));

  // One at a time: parallel page reads + AI calls trip the AI rate limit.
  let failed = 0;
  if (!cached) {
    const x = await peopleFrom(r.website, r.name, "team");
    if (x.ok) await admin.from("investor_enrichment").upsert({ investor_id: invId, people: x.people, sources: x.sources, fetched_at: new Date().toISOString() });
    else failed++;
  }
  for (const c of cos.filter((c) => !have.has(c.id))) {
    const x = await peopleFrom(c.website, c.name, "founders");
    if (x.ok) await admin.from("company_enrichment").upsert({ company_id: c.id, founders: x.people, sources: x.sources, fetched_at: new Date().toISOString() });
    else failed++;
  }
  const [out] = await withEnrichment(admin, [r]);
  return { ...out, enriched: failed === 0, retry: failed > 0 };
}

// ── list / get ─────────────────────────────────────────────────────────────
async function list(admin: SupabaseClient, uid: string) {
  const { data } = await admin.from("investor_agent_runs").select("id, criteria, charged, created_at, results").eq("user_id", uid).order("created_at", { ascending: false }).limit(30);
  return { runs: (data ?? []).map((r: any) => ({ id: r.id, criteria: r.criteria, charged: r.charged, created_at: r.created_at, names: (r.results ?? []).map((x: Result) => x.name) })) };
}

async function getRun(admin: SupabaseClient, uid: string, id: string) {
  const { data: run } = await admin.from("investor_agent_runs").select("id, user_id, criteria, results, charged, created_at").eq("id", id).maybeSingle();
  if (!run || run.user_id !== uid) throw new HttpError(404, "We couldn't find that list.");
  return { id: run.id, criteria: run.criteria, created_at: run.created_at, delivered: run.charged, results: await withEnrichment(admin, run.results as Result[]) };
}
