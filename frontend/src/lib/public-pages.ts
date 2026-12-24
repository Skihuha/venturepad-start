// ── Public answer pages ──────────────────────────────────────────────────────
// Finished pages written nightly by rebuild_public_pages()
// (supabase/migrations/20261231590000_public_pages.sql) and read here one at a time.
// Visitors can read these and nothing behind them.
import { supabase } from "@/lib/supabase";

export interface BackedStartup { company: string; stage: string | null; date: string; url: string }
export interface SectorPage {
  country: string; country_slug: string; sector: string; noun: string; sector_slug: string;
  rounds: number; investors: number; startups: number; updated: string;
  median: { usd: number; n: number } | null;
  top: { name: string; startups: number; page: string | null; backed: BackedStartup[] }[];
  latest: (BackedStartup & { usd: number | null })[];
}
export interface FundPageData {
  name: string; slug: string; rounds: number; startups: number; website: string | null; hq: string | null; updated: string;
  countries: { name: string; startups: number }[]; stages: { name: string; rounds: number }[];
  recent: (BackedStartup & { usd: number | null; country: string | null })[];
}
export interface SizeRow { name: string; n: number; low: number; median: number; high: number }
export interface SeedSizePage { from: string; to: string; updated: string; stages: SizeRow[]; countries: SizeRow[]; years: SizeRow[] }
export interface PageRef {
  key: string; kind: "sector" | "fund" | "seed"; updated: string; name: string | null; country: string | null; sector: string | null;
  noun: string | null; rounds: number | null; investors: number | null; startups: number | null;
}

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as unknown as T;
}
/** null when there is no such page. */
export const loadPublicPage = <T,>(key: string) => rpc<T | null>("public_page", { _key: key });
export const loadPageIndex = () => rpc<PageRef[]>("public_page_index");
export const PAGE_INDEX_KEY = ["public-page-index"];
export const publicPageKey = (key: string) => ["public-page", key];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-12" → "Dec 2026"; "2026" stays (the article gave no month); a full day keeps its day. */
export function shownDate(d: string): string {
  const [y, m, day] = d.split("-");
  if (!m) return y;
  return `${day ? `${Number(day)} ` : ""}${MONTHS[Number(m) - 1]} ${y}`;
}

// ── Published reports: /africa-funding/2026-11 and /africa-funding/2026-q3 ────
export interface PublicReport {
  month: string; period: "month" | "quarter"; note: string | null; approved_at?: string | null;
  body: {
    rounds: number; sized: number; usd: number;
    by_country: { country: string; rounds: number; usd: number }[]; by_sector: { sector: string; rounds: number; usd: number }[];
    largest: { company: string; usd: number; stage: string | null }[]; top_leads: { name: string; rounds: number }[];
    exits?: { count: number; usd: number };
  };
}
export const loadReports = (limit = 36) => rpc<PublicReport[]>("market_public_reports", { _limit: limit });
export const reportSlug = (r: Pick<PublicReport, "month" | "period">) =>
  r.period === "quarter" ? `${r.month.slice(0, 4)}-q${Math.floor((Number(r.month.slice(5, 7)) - 1) / 3) + 1}` : r.month.slice(0, 7);
