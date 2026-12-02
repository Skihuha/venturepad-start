// ── Investor ↔ startup knowledge graph: data access ──────────────────────────
// All reads go through SECURITY DEFINER RPCs that check the caller is a signed-in
// founder, investor or admin (public.can_view_graph). Nothing here is capped:
// the server returns every connection and the UI decides how many to show.
import { supabase } from "@/lib/supabase";
import { investorHref, companyHref } from "@/lib/profile-links";

export type NodeType = "investor" | "company";
export type NodeKind = "organization" | "person";

export interface GraphNode {
  key: string; // "i:<uuid>" | "c:<uuid>"
  id: string;
  type: NodeType;
  kind: NodeKind;
  name: string;
  slug: string;
  sub: string | null;
  degree: number;
  hop: number;
}
export interface GraphLink { source: string; target: string; kind: "invested" | "affiliation"; role?: string }
export interface Neighborhood { center: string; nodes: GraphNode[]; links: GraphLink[]; totals: { direct: number; second: number } }

export interface SearchHit { id: string; type: NodeType; kind: NodeKind; name: string; slug: string; subtitle: string; degree: number }

export interface CoInvestor {
  id: string; slug: string; name: string; kind: NodeKind; type: string;
  shared_companies: number; shared_rounds: number; last_shared: string | null;
  shared_startups?: { id: string; slug: string; name: string }[];
}
export interface PortfolioLink {
  id: string; slug: string; name: string; website: string | null; countries: string[]; sectors: string[];
  evidence: string; label: string; source_url: string | null; confidence: number;
}
export interface Affiliation { id: string; slug: string; name: string; role: string; direction: "member_of" | "has_member" }
export interface InvestorNetwork { co_investors: CoInvestor[]; portfolio: PortfolioLink[]; affiliations: Affiliation[] }

export interface CompanyInvestorLink {
  id: string; slug: string; name: string; kind: NodeKind; type: string;
  evidence: string; label: string; source_url: string | null; confidence: number;
}
export interface SimilarCompany { id: string; slug: string; name: string; shared_investors: number; jaccard: number }
export interface CompanyNetwork { investors: CompanyInvestorLink[]; similar_companies: SimilarCompany[] }

export interface GraphOverview {
  investors: number; angels: number; startups: number; investments: number; coinvest_pairs: number; affiliations: number;
  top_investors: { id: string; slug: string; name: string; kind: NodeKind; type: string; startups: number; co_investors: number }[] | null;
  top_angels: { id: string; slug: string; name: string; kind: NodeKind; startups: number }[] | null;
  top_startups: { id: string; slug: string; name: string; investors: number }[] | null;
  strongest_pairs: { a: string; a_slug: string; b: string; b_slug: string; shared: number }[] | null;
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw { detail: error.code === "42501" ? "Sign in as a founder or investor to see the network." : error.message, status_code: error.code === "42501" ? 403 : 500 };
  return data as T;
}

export const graphApi = {
  search: (q: string, limit = 12) => rpc<SearchHit[]>("graph_search", { _q: q, _limit: limit }),
  neighborhood: (type: NodeType, id: string, hops = 2, limit = 40) =>
    rpc<Neighborhood>("get_graph_neighborhood", { _type: type, _id: id, _hops: hops, _limit: limit }),
  overview: () => rpc<GraphOverview>("graph_overview", {}),
  investorNetwork: (id: string) => rpc<InvestorNetwork>("get_investor_network", { _investor_id: id }),
  companyNetwork: (id: string) => rpc<CompanyNetwork>("get_company_network", { _company_id: id }),
};

export const profilePath = (n: { type?: NodeType; slug: string; id?: string }, type: NodeType = n.type ?? "investor") =>
  type === "investor" ? investorHref(n.slug) : companyHref(n.slug || n.id || "");

export const INVESTOR_TYPE_SHORT: Record<string, string> = {
  vc: "VC", angel: "Angel", angel_network: "Angel network", accelerator: "Accelerator", cvc: "Corporate VC", pe: "Private equity",
  dfi: "DFI", impact_fund: "Impact fund", family_office: "Family office", bank: "Bank", government: "Government",
  sovereign_fund: "Sovereign fund", cdfi: "CDFI", credit_union: "Credit union", loan_fund: "Loan fund", foundation: "Foundation",
  venture_debt: "Venture debt", other: "Investor", unknown: "Investor",
};
