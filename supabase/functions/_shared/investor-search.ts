// ── Investor Match search: criteria, candidates, what a founder was already given ──
// Shared by investor-agent (the founder's searches) and gee-checks (the weekly
// background check for new strong fits). Pure database reads; no AI, no charging.
import { type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { AFRICA, AGNOSTIC, type AgentStage, type Candidate, type Criteria, type InvestorKind, regionOf, sectorTerms, stageTerms, typesFor, AFRICA_RE, countryRe, type Peer, peerTerms, pgRe } from "./investor-match.ts";
import { isJunkInvestor } from "./investor-edge.ts";

export class HttpError extends Error { constructor(public status: number, message: string, public code?: string) { super(message); } }

export const usd = (n: number | null) => n == null ? null : n >= 1e6 ? `US$${+(n / 1e6).toFixed(1)}M` : `US$${Math.round(n / 1e3)}k`;

// ── Criteria ───────────────────────────────────────────────────────────────
export const STAGES: AgentStage[] = ["pre_seed", "seed", "series_a", "growth"];
export const KINDS: InvestorKind[] = ["vc", "angels", "accelerator", "impact", "debt"];
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function readCriteria(raw: unknown): Criteria {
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

export const like = (terms: string[]) => [...new Set(terms.map((t) => `%${t.toLowerCase().trim()}%`))];
export const num = (x: unknown) => (x == null ? null : Number(x));

/** What the database needs to place companies for this search (sector, nearby sectors, country, since when). */
export function placeArgs(cr: Criteria) {
  const t = peerTerms(cr.sector);
  const since = new Date(Date.now() - (cr.years ?? 3) * 365.25 * 86400_000).toISOString().slice(0, 10);
  return {
    _core: pgRe(t.core), _near: t.near ? pgRe(t.near) : "", _country: cr.country, _country_re: cr.country ? pgRe(countryRe(cr.country)) : "",
    _geo: cr.country ? [cr.country, ...regionOf(cr.country), "AFRICA"] : ["AFRICA"], _africa: AFRICA, _africa_re: pgRe(AFRICA_RE), _since: since,
  };
}

export async function candidates(admin: SupabaseClient, cr: Criteria, exclude: string[], uid: string): Promise<Candidate[]> {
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
export async function recentlyGiven(admin: SupabaseClient, uid: string): Promise<Map<string, number>> {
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

export async function delivered(admin: SupabaseClient, uid: string): Promise<string[]> {
  const { data } = await admin.from("investor_agent_runs").select("investor_ids").eq("user_id", uid);
  return [...new Set((data ?? []).flatMap((r: { investor_ids: string[] }) => r.investor_ids))];
}
