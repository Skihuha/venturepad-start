// ── Programme cohorts ────────────────────────────────────────────────────────
// Startups picked by accelerators, incubators, competitions, grant programmes and fellowships
// (programme_cohorts, 20261231430000_programme_cohorts.sql). Not rounds: never in round counts.
import { supabase } from "@/lib/supabase";

export interface Programme {
  programme: string; organiser: string | null; slug: string | null; kind: string; date: string | null;
  result: string; per_company_usd: number | null; quote: string | null; url: string;
}
export interface Pick {
  name: string; slug: string; hq_country: string | null; one_liner: string | null; sector: string | null; founded_year: number | null;
  programme: string; organiser: string | null; organiser_slug: string | null; kind: string; dt: string; result: string;
  per_company_usd: number | null; url: string; has_round: boolean;
}
export interface Picks { total: number; programmes: number; page: number; page_size: number; rows: Pick[] }

const fail = (e: { message?: string } | null) => { if (e) throw new Error(e.message || "Something went wrong"); };

export const programmesApi = {
  company: async (idOrSlug: string): Promise<Programme[]> => {
    const { data, error } = await supabase.rpc("company_programmes" as never, { _company: idOrSlug } as never);
    fail(error);
    return (data as unknown as Programme[]) ?? [];
  },
  picks: async (page = 0): Promise<Picks> => {
    const { data, error } = await supabase.rpc("programme_picks" as never, { _page: page } as never);
    fail(error);
    const p = data as unknown as Picks;
    return { ...p, total: Number(p.total ?? 0), programmes: Number(p.programmes ?? 0), rows: p.rows ?? [] };
  },
};

const RESULT: Record<string, string> = { selected: "Selected", finalist: "Finalist", winner: "Winner", grantee: "Grantee" };
const KIND: Record<string, string> = { accelerator: "accelerator", incubator: "incubator", competition: "competition", grant: "grant programme", fellowship: "fellowship", other: "programme" };

/** "Winner · PC Seed Lab (competition, run by PC Studio) · $20K each". */
export function programmeLine(p: { result: string; programme: string; kind: string; organiser: string | null; per_company_usd: number | null }, usd: (n: number | null) => string): string {
  const what = `${p.programme} (${KIND[p.kind] ?? "programme"}${p.organiser && p.organiser !== p.programme ? `, run by ${p.organiser}` : ""})`;
  return [RESULT[p.result] ?? "Selected", what, p.per_company_usd ? `${usd(p.per_company_usd)} each` : null].filter(Boolean).join(" · ");
}
