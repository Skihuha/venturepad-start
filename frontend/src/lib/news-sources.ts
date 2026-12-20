// ── Admin › News sources: where Deal Radar finds African funding news ─────────
// The list (news_sources: SME Support Centre's funding-news list and every site
// it cites, plus Deal Radar's own feeds), what each site gave, and switching a
// site's daily feed on or off. Runs of deal-radar ("sme", "feeds", "history") can be started
// here too; both also run on a schedule (see the news_sources migration).
import { supabase } from "@/lib/supabase";
import { functionRegionHeaders } from "@/lib/backend-config";

export type SourceKind = "news" | "press_wire" | "company" | "funder" | "data" | "social" | "aggregator" | "shortener" | "other" | "unsorted";
export const SOURCE_KINDS: { key: SourceKind; label: string }[] = [
  { key: "news", label: "News" }, { key: "unsorted", label: "Not sorted yet" }, { key: "company", label: "Company site" },
  { key: "funder", label: "Investor or funder" }, { key: "press_wire", label: "Press release wire" }, { key: "data", label: "Deal database" },
  { key: "social", label: "Social post" }, { key: "aggregator", label: "Republisher" }, { key: "shortener", label: "Short link" }, { key: "other", label: "Other" },
];
export const kindLabel = (k: string) => SOURCE_KINDS.find((x) => x.key === k)?.label ?? k;

export interface NewsSource {
  domain: string; kind: SourceKind; africa: boolean; feed_url: string | null; feed_status: string; feed_checked_at: string | null;
  active: boolean; found_via: string[]; sme_articles: number; first_year: number | null; last_year: number | null;
  example_url: string | null; last_read_at: string | null; last_error: string | null; funding_items: number | null;
  read: number; deals: number; unreadable: number; total: number;
}
export interface NewsSummary {
  sources: number; news: number; active: number; unchecked: number;
  sme_rows: number; sme_read: number; sme_deals: number; sme_last_seen: string | null;
}

export interface HistorySummary {
  sites: number; sites_listed: number; found: number; read: number; deals: number;
  per_site: { domain: string; method: string | null; found: number; year: string | null; finished: boolean; error: string | null }[];
  deals_per_year: Record<string, number>;
}

export const PAGE_SIZE = 20;

const fail = (e: { message?: string } | null) => { if (e) throw new Error(e.message || "Something went wrong"); };

export const newsSources = {
  summary: async (): Promise<NewsSummary> => {
    const { data, error } = await supabase.rpc("admin_news_summary" as never);
    fail(error);
    return data as unknown as NewsSummary;
  },
  list: async (filter: string, search: string, page: number): Promise<NewsSource[]> => {
    const { data, error } = await supabase.rpc("admin_news_sources" as never, { _kind: filter || null, _search: search.trim() || null, _offset: page * PAGE_SIZE, _limit: PAGE_SIZE } as never);
    fail(error);
    return (data ?? []) as unknown as NewsSource[];
  },
  set: async (domain: string, change: { kind?: SourceKind; active?: boolean }) => {
    const { error } = await supabase.rpc("admin_set_news_source" as never, { _domain: domain, _kind: change.kind ?? null, _active: change.active ?? null } as never);
    fail(error);
  },
  /** Rounds back to 2015: how far each site's archive is listed and read. */
  history: async (): Promise<HistorySummary> => {
    const { data, error } = await supabase.rpc("admin_history_summary" as never);
    fail(error);
    return data as unknown as HistorySummary;
  },
  /** sme: the SME list and up to 20 of its articles; feeds: look for news sites' feeds;
   *  history: list more of the news archives and read up to 20 old articles. */
  run: async (action: "sme" | "feeds" | "history" | "backfill" | "fx" | "scope" | "queue" | "types" | "companies") => {
    const { data, error } = await supabase.functions.invoke("deal-radar", { headers: functionRegionHeaders(), body: { action, limit: 20 } });
    if (error) {
      const ctx = (error as { context?: Response }).context;
      let detail = "";
      try { detail = ctx ? (await ctx.clone().json())?.error ?? "" : ""; } catch { /* not JSON */ }
      throw new Error(detail || "Deal Radar didn't answer. Try again in a minute.");
    }
    return data as Record<string, number | boolean>;
  },
};
