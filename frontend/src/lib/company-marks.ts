// ── Investor marks: saved, pipeline, not a fit (private to the investor) ─────
// company_mark_set / my_company_marks / company_signals (20261231440000_investor_marks.sql).
import { supabase } from "@/lib/supabase";

export type Mark = "saved" | "pipeline" | "not_fit";
export interface Marked {
  slug: string; name: string; mark: Mark; note: string | null; updated_at: string; country: string | null; one_liner: string | null;
  last_round: { id: string; date: string | null; stage: string | null; amount_usd: number | null } | null;
}
export interface Signal { kind: "programme" | "investor_fund"; date: string; text: string; url: string | null; investor?: string }

const fail = (e: { message?: string } | null) => { if (e) throw new Error(e.message || "Something went wrong"); };

export const marksApi = {
  list: async (): Promise<Marked[]> => {
    const { data, error } = await supabase.rpc("my_company_marks" as never);
    fail(error);
    return (data as unknown as Marked[]) ?? [];
  },
  set: async (company: string, mark: Mark | "none"): Promise<Mark | null> => {
    const { data, error } = await supabase.rpc("company_mark_set" as never, { _company: company, _mark: mark } as never);
    fail(error);
    return (data as unknown as Mark | null) ?? null;
  },
  signals: async (companies: string[]): Promise<Record<string, Signal[]>> => {
    if (!companies.length) return {};
    const { data, error } = await supabase.rpc("company_signals" as never, { _companies: companies.slice(0, 50) } as never);
    fail(error);
    return (data as unknown as Record<string, Signal[]>) ?? {};
  },
};

export const MARK_LABEL: Record<Mark, string> = { saved: "Saved", pipeline: "In pipeline", not_fit: "Not a fit" };

/** The marks as a lookup, and the rows not marked "not a fit". */
export function markIndex(list: Marked[] | undefined): Map<string, Mark> {
  return new Map((list ?? []).map((m) => [m.slug, m.mark]));
}
export function visible<T extends { slug: string }>(rows: T[], marks: Map<string, Mark>): T[] {
  return rows.filter((r) => marks.get(r.slug) !== "not_fit");
}

/** Share text for a round or company link. */
export function shareText(company: string, path: string, origin: string): { title: string; url: string } {
  return { title: `${company} on VenturePrep`, url: `${origin}${path}` };
}
