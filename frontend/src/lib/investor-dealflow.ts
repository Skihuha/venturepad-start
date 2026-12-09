// ── Investor side client (Edge Function `investor-dealflow`) ────────────────
// Deal flow, intro requests (investors ask, founders decide), fund claims.
import { supabase } from "@/lib/supabase";
import { functionRegionHeaders } from "@/lib/backend-config";

export interface FounderCard {
  key: string; sector: string | null; sub_vertical: string | null; stage: string; country: string | null;
  business_model: string | null; revenue: string | null; raise_usd: number | null;
  readiness: number | null; dna_score: number | null; deck_health: number | null; sim_best: number | null;
  proof: string[]; active_at: string | null; fit: number; reasons: string[]; requested: "pending" | "accepted" | "declined" | null;
}
export interface DealFlow { total: number; opted_in: number; offset: number; page_size: number; intros_left: number; founders: FounderCard[] }
export interface Fund {
  id: string; slug: string; name: string; website: string | null; ticket_min_usd: number | null; ticket_max_usd: number | null;
  stages_focus: string[] | null; sectors_focus: string[] | null; countries_focus: string[] | null; application_url: string | null;
  open_to_pitches: boolean | null; confirmed_by_fund_at: string | null;
}
export interface SentRequest {
  id: string; note: string; status: "pending" | "accepted" | "declined"; reply: string | null; created_at: string; responded_at: string | null;
  founder: { full_name: string | null; startup_name: string | null; website: string | null; sector: string | null; stage: string | null; country: string | null; email: string | null } | null;
}
export interface Overview {
  profile: { full_name: string | null; firm_name: string | null; verified: boolean };
  claim: { status: "pending" | "approved" | "rejected" | null; fund: Fund | null };
  looking: { matched: number; tracking: number; reached_out: number } | null;
  intros_left: number;
  sent: SentRequest[];
}
export interface FundHit { id: string; name: string; website: string | null; hq_country: string | null; type: string; claimed: boolean }
export interface IncomingRequest {
  id: string; note: string; status: "pending" | "accepted" | "declined"; reply: string | null; created_at: string;
  investor: { name: string | null; firm: string | null; title: string | null; linkedin: string | null; website: string | null; verified: boolean; fund_slug: string | null };
}
export interface FundEdit {
  ticket_min_usd: number | null; ticket_max_usd: number | null; stages: string[]; sectors: string[]; countries: string[];
  application_url: string; open_to_pitches: boolean; contact_name: string; contact_title: string; contact_email: string;
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("investor-dealflow", { headers: functionRegionHeaders(), body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let detail = "";
    try { const b = ctx ? await ctx.clone().json() : null; detail = b?.error || ""; } catch { /* not JSON */ }
    throw new Error(detail || "Couldn't reach VenturePrep just now. Try again in a moment.");
  }
  return data as T;
}

export const dealflow = {
  overview: () => call<Overview>({ action: "overview" }),
  list: (offset = 0) => call<DealFlow>({ action: "dealflow", offset }),
  requestIntro: (founder_key: string, note: string) => call<{ ok: true; intros_left: number }>({ action: "request_intro", founder_key, note }),
  searchFunds: (q: string) => call<{ funds: FundHit[] }>({ action: "search_funds", q }).then((r) => r.funds),
  claim: (listing_id: string) => call<{ status: "approved" | "pending" }>({ action: "claim", listing_id }),
  updateFund: (f: FundEdit) => call<{ ok: true }>({ action: "update_fund", ...f }),
  incoming: () => call<{ requests: IncomingRequest[] }>({ action: "incoming" }).then((r) => r.requests),
  respond: (id: string, accept: boolean, reply?: string) => call<{ ok: true }>({ action: "respond", id, accept, reply }),
  claims: () => call<{ claims: { user_id: string; name: string | null; firm: string | null; website: string | null; email: string | null; fund: { id: string; name: string; website: string | null } | null }[] }>({ action: "claims" }).then((r) => r.claims),
  decideClaim: (user_id: string, approve: boolean) => call<{ ok: true }>({ action: "decide_claim", user_id, approve }),
};

export const FUND_STAGES = ["Pre-Seed", "Seed", "Series A", "Series B", "Growth"];
export const FUND_COUNTRIES: [string, string][] = [
  ["AFRICA", "All of Africa"], ["EAST_AFRICA", "East Africa"], ["WEST_AFRICA", "West Africa"], ["SOUTHERN_AFRICA", "Southern Africa"], ["NORTH_AFRICA", "North Africa"],
  ["KE", "Kenya"], ["NG", "Nigeria"], ["ZA", "South Africa"], ["EG", "Egypt"], ["GH", "Ghana"], ["RW", "Rwanda"], ["UG", "Uganda"], ["TZ", "Tanzania"],
  ["ET", "Ethiopia"], ["SN", "Senegal"], ["CI", "Côte d'Ivoire"], ["MA", "Morocco"],
];
export const usdShort = (n: number | null) => n == null ? null : n >= 1e6 ? `$${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}k` : `$${n}`;
