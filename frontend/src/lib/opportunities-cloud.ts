// ── Opportunities on Lovable Cloud ───────────────────────────────────────────
// Reads the `opportunities_live` view, which already applies the feed rules
// (official source, application path, deadline in the future or rolling
// re-confirmed within 180 days, link check passing). Nothing is hard-coded here.
import { supabase } from "@/lib/supabase";
import { countryName, loadCountries, toIso2, REGION_LABELS } from "@/lib/market-intel-cloud";

type Ctx = { url: URL; m: RegExpMatchArray; body: any };

export interface Opportunity {
  id: string;
  slug: string;
  title: string;
  organization: string;
  investor_id: string | null;
  type: "grant" | "accelerator" | "investor_call" | "competition" | "fellowship" | "debt_facility" | "other";
  description: string | null;
  amount_display: string | null;
  is_equity_free: boolean;
  is_impact: boolean;
  countries: string[];
  country_labels: string[];
  sectors: string[];
  stages: string[];
  eligibility: string | null;
  source_url: string;
  application_url: string | null;
  apply_via: "url" | "email";
  apply_email: string | null;
  opens_at: string | null;
  deadline: string | null;
  deadline_note: string | null;
  is_rolling: boolean;
  last_verified_at: string | null;
  last_link_check_at: string | null;
  feed_group: "deadline" | "rolling" | "upcoming";
  days_left: number | null;
  matches_profile?: boolean;
}

// Tabs on the Opportunities page → opportunity types.
export const OPPORTUNITY_VIEWS: Record<string, Opportunity["type"][] | "impact"> = {
  grants: ["grant", "fellowship", "debt_facility"],
  accelerators: ["accelerator"],
  "investor-calls": ["investor_call", "competition"],
  impact: "impact",
};

const AFRICAN_REGIONS = new Set(["AFRICA", "EAST_AFRICA", "WEST_AFRICA", "NORTH_AFRICA", "SOUTHERN_AFRICA", "CENTRAL_AFRICA"]);

/** Region choices on the filter, with the label people see. */
export const REGION_FILTERS: Array<{ value: string; label: string }> = [
  { value: "EAST_AFRICA", label: "East Africa (all countries)" },
  { value: "AFRICA", label: "Anywhere in Africa" },
];

/** An opportunity is open to a region if it is global or pan-African, names the region,
 *  or names a country in it (for AFRICA: any African country or region). */
export function coversRegion(o: { countries: string[] }, region: string, regionOf: (iso: string) => string | null) {
  if (!o.countries?.length) return true;
  return o.countries.some((c) => {
    if (c === "GLOBAL" || c === "AFRICA" || c === region) return true;
    if (region === "AFRICA") return AFRICAN_REGIONS.has(c) || AFRICAN_REGIONS.has(regionOf(c) ?? "");
    return regionOf(c) === region;
  });
}

/** An opportunity covers a country if it lists it, its region, pan-Africa, or global. */
export function coversCountry(o: { countries: string[] }, iso: string, region: string | null) {
  if (!o.countries?.length) return true;
  return o.countries.includes(iso) || o.countries.includes("GLOBAL") ||
    (region !== null && o.countries.includes(region)) ||
    (region !== null && AFRICAN_REGIONS.has(region) && o.countries.includes("AFRICA"));
}

export async function listOpportunities({ url }: Ctx) {
  const view = url.searchParams.get("category") || "all";
  const country = url.searchParams.get("country");
  const sector = url.searchParams.get("sector");
  const rolling = url.searchParams.get("rolling");

  let q = supabase.from("opportunities_live").select("*")
    .order("deadline", { ascending: true, nullsFirst: false }).order("title", { ascending: true });
  const types = OPPORTUNITY_VIEWS[view];
  if (types === "impact") q = q.eq("is_impact", true);
  else if (Array.isArray(types)) q = q.in("type", types);
  if (rolling === "true") q = q.eq("is_rolling", true);
  if (rolling === "false") q = q.eq("is_rolling", false);
  const { data, error } = await q;
  if (error) throw { detail: error.message, status_code: 500 };

  let items = (data ?? []) as any[];
  if (country && AFRICAN_REGIONS.has(country)) {
    const regions = new Map((await loadCountries()).map((c) => [c.iso2, c.region]));
    items = items.filter((o) => coversRegion(o, country, (iso) => regions.get(iso) ?? null));
  } else if (country) {
    const iso = await toIso2(country);
    if (iso) {
      const { data: c } = await supabase.from("ref_countries").select("region").eq("iso2", iso).maybeSingle();
      items = items.filter((o) => coversCountry(o, iso, c?.region ?? null));
    }
  }
  if (sector) items = items.filter((o) => !o.sectors?.length || o.sectors.includes(sector));

  // Founder's own profile → "matches you" flag.
  const { data: { session } } = await supabase.auth.getSession();
  let profile: { country?: string | null; sector?: string | null } | null = null;
  if (session) {
    const { data: p } = await supabase.from("profiles").select("country, sector").eq("id", session.user.id).maybeSingle();
    profile = p;
  }
  const profileIso = await toIso2(profile?.country ?? null);
  let profileRegion: string | null = null;
  if (profileIso) {
    const { data: c } = await supabase.from("ref_countries").select("region").eq("iso2", profileIso).maybeSingle();
    profileRegion = c?.region ?? null;
  }
  const profileSector = (profile?.sector || "").toLowerCase();

  const out: Opportunity[] = await Promise.all(items.map(async (o) => ({
    ...o,
    country_labels: await Promise.all((o.countries || []).map((c: string) => REGION_LABELS[c] ?? countryName(c))),
    matches_profile: !!profileIso && coversCountry(o, profileIso, profileRegion) &&
      (!o.sectors?.length || !profileSector || o.sectors.some((s: string) => s.toLowerCase().includes(profileSector) || profileSector.includes(s.toLowerCase()))),
  })));

  const facetCountries = new Set<string>();
  const facetSectors = new Set<string>();
  (data ?? []).forEach((o: any) => {
    (o.countries || []).forEach((c: string) => facetCountries.add(c));
    (o.sectors || []).forEach((s: string) => facetSectors.add(s));
  });

  return {
    items: out,
    total: out.length,
    facets: {
      countries: await Promise.all([...facetCountries].map(async (c) => ({ value: c, label: await countryName(c) }))),
      sectors: [...facetSectors].sort(),
    },
  };
}

const REPORT_REASONS = new Set(["broken_link", "closed", "wrong_info", "not_eligible", "other"]);

export async function reportOpportunity({ m, body }: Ctx) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw { detail: "Please sign in to report a listing", status_code: 401 };
  const reason = REPORT_REASONS.has(body?.reason) ? body.reason : "other";
  const note = typeof body?.note === "string" ? body.note.slice(0, 1000) : null;
  const { error } = await supabase.from("opportunity_reports").insert({ opportunity_id: m[1], user_id: session.user.id, reason, note });
  if (error && error.code !== "23505") throw { detail: error.message, status_code: 500 }; // 23505 = already reported by you
  return { ok: true, message: "Thanks — we'll re-check this listing. Three reports hide it automatically until it's verified." };
}
