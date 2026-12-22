// ── market-read: the Market's list and profile reads, on the server ─────────
// Moved from frontend/src/lib/market-intel-cloud.ts (review 2026-12, D1): the
// browser no longer reads the investors / companies / deals tables directly, so a
// free account can't page through all of them. Same answers as before; the Edge
// Function `market-read` limits how many a person may ask for.
// deno-lint-ignore-file no-explicit-any
import { computeRoleSignals, sectorMatches, type SignalDeal } from "./market-signals.ts";

export type Ctx = { url: URL; m: RegExpMatchArray; body?: any };

/** All handlers, bound to a service-role client (`supabase`), the caller's own client
 *  (`userDb`, for RPCs that look at who is asking) and the caller's id. */
export function marketRead(supabase: any, userDb: any, uid: string | null) {
const getSession = async () => ({ data: { session: uid ? { user: { id: uid } } : null } });
// ── Market Intelligence on Lovable Cloud ─────────────────────────────────────
// Route handlers for /market-intel/* and /investors/*, registered in
// cloud-routes.ts. Tables: investors, investor_contacts, companies, deals,
// deal_investors, investor_portfolio, ref_countries; views: investor_activity,
// country_activity, sector_activity; RPC: search_investors.



const fail = (error: { message: string } | null | undefined, status = 500) => {
  if (error) throw { detail: error.message, status_code: status };
};

// ── Countries & regions ──────────────────────────────────────────────────────
const REGION_LABELS: Record<string, string> = {
  AFRICA: "Pan-Africa", EAST_AFRICA: "East Africa", WEST_AFRICA: "West Africa", NORTH_AFRICA: "North Africa",
  SOUTHERN_AFRICA: "Southern Africa", CENTRAL_AFRICA: "Central Africa", GLOBAL: "Global", EMERGING_MARKETS: "Emerging markets",
};

interface CountryRow { iso2: string; name: string; region: string; aliases: string[] }
let countriesPromise: Promise<CountryRow[]> | null = null;

function loadCountries(): Promise<CountryRow[]> {
  if (!countriesPromise) {
    countriesPromise = Promise.resolve(supabase.from("ref_countries").select("iso2, name, region, aliases"))
      .then(({ data, error }) => {
        if (error) throw error;
        return (data ?? []) as CountryRow[];
      })
      .catch((e) => {
        countriesPromise = null; // retry next time
        throw { detail: e?.message || "Could not load countries", status_code: 503 };
      });
  }
  return countriesPromise;
}

async function countryName(code: string | null | undefined): Promise<string> {
  if (!code) return "";
  if (REGION_LABELS[code]) return REGION_LABELS[code];
  const c = (await loadCountries()).find((r) => r.iso2 === code);
  return c?.name ?? code;
}

/** Accepts an ISO2 code, a country name or an alias; returns ISO2 (or null). */
async function toIso2(value: string | null | undefined): Promise<string | null> {
  if (!value) return null;
  const v = value.trim();
  if (REGION_LABELS[v.toUpperCase()]) return v.toUpperCase();
  const rows = await loadCountries();
  const lower = v.toLowerCase();
  const hit = rows.find((r) => r.iso2 === v.toUpperCase() || r.name.toLowerCase() === lower || r.aliases.some((a) => a.toLowerCase() === lower));
  return hit?.iso2 ?? null;
}

function formatUsd(amount: number | null | undefined): string {
  if (!amount) return "Undisclosed";
  if (amount >= 1_000_000_000) return `$${(amount / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}B`;
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (amount >= 1_000) return `$${Math.round(amount / 1_000)}K`;
  return `$${amount}`;
}

// ── Deals ────────────────────────────────────────────────────────────────────
const DEAL_SELECT =
  "id, company_id, round_label, stage, instrument, amount_usd, amount_display, date_announced, date_precision, " +
  "source_url, source_name, corroborating_url, status, " +
  "companies!deals_company_id_fkey!inner(id, slug, name, sectors, countries, hq_country, logo_url), " +
  "deal_investors(role, investors(id, slug, name, investor_type))";

async function mapDeal(d: any) {
  const comp = d.companies || {};
  const countries = await Promise.all((comp.countries?.length ? comp.countries : [comp.hq_country]).filter(Boolean).map(countryName));
  const investors = (d.deal_investors || [])
    .filter((x: any) => x.investors)
    .map((x: any) => ({ id: x.investors.id, slug: x.investors.slug, name: x.investors.name, type: x.investors.investor_type, role: x.role }))
    .sort((a: any, b: any) => (a.role === "lead" ? -1 : 0) - (b.role === "lead" ? -1 : 0));
  return {
    id: d.id,
    company_id: d.company_id,
    company_slug: comp.slug,
    company_name: comp.name || "Startup",
    company_sectors: comp.sectors || [],
    company_countries: countries,
    company_country_codes: comp.countries || [],
    company_logo_url: comp.logo_url || null,
    amount_usd: d.amount_usd != null ? Number(d.amount_usd) : null,
    amount_display: d.amount_display || formatUsd(d.amount_usd),
    stage: d.stage || d.round_label || null,
    round_label: d.round_label,
    instrument: d.instrument || "Undisclosed",
    date_announced: d.date_announced,
    date_precision: d.date_precision,
    investor_names: investors.map((i: any) => i.name),
    investors,
    source_url: d.source_url || undefined,
    source_name: d.source_name || undefined,
    source_count: 1 + (d.corroborating_url ? 1 : 0),
    submission_status: d.status,
  };
}

async function marketIntelDeals({ url }: Ctx) {
  const page = Math.max(1, Number(url.searchParams.get("page") || 1));
  const pageSize = Math.min(50, Math.max(1, Number(url.searchParams.get("page_size") || 25)));
  const offset = (page - 1) * pageSize;
  const sector = url.searchParams.get("sector");
  const country = await toIso2(url.searchParams.get("country"));
  const stage = url.searchParams.get("stage");

  let q = supabase.from("deals").select(DEAL_SELECT, { count: "exact" }).eq("status", "published")
    .order("date_announced", { ascending: false, nullsFirst: false });
  if (sector) q = q.contains("companies.sectors", [sector]);
  if (country) q = q.contains("companies.countries", [country]);
  if (stage) q = q.ilike("stage", `%${stage}%`);
  const { data, count, error } = await q.range(offset, offset + pageSize - 1);
  fail(error);
  const items = await Promise.all((data ?? []).map(mapDeal));
  return { items, total: count ?? items.length, page, page_size: pageSize };
}

/** All published deals (paged under the 1,000-row API cap). */
async function allPublishedDeals(select = "id, company_id, stage, instrument, amount_usd, date_announced, companies!deals_company_id_fkey!inner(sectors, countries, hq_country)") {
  const out: any[] = [];
  for (let from = 0; from < 20_000; from += 1000) {
    const { data, error } = await supabase.from("deals").select(select).eq("status", "published").range(from, from + 999);
    fail(error);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

// ── Companies ────────────────────────────────────────────────────────────────
async function companyAggregates(companyIds: string[]) {
  const agg = new Map<string, { total: number; latest: string | null; latestDate: string | null; rounds: number }>();
  if (!companyIds.length) return agg;
  const { data, error } = await supabase.from("deals").select("company_id, amount_usd, stage, date_announced")
    .eq("status", "published").in("company_id", companyIds);
  fail(error);
  for (const d of data ?? []) {
    const a = agg.get(d.company_id) ?? { total: 0, latest: null, latestDate: null, rounds: 0 };
    a.total += Number(d.amount_usd) || 0;
    a.rounds += 1;
    if (d.date_announced && (!a.latestDate || d.date_announced > a.latestDate)) {
      a.latestDate = d.date_announced;
      a.latest = d.stage;
    }
    agg.set(d.company_id, a);
  }
  return agg;
}

async function mapCompany(c: any, agg?: { total: number; latest: string | null }) {
  const codes: string[] = c.countries?.length ? c.countries : c.hq_country ? [c.hq_country] : [];
  return {
    id: c.id,
    slug: c.slug,
    name: c.name,
    description: c.description || "",
    website: c.website || "",
    sectors: c.sectors || [],
    operating_countries: await Promise.all(codes.map(countryName)),
    business_model: null,
    latest_stage: agg?.latest ?? null,
    total_funding_usd: agg?.total ?? 0,
    status: "active",
    overlap_pct: 0,
  };
}

async function marketIntelCompanies({ url }: Ctx) {
  const page = Math.max(1, Number(url.searchParams.get("page") || 1));
  const pageSize = Math.min(50, Math.max(1, Number(url.searchParams.get("page_size") || 25)));
  const offset = (page - 1) * pageSize;
  const search = url.searchParams.get("q");
  const sector = url.searchParams.get("sector");
  const country = await toIso2(url.searchParams.get("country"));

  let q = supabase.from("companies").select("*", { count: "exact" }).order("name", { ascending: true });
  if (search) q = q.ilike("name", `%${search}%`);
  if (sector) q = q.contains("sectors", [sector]);
  if (country) q = q.contains("countries", [country]);
  const { data, count, error } = await q.range(offset, offset + pageSize - 1);
  fail(error);
  const rows = data ?? [];
  const agg = await companyAggregates(rows.map((c: any) => c.id));
  const items = await Promise.all(rows.map((c: any) => mapCompany(c, agg.get(c.id))));
  return { items, total: count ?? items.length, page, page_size: pageSize };
}

/** "Raising like you" (Funding page + Investor Match teaser): companies in the
 * founder's sector and country (or ?sector=&country=), most recent round first,
 * with who backed that round. Sector matching is loose ("Climate & energy" ~
 * "Climate & Energy"). If the exact slice is empty, the country is dropped. */
async function marketIntelRaisingLikeYou({ url }: Ctx) {
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit") || 20)));
  const offset = Math.max(0, Number(url.searchParams.get("offset") || 0));
  let sector = url.searchParams.get("sector");
  let countryRaw = url.searchParams.get("country");
  let fromProfile = false;
  if (!sector && !countryRaw) {
    const { data: { session } } = await getSession();
    if (session) {
      const { data: p } = await supabase.from("profiles").select("sector, country").eq("id", session.user.id).maybeSingle();
      let prof: { sector?: string | null; country?: string | null } = p ?? {};
      if (!prof.sector || !prof.country) {
        const { data: fp } = await supabase.from("founder_profiles").select("sector, country").eq("user_id", session.user.id).maybeSingle();
        prof = { sector: prof.sector || fp?.sector, country: prof.country || fp?.country };
      }
      sector = prof.sector || null;
      countryRaw = prof.country || null;
      fromProfile = !!(sector || countryRaw);
    }
  }
  const country = await toIso2(countryRaw);

  const rows = await allPublishedDeals(
    "company_id, stage, amount_usd, date_announced, companies!deals_company_id_fkey!inner(id, slug, name, description, website, sectors, countries, hq_country), " +
    "deal_investors(role, investors(id, slug, name))",
  );
  const inSector = (d: any) => !sector || (d.companies?.sectors || []).some((s: string) => sectorMatches(s, sector));
  const inCountry = (d: any) => !country || (d.companies?.countries || []).includes(country) || d.companies?.hq_country === country;
  let picked = rows.filter((d: any) => inSector(d) && inCountry(d));
  let widened = false;
  if (!picked.length && country) { picked = rows.filter(inSector); widened = true; }

  const byCompany = new Map<string, any>();
  for (const d of picked) {
    const c = byCompany.get(d.company_id) ?? { company: d.companies, deals: [] as any[] };
    c.deals.push(d);
    byCompany.set(d.company_id, c);
  }
  const all = [...byCompany.values()].map(({ company, deals }) => {
    deals.sort((a: any, b: any) => String(b.date_announced || "").localeCompare(String(a.date_announced || "")));
    const latest = deals[0];
    const backers = (latest.deal_investors || []).filter((x: any) => x.investors)
      .sort((a: any, b: any) => (a.role === "lead" ? -1 : 0) - (b.role === "lead" ? -1 : 0))
      .map((x: any) => ({ id: x.investors.id, slug: x.investors.slug, name: x.investors.name }));
    return {
      company, backers,
      rounds: deals.length,
      total_raised_usd: deals.reduce((a: number, d: any) => a + (Number(d.amount_usd) || 0), 0),
      latest_round: { stage: latest.stage, amount_usd: latest.amount_usd != null ? Number(latest.amount_usd) : null, date: latest.date_announced },
    };
  }).sort((a, b) => String(b.latest_round.date || "").localeCompare(String(a.latest_round.date || "")));

  const items = await Promise.all(all.slice(offset, offset + limit).map(async (r) => {
    const codes: string[] = r.company.countries?.length ? r.company.countries : r.company.hq_country ? [r.company.hq_country] : [];
    return {
      id: r.company.id, slug: r.company.slug, name: r.company.name, description: r.company.description || "",
      website: r.company.website || "", sectors: r.company.sectors || [],
      countries: await Promise.all(codes.map(countryName)),
      rounds: r.rounds, total_raised_usd: r.total_raised_usd, latest_round: r.latest_round, backers: r.backers,
    };
  }));
  return {
    items, total: all.length,
    scope: { sector: sector || null, country: country ? await countryName(country) : null, from_profile: fromProfile, widened },
  };
}

async function marketIntelCompanyById({ m }: Ctx) {
  const key = decodeURIComponent(m[1]);
  const isUuid = /^[0-9a-f-]{36}$/i.test(key);
  const { data: company, error } = await supabase.from("companies").select("*").eq(isUuid ? "id" : "slug", key).maybeSingle();
  fail(error);
  if (!company) throw { detail: "Company not found", status_code: 404 };
  const { data: dealRows, error: dErr } = await supabase.from("deals").select(DEAL_SELECT).eq("company_id", company.id)
    .eq("status", "published").order("date_announced", { ascending: false, nullsFirst: false });
  fail(dErr);
  const deals = await Promise.all((dealRows ?? []).map(mapDeal));
  const agg = await companyAggregates([company.id]);
  const investors = Array.from(new Set(deals.flatMap((d) => d.investor_names)));
  const amounts = deals.map((d) => d.amount_usd || 0);
  return {
    company: await mapCompany(company, agg.get(company.id)),
    deals,
    investors,
    funding_summary: {
      rounds: deals.length,
      total_raised_usd: amounts.reduce((a, b) => a + b, 0),
      largest_round_usd: amounts.length ? Math.max(...amounts) : 0,
    },
  };
}

// ── Insights, signals, map ───────────────────────────────────────────────────
function bump<T extends Record<string, any>>(map: Map<string, T>, key: string, make: () => T, amount: number) {
  const row = map.get(key) ?? make();
  (row as any).count += 1;
  (row as any).amount_usd += amount;
  map.set(key, row);
}

async function marketIntelInsights({ url }: Ctx) {
  const countryFilter = await toIso2(url.searchParams.get("country"));
  const sectorFilter = url.searchParams.get("sector");
  const all = await allPublishedDeals();

  const allCountries = new Set<string>();
  const allSectors = new Set<string>();
  for (const d of all) {
    (d.companies?.countries || []).forEach((c: string) => allCountries.add(c));
    (d.companies?.sectors || []).forEach((s: string) => allSectors.add(s));
  }
  const deals = all.filter((d) =>
    (!countryFilter || (d.companies?.countries || []).includes(countryFilter) || d.companies?.hq_country === countryFilter) &&
    (!sectorFilter || (d.companies?.sectors || []).includes(sectorFilter)));

  const byInstrument = new Map<string, any>();
  const byStage = new Map<string, any>();
  const byGeo = new Map<string, any>();
  const bySector = new Map<string, any>();
  const velocity = new Map<string, any>();
  const since = new Date();
  since.setMonth(since.getMonth() - 11, 1);
  const sinceKey = since.toISOString().slice(0, 7);
  let total = 0;
  for (const d of deals) {
    const amt = Number(d.amount_usd) || 0;
    total += amt;
    bump(byInstrument, d.instrument || "Undisclosed", () => ({ instrument: d.instrument || "Undisclosed", count: 0, amount_usd: 0 }), amt);
    bump(byStage, d.stage || "Undisclosed", () => ({ stage: d.stage || "Undisclosed", count: 0, amount_usd: 0 }), amt);
    for (const c of d.companies?.countries?.length ? d.companies.countries : [d.companies?.hq_country].filter(Boolean)) {
      bump(byGeo, c, () => ({ country: c, code: c, count: 0, amount_usd: 0 }), amt);
    }
    for (const s of d.companies?.sectors || []) bump(bySector, s, () => ({ sector: s, count: 0, amount_usd: 0 }), amt);
    const month = d.date_announced ? String(d.date_announced).slice(0, 7) : null;
    if (month && month >= sinceKey) bump(velocity, month, () => ({ month, count: 0, amount_usd: 0 }), amt);
  }
  const sortDesc = (rows: any[]) => rows.sort((a, b) => b.count - a.count || b.amount_usd - a.amount_usd);
  const geo = await Promise.all(sortDesc([...byGeo.values()]).map(async (r) => ({ ...r, country: await countryName(r.code) })));

  const { data: topInv } = await supabase.rpc("search_investors", {
    p_country: countryFilter, p_sector: sectorFilter, p_active_only: false, p_include_us: false, p_limit: 10,
  });
  const countryNames = (await Promise.all([...allCountries].map(countryName))).sort();
  const sectors = [...allSectors].sort();
  const sortedAmounts = deals.map((d) => Number(d.amount_usd) || 0).filter(Boolean).sort((a, b) => a - b);
  const { count: companyCount } = await supabase.from("companies").select("id", { count: "exact", head: true });

  return {
    total_deals: deals.length,
    total_amount_usd: total,
    total_companies: companyCount ?? 0,
    median_deal_usd: sortedAmounts.length ? sortedAmounts[Math.floor(sortedAmounts.length / 2)] : 0,
    average_deal_size: sortedAmounts.length ? Math.round(sortedAmounts.reduce((a, b) => a + b, 0) / sortedAmounts.length) : 0,
    by_instrument: sortDesc([...byInstrument.values()]),
    by_stage: sortDesc([...byStage.values()]),
    by_geography: geo,
    by_business_model: [],
    by_sector: sortDesc([...bySector.values()]),
    top_investors: ((topInv ?? []) as any[]).filter((i) => i.deals_total > 0)
      .map((i) => ({ name: i.name, slug: i.slug, deal_count: Number(i.deals_total), deals_12m: Number(i.deals_12m) })),
    velocity: [...velocity.values()].sort((a, b) => a.month.localeCompare(b.month)),
    top_sectors: sortDesc([...bySector.values()]).slice(0, 5).map((r) => r.sector),
    top_geographies: geo.slice(0, 5).map((r) => r.country),
    available_countries: countryNames,
    available_sectors: sectors,
    available_wedge_sectors: sectors,
  };
}

async function marketIntelMarketSignals() {
  const deals = await allPublishedDeals("company_id, amount_usd, date_announced, companies!deals_company_id_fkey!inner(sectors)");
  const since = new Date();
  since.setMonth(since.getMonth() - 23, 1);
  const sinceKey = since.toISOString().slice(0, 7);
  const matrix = new Map<string, { sector: string; month: string; count: number; amount_usd: number }>();
  const sectorCounts = new Map<string, number>();
  for (const d of deals) {
    if (!d.date_announced) continue;
    const month = String(d.date_announced).slice(0, 7);
    if (month < sinceKey) continue;
    const sector = d.companies?.sectors?.[0] || "Other";
    const key = `${sector}::${month}`;
    const row = matrix.get(key) ?? { sector, month, count: 0, amount_usd: 0 };
    row.count += 1;
    row.amount_usd += Number(d.amount_usd) || 0;
    matrix.set(key, row);
    sectorCounts.set(sector, (sectorCounts.get(sector) || 0) + 1);
  }
  const sectors = [...sectorCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([s]) => s);
  return { sectors, matrix: [...matrix.values()].filter((m) => sectors.includes(m.sector)), months_back: 24 };
}

/** Market Signals by role (founder / advisor / investor): lib/market-signals.ts does
 * the counting. ?sector=&country= override the signed-in founder's own profile. */
async function marketIntelRoleSignals({ url }: Ctx) {
  const rows = await allPublishedDeals(
    "company_id, stage, instrument, amount_usd, date_announced, companies!deals_company_id_fkey!inner(sectors, countries, hq_country), " +
    "deal_investors(investors(id, slug, name))",
  );
  const deals: SignalDeal[] = rows.map((d: any) => ({
    company_id: d.company_id,
    stage: d.stage,
    instrument: d.instrument,
    amount_usd: d.amount_usd != null ? Number(d.amount_usd) : null,
    date_announced: d.date_announced,
    sectors: d.companies?.sectors || [],
    countries: d.companies?.countries?.length ? d.companies.countries : [d.companies?.hq_country].filter(Boolean),
    investors: (d.deal_investors || []).map((x: any) => x.investors).filter(Boolean),
  }));

  // The founder's own sector/country/stage, unless the page asked for another slice.
  let profile: { sector?: string | null; country?: string | null; stage?: string | null } = {};
  const { data: { session } } = await getSession();
  if (session) {
    const { data: p } = await supabase.from("profiles").select("sector, country, stage").eq("id", session.user.id).maybeSingle();
    profile = p ?? {};
    if (!profile.sector || !profile.country) {
      const { data: fp } = await supabase.from("founder_profiles").select("sector, country, stage").eq("user_id", session.user.id).maybeSingle();
      profile = { sector: profile.sector || fp?.sector, country: profile.country || fp?.country, stage: profile.stage || fp?.stage };
    }
  }
  const sector = url.searchParams.get("sector") ?? profile.sector ?? null;
  const country = await toIso2(url.searchParams.get("country") ?? profile.country ?? null);
  const signals = computeRoleSignals(deals, { sector, country, stage: profile.stage ?? null });

  // Country codes → names for display.
  const named = async <T extends { name: string }>(xs: T[]) => Promise.all(xs.map(async (x) => ({ ...x, name: await countryName(x.name) })));
  signals.advisor.quiet_countries = await named(signals.advisor.quiet_countries);
  const scopeCountryName = signals.scope.country ? await countryName(signals.scope.country) : null;

  // VenturePrep founders who opted in to being counted (aggregate only, no names).
  let ready_founders: { sector: string; stage: string; founders: number }[] | null = null;
  if (session) {
    const { data, error } = await userDb.rpc("investor_ready_founders");
    ready_founders = error ? [] : ((data ?? []) as any[]).map((r) => ({ sector: r.sector, stage: r.stage, founders: Number(r.founders) }));
  }

  return { ...signals, scope: { ...signals.scope, country_name: scopeCountryName }, investor: { ...signals.investor, ready_founders } };
}

/** Per-country deal activity for the Africa map. */
async function marketIntelMap() {
  const { data, error } = await supabase.from("country_activity").select("*");
  fail(error);
  const rows = await Promise.all((data ?? []).map(async (r: any) => ({
    iso2: r.iso2,
    name: await countryName(r.iso2),
    deals_total: Number(r.deals_total),
    deals_12m: Number(r.deals_12m),
    volume_usd: Number(r.volume_usd),
    volume_12m_usd: Number(r.volume_12m_usd),
    companies: Number(r.companies),
  })));
  return { countries: rows };
}

// ── Investor directory & profiles ────────────────────────────────────────────
const INVESTOR_TYPE_GROUPS: Record<string, string[]> = {
  vc: ["vc", "cvc", "venture_debt"],
  angels: ["angel", "angel_network"],
  accelerators: ["accelerator"],
  dfi: ["dfi", "impact_fund", "foundation"],
  lenders: ["bank", "loan_fund", "credit_union", "cdfi"],
  government: ["government", "sovereign_fund"],
  pe: ["pe", "family_office"],
};

async function investorDirectory({ url }: Ctx) {
  const page = Math.max(1, Number(url.searchParams.get("page") || 1));
  const pageSize = Math.min(60, Math.max(1, Number(url.searchParams.get("page_size") || 24)));
  const group = url.searchParams.get("type");
  const country = url.searchParams.get("country");
  const { data, error } = await supabase.rpc("search_investors", {
    p_q: url.searchParams.get("q") || null,
    p_types: group && INVESTOR_TYPE_GROUPS[group] ? INVESTOR_TYPE_GROUPS[group] : null,
    p_country: country ? await toIso2(country) : null,
    p_sector: url.searchParams.get("sector") || null,
    p_active_only: url.searchParams.get("active") === "12m",
    p_include_us: url.searchParams.get("include_us") !== "false",
    p_min_ticket: url.searchParams.get("min_ticket") ? Number(url.searchParams.get("min_ticket")) : null,
    p_sort: url.searchParams.get("sort") === "name" ? "name" : "activity",
    p_limit: pageSize,
    p_offset: (page - 1) * pageSize,
  });
  fail(error);
  const rows = (data ?? []) as any[];
  const items = await Promise.all(rows.map(async (r) => ({
    ...r,
    deals_total: Number(r.deals_total),
    deals_12m: Number(r.deals_12m),
    leads_12m: Number(r.leads_12m),
    portfolio_count: Number(r.portfolio_count),
    hq_country_name: await countryName(r.hq_country),
    focus_labels: await Promise.all((r.countries_focus || []).slice(0, 6).map(countryName)),
  })));
  return { items, total: rows[0] ? Number(rows[0].total_count) : 0, page, page_size: pageSize };
}

async function investorProfile({ m }: Ctx) {
  const key = decodeURIComponent(m[1]);
  const isUuid = /^[0-9a-f-]{36}$/i.test(key);
  const { data: inv, error } = await supabase.from("investors").select("*").eq(isUuid ? "id" : "slug", key).maybeSingle();
  fail(error);
  if (!inv) throw { detail: "Investor not found", status_code: 404 };

  const { data: { session } } = await getSession();
  const [{ data: activity }, { data: links, error: lErr }, { data: portfolio }, contactsRes] = await Promise.all([
    supabase.from("investor_activity").select("*").eq("investor_id", inv.id).maybeSingle(),
    supabase.from("deal_investors").select(`role, deals!inner(${DEAL_SELECT})`).eq("investor_id", inv.id),
    supabase.from("investor_portfolio").select("status, source_url, companies(id, slug, name, sectors, countries, hq_country)").eq("investor_id", inv.id),
    session
      ? supabase.from("investor_contacts").select("contact_name, title, email, phone, address").eq("investor_id", inv.id)
      : Promise.resolve({ data: null, error: null }),
  ]);
  fail(lErr);

  const dealRows = (links ?? []).map((l: any) => ({ ...l.deals, my_role: l.role })).filter((d: any) => d.status === "published");
  const deals = (await Promise.all(dealRows.map(async (d: any) => ({ ...(await mapDeal(d)), role: d.my_role }))))
    .sort((a, b) => String(b.date_announced ?? "").localeCompare(String(a.date_announced ?? "")));

  const cutoff = new Date();
  cutoff.setFullYear(cutoff.getFullYear() - 1);
  const cutoffKey = cutoff.toISOString().slice(0, 10);
  const tally = (list: typeof deals, pick: (d: (typeof deals)[number]) => string[]) => {
    const map = new Map<string, number>();
    list.forEach((d) => pick(d).forEach((k) => map.set(k, (map.get(k) || 0) + 1)));
    return [...map.entries()].sort((a, b) => b[1] - a[1]).map(([label, count]) => ({ label, count }));
  };
  const recent = deals.filter((d) => d.date_announced && d.date_announced >= cutoffKey);
  const coInvestors = tally(deals, (d) => d.investors.filter((i: any) => i.id !== inv.id).map((i: any) => i.name)).slice(0, 10);

  const countryCounts = new Map<string, number>();
  deals.forEach((d) => (d.company_country_codes.length ? d.company_country_codes : []).forEach((c: string) => countryCounts.set(c, (countryCounts.get(c) || 0) + 1)));
  (portfolio ?? []).forEach((p: any) => {
    const codes: string[] = p.companies?.countries?.length ? p.companies.countries : p.companies?.hq_country ? [p.companies.hq_country] : [];
    codes.forEach((c) => { if (!countryCounts.has(c)) countryCounts.set(c, 0); });
  });

  return {
    investor: {
      ...inv,
      hq_country_name: await countryName(inv.hq_country),
      focus_labels: await Promise.all((inv.countries_focus || []).map(countryName)),
    },
    activity: activity ? {
      deals_total: Number(activity.deals_total), deals_12m: Number(activity.deals_12m), leads_total: Number(activity.leads_total),
      leads_12m: Number(activity.leads_12m), portfolio_count: Number(activity.portfolio_count),
      round_volume_12m_usd: Number(activity.round_volume_12m_usd), last_deal_date: activity.last_deal_date,
    } : null,
    deals,
    sectors_all: tally(deals, (d) => d.company_sectors),
    sectors_12m: tally(recent, (d) => d.company_sectors),
    stages_all: tally(deals, (d) => [d.stage || "Undisclosed"]),
    countries: Object.fromEntries(countryCounts),
    co_investors: coInvestors,
    portfolio: (portfolio ?? []).filter((p: any) => p.companies).map((p: any) => ({
      id: p.companies.id, slug: p.companies.slug, name: p.companies.name, sectors: p.companies.sectors || [],
      status: p.status, source_url: p.source_url,
    })),
    contacts: session ? (contactsRes.data ?? []) : null,
  };
}

// ── /investors/all (legacy shape used by the CRM / prefetch) ─────────────────
const TYPE_TO_CATEGORY: Record<string, string> = {
  vc: "vcs", cvc: "vcs", venture_debt: "vcs", angel: "angels", angel_network: "angels", accelerator: "accelerators",
  dfi: "grants", impact_fund: "grants", foundation: "grants", government: "grants",
};

async function allInvestorsLegacy({ url }: Ctx) {
  const q = url.searchParams.get("q");
  const { data, error } = await supabase.rpc("search_investors", {
    p_q: q || null, p_include_us: url.searchParams.get("include_us") === "true", p_limit: 100, p_offset: 0,
  });
  fail(error);
  const items = await Promise.all(((data ?? []) as any[]).map(async (r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    organization: r.name,
    category: TYPE_TO_CATEGORY[r.investor_type] || "vcs",
    description: r.description || "",
    amount_display: r.ticket_display || (r.ticket_min_usd || r.ticket_max_usd
      ? `${formatUsd(r.ticket_min_usd)} – ${formatUsd(r.ticket_max_usd)}` : "Undisclosed"),
    stage_focus: r.stages_focus || [],
    sector_focus_json: r.sectors_focus || [],
    geography_focus: await Promise.all((r.countries_focus || []).map(countryName)),
    founder_type_focus: [],
    website: r.website || "",
    contact_name: "", contact_title: "", contact_email: "", linkedin_url: "",
    portfolio_companies: [],
    hidden_gem: false,
    ai_verified: r.verification_status !== "unverified",
    application_url: r.application_url || undefined,
    is_impact: r.is_impact,
    deals_12m: Number(r.deals_12m),
    deals_total: Number(r.deals_total),
    overlap_pct: 0,
  })));
  return { items, source: "db", total: data?.[0] ? Number((data[0] as any).total_count) : 0, page: 1 };
}

return {
  marketIntelDeals, marketIntelCompanies, marketIntelCompanyById, marketIntelInsights, marketIntelMarketSignals,
  marketIntelRoleSignals, marketIntelRaisingLikeYou, marketIntelMap, investorDirectory, investorProfile, allInvestorsLegacy,
};
}
