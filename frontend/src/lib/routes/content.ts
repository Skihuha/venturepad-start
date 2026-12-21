// Cloud routes: content. Moved from cloud-routes.ts without changes; the route table stays there.
import { supabase } from "@/lib/supabase";
import { nairobiDay } from "@/lib/tz";
import { type Ctx, fail, asTagList, sessionUser, requireUserId } from "./shared";
import { isAutomated } from "@/lib/funnel";

// ── Articles & events ────────────────────────────────────────────────────────
export async function listArticles({ url }: Ctx) {
  const category = url.searchParams.get("category");
  const limit = Math.min(Number(url.searchParams.get("limit") || 50), 100);
  const offset = Number(url.searchParams.get("offset") || 0);
  let q = supabase.from("articles").select("*", { count: "exact" }).eq("is_active", true)
    .order("is_featured", { ascending: false }).order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);
  if (category && category !== "all") q = q.eq("category", category);
  const { data, error, count } = await q;
  fail(error);
  const liked = await myLikedArticles((data ?? []).map((a: any) => a.id));
  const articles = (data ?? []).map((a: any) => ({ ...a, tags: asTagList(a.tags), liked_by_me: liked.has(a.id) }));
  return { articles, items: articles, total: count ?? articles.length };
}

export async function myLikedArticles(ids: string[]): Promise<Set<string>> {
  const user = await sessionUser();
  if (!user || !ids.length) return new Set();
  const { data } = await supabase.from("article_likes").select("article_id").eq("user_id", user.id).in("article_id", ids);
  return new Set((data ?? []).map((l: any) => l.article_id));
}

// ── Articles written by advisors (RLS: own rows; counters via RPCs) ──────────
export const ARTICLE_CATEGORIES = ["general", "fundraising", "operations", "growth", "legal", "mindset"];

export async function getArticle({ m }: Ctx) {
  const { data, error } = await supabase.rpc("article_open", { _id: m[1] });
  if (error || !data) throw { detail: "This article wasn't found.", status_code: 404 };
  return { ...(data as any), tags: asTagList((data as any).tags) };
}

export async function likeArticle({ m }: Ctx) {
  await requireUserId();
  const { data, error } = await supabase.rpc("article_like_toggle", { _id: m[1] });
  if (error) throw { detail: error.message, status_code: 400 };
  return data;
}

export async function myArticles() {
  const userId = await requireUserId();
  const { data, error } = await supabase.from("articles").select("*").eq("posted_by_user_id", userId).eq("is_active", true)
    .order("created_at", { ascending: false }).limit(100);
  fail(error);
  return (data ?? []).map((a: any) => ({ ...a, tags: asTagList(a.tags) }));
}

export function articleFields(body: any, creating: boolean) {
  const out: Record<string, unknown> = {};
  const text = (k: string, max: number) => { if (body?.[k] !== undefined) out[k] = body[k] ? String(body[k]).slice(0, max) : null; };
  text("title", 300); text("excerpt", 1000); text("body", 50000); text("source_name", 200); text("author_name", 200);
  if (creating) text("url", 1000);
  if (body?.tags !== undefined) out.tags = (Array.isArray(body.tags) ? body.tags : String(body.tags).split(",")).map((t: any) => String(t).trim()).filter(Boolean).slice(0, 10);
  if (body?.category !== undefined) out.category = ARTICLE_CATEGORIES.includes(body.category) ? body.category : "general";
  if (out.body) out.read_time_minutes = Math.max(1, Math.round(String(out.body).split(/\s+/).length / 200));
  return out;
}

export async function createArticle({ body }: Ctx) {
  const user = await sessionUser();
  if (!user) throw { detail: "Sign in first.", status_code: 401 };
  const fields = articleFields(body, true);
  const native = body?.is_native === true || !fields.url;
  if (!String(fields.title ?? "").trim()) throw { detail: "Add a title.", status_code: 400 };
  if (native && !String(fields.body ?? "").trim()) throw { detail: "Write the article, or paste a link to it.", status_code: 400 };
  const { data: prof } = await supabase.from("advisor_profiles").select("full_name").eq("user_id", user.id).maybeSingle();
  const { data, error } = await supabase.from("articles").insert({
    ...fields,
    is_native: native,
    posted_by_user_id: user.id,
    posted_by_name: prof?.full_name || user.user_metadata?.full_name || "Advisor",
    posted_by_role: "advisor",
  }).select("*").single();
  if (error) throw { detail: /row-level security/i.test(error.message) ? "Only advisors can post articles." : error.message, status_code: 403 };
  return data;
}

