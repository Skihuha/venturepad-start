// ── Lovable Cloud routes ─────────────────────────────────────────────────────
// Endpoints served directly from the Lovable Cloud database instead of the
// Python API. apiClient checks here first; unmatched paths fall through.
import { supabase } from "@/lib/supabase";

type Params = Record<string, string | number | undefined>;
type Handler = (url: URL) => Promise<unknown>;

async function listArticles(url: URL) {
  const category = url.searchParams.get("category");
  const limit = Number(url.searchParams.get("limit") || 20);
  const offset = Number(url.searchParams.get("offset") || 0);
  let q = supabase.from("articles").select("*", { count: "exact" }).eq("is_active", true)
    .order("is_featured", { ascending: false }).order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);
  if (category && category !== "all") q = q.eq("category", category);
  const { data, error, count } = await q;
  if (error) throw { detail: error.message, status_code: 500 };
  const articles = (data ?? []).map((a: any) => ({ ...a, liked_by_me: false }));
  return { articles, items: articles, total: count ?? articles.length };
}

async function listEvents() {
  const { data, error } = await supabase.from("networking_events").select("*")
    .eq("is_active", true).order("event_date", { ascending: true, nullsFirst: false });
  if (error) throw { detail: error.message, status_code: 500 };
  return data ?? [];
}

const GET_ROUTES: Array<[RegExp, Handler]> = [
  [/^\/articles\/?$/, listArticles],
  [/^\/networking-events\/?$/, listEvents],
];

export function matchCloudRoute(method: string, path: string, params?: Params): (() => Promise<unknown>) | null {
  if (method !== "GET") return null;
  const url = new URL(path, "http://x");
  if (params) Object.entries(params).forEach(([k, v]) => v !== undefined && url.searchParams.set(k, String(v)));
  const hit = GET_ROUTES.find(([re]) => re.test(url.pathname));
  return hit ? () => hit[1](url) : null;
}
