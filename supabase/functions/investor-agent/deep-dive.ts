// ── investor-agent: deep dive (enrichment from the investor's own site) ──
import { type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { investorSite, peopleFrom } from "../_shared/site-people.ts";
import { logError } from "../_shared/error-log.ts";
import { type Criteria, type Person, sectorTerms } from "../_shared/investor-match.ts";
import { type TeamPerson, whoToEmail } from "../_shared/investor-edge.ts";
import { HttpError, UUID, usd } from "../_shared/investor-search.ts";
import { type Any, CACHE_DAYS, CHAIN, type Result } from "./common.ts";

// ── Enrichment: one read of their site (cached) + portfolio founders ──────
export async function withEnrichment(admin: SupabaseClient, results: Result[], cr: Criteria | null): Promise<Result[]> {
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

export async function ownRun(admin: SupabaseClient, uid: string, runId: string) {
  if (!UUID.test(runId)) throw new HttpError(404, "We couldn't find that list.");
  const { data: run } = await admin.from("investor_agent_runs").select("id, user_id, investor_ids, results, criteria").eq("id", runId).maybeSingle();
  if (!run || run.user_id !== uid) throw new HttpError(404, "We couldn't find that list.");
  return run as { id: string; user_id: string; investor_ids: string[]; results: Result[]; criteria: Criteria };
}
export function resultIn(run: { investor_ids: string[]; results: Result[] }, invId: string): Result {
  const r = run.investor_ids.includes(invId) ? run.results.find((x) => x.id === invId) : null;
  if (!r) throw new HttpError(404, "We couldn't find that investor in your list.");
  return r;
}

/** Read an investor's site once (people + facts) and cache it. */
export async function readInvestorSite(admin: SupabaseClient, id: string, name: string, website: string | null) {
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
export async function enrich(admin: SupabaseClient, uid: string, b: any) {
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
