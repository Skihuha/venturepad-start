// ── investor-agent: the sector map, the chatbot check, preview and find ──
import { type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { aiChain } from "../_shared/ai.ts";
import { parseJson } from "../_shared/deal-core.ts";
import { allow } from "../_shared/rate-limit.ts";
import { AFRICA, type Candidate, COUNTRY_LABEL, type Criteria, dedupeByName, fitWarnings, isPaid, rank, type Scored, sectorTerms } from "../_shared/investor-match.ts";
import { applyChatbot, baselineKey, baselinePrompt, isJunkInvestor, parseNames } from "../_shared/investor-edge.ts";
import { topCoinvestors } from "../_shared/agent-core.ts";
import { HttpError, candidates, delivered, num, placeArgs, readCriteria, usd } from "../_shared/investor-search.ts";
import { type Any, CHAIN, CREDITS_EACH, FREE_EXTRAS, type Result } from "./common.ts";
import { founderOf } from "./founder.ts";
import { withEnrichment } from "./deep-dive.ts";

// ── The founder's sector: who raised lately, and who backed them ──────────
export interface MapRow {
  company: string; country: string | null; near: boolean; local: boolean; date: string | null; round: string | null;
  amount: string | null; source: string | null;
  /** Every investor in those rounds; in_list = in this founder's results. Empty in the free preview. */
  investors: { id: string; name: string; lead: boolean; in_list?: boolean }[];
  investor_count: number;
}
export async function sectorMap(admin: SupabaseClient, cr: Criteria, listed: Set<string> | null): Promise<MapRow[]> {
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

// ── The chatbot check ──────────────────────────────────────────────────────
// The founder's question, asked of a plain chatbot (no data of ours), cached 7 days per
// question. null = couldn't check this time (the list is still given, just not marked).
export async function chatbotNames(admin: SupabaseClient, uid: string, cr: Criteria): Promise<string[] | null> {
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
export async function preview(admin: SupabaseClient, uid: string, b: any) {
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
export async function find(admin: SupabaseClient, uid: string, b: any) {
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

export async function buildResults(admin: SupabaseClient, scored: Scored[], cr: Criteria, cands: Candidate[], free: Set<string>): Promise<Result[]> {
  const ids = scored.map((s) => s.id);
  const terms = sectorTerms(cr.sector);
  const [inv, port, deals, contacts] = await Promise.all([
    admin.from("investors").select("id, slug, name, investor_type, website, application_url, hq_country, countries_focus, sectors_focus, stages_focus, ticket_min_usd, ticket_max_usd, ticket_display").in("id", ids),
    admin.from("investor_portfolio").select("investor_id, companies(id, name, website, hq_country, sectors)").in("investor_id", ids),
    admin.from("deal_investors").select("investor_id, deal_id, deals!inner(stage, round_label, amount_usd, date_announced, source_url, status, companies!deals_company_id_fkey(name))").in("investor_id", ids).eq("deals.status", "published"),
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