export async function updateArticle({ m, body }: Ctx) {
  await requireUserId();
  const { data, error } = await supabase.from("articles").update(articleFields(body, false)).eq("id", m[1]).select("*");
  if (error) throw { detail: error.message, status_code: 400 };
  if (!data?.length) throw { detail: "You can only edit your own articles.", status_code: 403 };
  return data[0];
}

export async function deleteArticle({ m }: Ctx) {
  await requireUserId();
  const { data, error } = await supabase.from("articles").update({ is_active: false }).eq("id", m[1]).select("id");
  if (error) throw { detail: error.message, status_code: 400 };
  if (!data?.length) throw { detail: "You can only remove your own articles.", status_code: 403 };
  return { ok: true };
}

// ── Admin: networking events (RLS: admins manage networking_events) ─────────
export const EVENT_FIELDS = [
  "title", "date_time", "location", "key_investors", "link", "tips", "category", "confirmed_attendees", "is_active",
  "event_date", "event_end_date", "registration_deadline", "description", "venue", "is_virtual", "organizer", "speakers",
  "price_display", "audience", "country", "full_description", "starts_at", "ends_at", "image_url",
];
export function eventPatch(body: any) {
  const out: Record<string, unknown> = {};
  for (const k of EVENT_FIELDS) if (body?.[k] !== undefined) out[k] = body[k] === "" ? null : body[k];
  return out;
}
export async function createEvent({ body }: Ctx) {
  const patch = eventPatch(body);
  if (!String(patch.title ?? "").trim()) throw { detail: "Add a title.", status_code: 400 };
  const { data, error } = await supabase.from("networking_events").insert({ source_platform: "admin", ...patch }).select("*").single();
  if (error) throw { detail: error.message, status_code: 403 };
  return data;
}
export async function updateEvent({ m, body }: Ctx) {
  const { data, error } = await supabase.from("networking_events").update({ ...eventPatch(body), updated_at: new Date().toISOString() })
    .eq("id", m[1]).select("*");
  if (error) throw { detail: error.message, status_code: 403 };
  if (!data?.length) throw { detail: "Event not found (or you're not an admin).", status_code: 404 };
  return data[0];
}
export async function deleteEvent({ m }: Ctx) {
  // Switched off rather than deleted, so the daily events feed doesn't bring it back.
  const { data, error } = await supabase.from("networking_events").update({ is_active: false }).eq("id", m[1]).select("id");
  if (error) throw { detail: error.message, status_code: 403 };
  if (!data?.length) throw { detail: "Event not found (or you're not an admin).", status_code: 404 };
  return { ok: true };
}

// ── Page analytics (RPC track_page_visit; works signed in or not) ───────────
export async function trackPageVisit({ body }: Ctx) {
  // Automated browsers are not visitors; real ones are recorded right away (the
  // first page view comes before any tap, so it isn't held back like funnel events).
  if (isAutomated()) return { ok: true };
  const { error } = await supabase.rpc("track_page_visit", {
    _token: String(body?.session_token ?? ""),
    _path: String(body?.path ?? "").slice(0, 500),
    _title: body?.title ? String(body.title).slice(0, 300) : null,
    _referrer: body?.referrer ? String(body.referrer).slice(0, 500) : null,
    _user_agent: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 500) : null,
  });
  if (error) console.warn("[analytics]", error.message);
  return { ok: !error };
}

/** Upcoming events only: today (Nairobi) or later, or still running. The events-feed job
 *  also switches past events off every morning; this keeps the list right in between. */
export async function listEvents() {
  const today = nairobiDay();
  const { data, error } = await supabase.from("networking_events").select("*")
    .eq("is_active", true)
    .or(`event_date.gte.${today},event_end_date.gte.${today}`)
    .order("event_date", { ascending: true })
    .order("starts_at", { ascending: true, nullsFirst: false });
  fail(error);
  return data ?? [];
}

// ── Investor directory, deals, companies, opportunities ──────────────────────
// Served from Lovable Cloud tables by lib/market-intel-cloud.ts and
// lib/opportunities-cloud.ts (no hard-coded catalogue in the frontend).
