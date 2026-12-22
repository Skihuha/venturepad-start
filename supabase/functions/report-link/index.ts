// ── report-link ──────────────────────────────────────────────────────────────
// Shared Deck Doctor reviews (see _shared/report-links.ts). Body: { action, ... }
//   create   { review_id }  founder: a new link to one of their reviews (30 days)
//   revoke   { id }         founder: switch a link off
//   pdf      { review_id }  founder: their own review as a PDF
//   preview  { token }      anyone: title, score, verdict and three changes
//   download { token }      signed-in reader: the full review as a PDF
// PDFs come back as application/octet-stream. Nothing here costs a credit.
import { serviceKey as getServiceKey, anonKey as getAnonKey } from "../_shared/keys.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { serveWithCors } from "../_shared/cors.ts";
import { allow, clientIp, daily } from "../_shared/rate-limit.ts";
import { withErrorCode } from "../_shared/respond.ts";
import { logError } from "../_shared/error-log.ts";
import { siteUrl } from "../_shared/email.ts";
import { createLink, linkState, type LinkRow, previewOf, sharerName, TOKEN_RE } from "../_shared/report-links.ts";
import { reviewPdf, reviewPdfName } from "../_shared/review-pdf.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Expose-Headers": "content-disposition",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const pdf = (bytes: Uint8Array, name: string) =>
  new Response(new Blob([bytes as Uint8Array<ArrayBuffer>]), { headers: { ...CORS, "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATE_MSG = { expired: "This link has expired. Ask the founder for a new one.", off: "The founder switched this link off." } as const;

async function linkByToken(admin: SupabaseClient, token: unknown): Promise<LinkRow | null> {
  if (typeof token !== "string" || !TOKEN_RE.test(token)) return null;
  const { data } = await admin.from("report_links").select("id, token, user_id, report_id, expires_at, revoked_at, views, downloads").eq("token", token).maybeSingle();
  return (data as LinkRow | null) ?? null;
}
const reviewOf = async (admin: SupabaseClient, id: string, uid?: string) => {
  let q = admin.from("deck_reviews").select("id, user_id, title, health, result, created_at").eq("id", id).eq("status", "done");
  if (uid) q = q.eq("user_id", uid);
  const { data } = await q.maybeSingle();
  return data as { id: string; user_id: string; title: string | null; health: number | null; result: Record<string, unknown> | null; created_at: string } | null;
};

serveWithCors(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, getServiceKey(), { auth: { persistSession: false } });
  const body = await req.json().catch(() => ({}));
  const action = String(body.action ?? "");

  const authHeader = req.headers.get("Authorization") ?? "";
  const userOf = async () => {
    if (!authHeader.startsWith("Bearer ")) return null;
    const userClient = createClient(url, getAnonKey(), { global: { headers: { Authorization: authHeader } } });
    const { data: { user } } = await userClient.auth.getUser();
    return user;
  };

  let uid: string | null = null;
  try {
    // ── Anyone with the link ──
    if (action === "preview") {
      if (!(await allow(admin, { key: `report_link_preview:${clientIp(req)}`, limit: 120, windowS: 3600 }))) return json({ error: "Too many requests. Try again in a while.", code: "rate_limited" }, 429);
      const link = await linkByToken(admin, body.token);
      if (!link) return json({ error: "This link isn't valid. Check you copied all of it.", code: "not_found" }, 404);
      const state = linkState(link);
      const review = await reviewOf(admin, link.report_id);
      if (!review) return json({ error: "The founder deleted this review.", code: "not_found" }, 404);
      if (state === "ok") await admin.from("report_links").update({ views: (link.views ?? 0) + 1, last_opened_at: new Date().toISOString() }).eq("id", link.id);
      const user = await userOf();
      return json({ state, ...(state === "ok" ? { preview: previewOf(review) } : { message: STATE_MSG[state] }), shared_by: await sharerName(admin, link.user_id), own: user?.id === link.user_id, expires_at: link.expires_at });
    }

    const user = await userOf();
    if (!user) return json({ error: "Sign up or sign in to download the review.", code: "auth_required" }, 401);
    uid = user.id;

    if (action === "download") {
      if (!(await allow(admin, { key: `hour:report_link_download:${user.id}`, limit: 20, windowS: 3600 }))) return json({ error: "Too many downloads. Try again in an hour.", code: "rate_limited" }, 429);
      const link = await linkByToken(admin, body.token);
      if (!link) return json({ error: "This link isn't valid.", code: "not_found" }, 404);
      const state = linkState(link);
      if (state !== "ok") return json({ error: STATE_MSG[state], code: "gone" }, 410);
      const review = await reviewOf(admin, link.report_id);
      if (!review) return json({ error: "The founder deleted this review.", code: "not_found" }, 404);
      if (user.id !== link.user_id) await admin.rpc("report_link_downloaded", { _link: link.id, _user: user.id });
      return pdf(await reviewPdf(review, { sharedBy: await sharerName(admin, link.user_id), site: siteUrl() }), reviewPdfName(review.title));
    }

    // ── The founder ──
    if (action === "create") {
      const id = typeof body.review_id === "string" && UUID_RE.test(body.review_id) ? body.review_id : null;
      if (!id) return json({ error: "Which review?", code: "bad_request" }, 400);
      if (!(await allow(admin, daily("report_link", user.id, 20)))) return json({ error: "You can make 20 share links a day. Try again tomorrow.", code: "rate_limited" }, 429);
      const link = await createLink(admin, user.id, id);
      if (!link) return json({ error: "That review isn't finished or isn't yours.", code: "not_found" }, 404);
      return json({ ...link, url: `${siteUrl()}/?to=${encodeURIComponent(`/r/${link.token}`)}` });
    }
    if (action === "revoke") {
      const id = typeof body.id === "string" && UUID_RE.test(body.id) ? body.id : null;
      if (!id) return json({ error: "Which link?", code: "bad_request" }, 400);
      const { data } = await admin.from("report_links").update({ revoked_at: new Date().toISOString() }).eq("id", id).eq("user_id", user.id).is("revoked_at", null).select("id");
      return json({ ok: true, changed: (data ?? []).length });
    }
    if (action === "pdf") {
      const id = typeof body.review_id === "string" && UUID_RE.test(body.review_id) ? body.review_id : null;
      if (!id) return json({ error: "Which review?", code: "bad_request" }, 400);
      if (!(await allow(admin, { key: `hour:report_pdf:${user.id}`, limit: 30, windowS: 3600 }))) return json({ error: "Too many downloads. Try again in an hour.", code: "rate_limited" }, 429);
      const review = await reviewOf(admin, id, user.id);
      if (!review) return json({ error: "That review isn't finished or isn't yours.", code: "not_found" }, 404);
      return pdf(await reviewPdf(review, { site: siteUrl() }), reviewPdfName(review.title));
    }
    return json({ error: "Unknown action", code: "bad_request" }, 400);
  } catch (e) {
    await logError("report-link", e instanceof Error ? e.message : String(e), { action }, uid);
    return json({ error: "Something went wrong. Try again in a minute.", code: "unavailable" }, 500);
  }
});
