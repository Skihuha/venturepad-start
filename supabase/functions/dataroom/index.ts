// ── dataroom: the investor side of a shared deck / data room ─────────────────
// Public (no sign-in). Every check happens here with the service role; investors
// never touch tables or storage directly. JSON in/out, POST only. Actions:
//   open   {token}                     → what the link asks for (email? password? NDA?)
//                                        and the startup name. Counts nothing.
//   access {token, name?, email?, password?, accept_nda?}
//                                      → checks each gate the founder switched on, records
//                                        the NDA for THIS viewer, counts one visit, and
//                                        returns a viewer token + the room.
//   room   {token, viewer_token}       → the room again (page reload), no new visit.
//   file   {token, viewer_token, file_id, download?}
//                                      → short-lived signed URL (5 min) for one document;
//                                        download only when the founder allowed it.
//   leave  {token, viewer_token, seconds} → time spent, stored on the visit.
// A viewer token is an HMAC-signed claim set {share, visit, name, email, password
// version, nda, expiry}. Deactivating/expiring the link or changing its password
// stops existing tokens immediately because every call re-reads the link.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const err = (error: string, code: string, status: number) => json({ error, code }, status);

const TOKEN_TTL_S = 12 * 60 * 60;
const SIGNED_URL_TTL_S = 300;
const VIDEO_URL_TTL_S = 3600; // seeking re-requests the URL, so it has to outlive the viewing
const MAX_FAILED_PASSWORDS = 8; // per link + IP, per 15 minutes
const NDA_TEXT =
  "All materials in this data room are confidential and proprietary. I agree not to disclose, copy, or use " +
  "any information for any purpose other than evaluating a potential investment.";

// Link-preview fetchers and crawlers. They never count as views.
const BOT_UA =
  /bot\b|crawler|spider|slurp|facebookexternalhit|facebookcatalog|whatsapp|telegram|slack|discord|linkedin|twitter|skype|embedly|pinterest|vkshare|redditbot|applebot|bingpreview|headlesschrome|lighthouse|preview/i;

const SHARE_COLS =
  "id,user_id,token,label,investor_name,investor_firm,requires_nda,require_email,allow_download,password_hash,is_active,expires_at,visible_sections,allowed_file_ids";
const FILE_COLS = "id,filename,display_name,description,file_type,file_size,section,is_featured,created_at,storage_path";

type Share = {
  id: string; user_id: string; token: string; label: string | null; investor_name: string | null;
  investor_firm: string | null; requires_nda: boolean; require_email: boolean; allow_download: boolean;
  password_hash: string | null; is_active: boolean; expires_at: string | null;
  visible_sections: unknown; allowed_file_ids: unknown;
};
type VaultFile = {
  id: string; filename: string; display_name: string | null; description: string | null; file_type: string;
  file_size: number; section: string | null; is_featured: boolean; created_at: string; storage_path: string;
};
type Claims = { s: string; v: string; n?: string; e?: string; pv: string; nda: boolean; exp: number };

// ── Signing ──────────────────────────────────────────────────────────────────
const enc = new TextEncoder();
let keyPromise: Promise<CryptoKey> | null = null;
function hmacKey(): Promise<CryptoKey> {
  if (!keyPromise) {
    // A dedicated secret if set; otherwise one derived from the service-role key with a
    // purpose label, so a viewer token can never be mistaken for anything else.
    const secret = Deno.env.get("DATAROOM_VIEWER_SECRET") ||
      `dataroom-viewer:${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`;
    keyPromise = crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  }
  return keyPromise;
}
const b64u = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function signClaims(c: Claims): Promise<string> {
  const body = b64u(enc.encode(JSON.stringify(c)));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(), enc.encode(body));
  return `${body}.${b64u(sig)}`;
}
async function readClaims(token: unknown): Promise<Claims | null> {
  if (typeof token !== "string" || token.length > 2048) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(), unb64u(sig), enc.encode(body));
    if (!ok) return null;
    const c = JSON.parse(new TextDecoder().decode(unb64u(body))) as Claims;
    return c.exp > Date.now() / 1000 ? c : null;
  } catch {
    return null;
  }
}
async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", enc.encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

// ── Helpers ──────────────────────────────────────────────────────────────────
const asList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : []);
const passwordVersion = (s: Share) => (s.password_hash ? s.password_hash.slice(-10) : "-");
const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isVisible(share: Share, f: VaultFile): boolean {
  const ids = asList(share.allowed_file_ids);
  const secs = asList(share.visible_sections);
  if (ids.length && !ids.includes(f.id)) return false;
  if (secs.length && !secs.includes(f.section || "other")) return false;
  return true;
}
// What the browser can show inline today. Office files need conversion (Phase 1).
function previewKind(type: string): "pdf" | "image" | "video" | "text" | null {
  const t = (type || "").toLowerCase();
  if (t === "application/pdf") return "pdf";
  if (t.startsWith("image/")) return "image";
  if (["video/mp4", "video/webm", "video/quicktime"].includes(t)) return "video";
  if (t.startsWith("text/plain") || t.startsWith("text/markdown")) return "text";
  return null;
}

async function loadShare(admin: SupabaseClient, token: unknown): Promise<Share | Response> {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(token)) {
    return err("This link is invalid.", "not_found", 404);
  }
  const { data, error } = await admin.from("dataroom_shares").select(SHARE_COLS).eq("token", token).maybeSingle();
  if (error) throw error;
  if (!data) return err("This link is invalid or has been deleted.", "not_found", 404);
  const share = data as Share;
  if (!share.is_active) return err("The founder has turned this link off.", "inactive", 403);
  if (share.expires_at && new Date(share.expires_at).getTime() < Date.now()) {
    return err("This link has expired. Ask the founder for a new one.", "expired", 403);
  }
  return share;
}

async function claimsFor(share: Share, viewerToken: unknown): Promise<Claims | Response> {
  const c = await readClaims(viewerToken);
  if (!c || c.s !== share.id || c.pv !== passwordVersion(share) || (share.requires_nda && !c.nda)) {
    return err("Please open the link again.", "gate_required", 401);
  }
  return c;
}

async function startupName(admin: SupabaseClient, userId: string): Promise<string> {
  const { data } = await admin.from("founder_profiles").select("startup_name").eq("user_id", userId).limit(1).maybeSingle();
  if (data?.startup_name) return data.startup_name;
  const { data: idn } = await admin.from("vault_identity").select("profile").eq("user_id", userId).maybeSingle();
  return (idn?.profile as Record<string, string> | null)?.startup_name || "";
}

async function roomPayload(admin: SupabaseClient, share: Share, c: Claims) {
  const { data, error } = await admin.from("vault_files").select(FILE_COLS).eq("user_id", share.user_id)
    .order("is_featured", { ascending: false }).order("created_at", { ascending: false });
  if (error) throw error;
  const files = ((data ?? []) as VaultFile[]).filter((f) => isVisible(share, f)).map((f) => ({
    id: f.id,
    filename: f.filename,
    display_name: f.display_name || f.filename,
    description: f.description,
    file_type: f.file_type,
    file_size: f.file_size,
    section: f.section || "other",
    is_featured: f.is_featured,
    created_at: f.created_at,
    preview: previewKind(f.file_type),
  }));
  return {
    startup_name: await startupName(admin, share.user_id),
    label: share.label,
    investor_name: share.investor_name,
    investor_firm: share.investor_firm,
    requires_nda: share.requires_nda,
    nda_accepted: c.nda,
    allow_download: share.allow_download,
    viewer: { name: c.n || null, email: c.e || null },
    files,
    total_files: files.length,
  };
}

async function logEvent(admin: SupabaseClient, row: Record<string, unknown>) {
  const { error } = await admin.from("dataroom_views").insert(row);
  if (error) console.error("[dataroom] log:", error.message);
}

// ── Actions ──────────────────────────────────────────────────────────────────
async function open(admin: SupabaseClient, body: Record<string, unknown>) {
  const share = await loadShare(admin, body.token);
  if (share instanceof Response) return share;
  return json({
    startup_name: await startupName(admin, share.user_id),
    investor_name: share.investor_name,
    require_email: share.require_email,
    has_password: !!share.password_hash,
    requires_nda: share.requires_nda,
    nda_text: NDA_TEXT,
  });
}

async function access(admin: SupabaseClient, req: Request, body: Record<string, unknown>, isBot: boolean) {
  const share = await loadShare(admin, body.token);
  if (share instanceof Response) return share;

  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || null;
  const ua = clean(req.headers.get("user-agent"), 400) || null;
  const ipHash = (await sha256Hex(`${ip ?? "?"}|${share.id}`)).slice(0, 32);

  const name = clean(body.name, 120);
  const email = clean(body.email, 254).toLowerCase();

  if (share.require_email && !EMAIL_RE.test(email)) {
    return err("Enter your email address to open this link.", "email_required", 400);
  }
  if (email && !EMAIL_RE.test(email)) return err("That email address doesn't look right.", "bad_email", 400);

  if (share.password_hash) {
    const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const { count } = await admin.from("dataroom_access_attempts").select("id", { count: "exact", head: true })
      .eq("share_id", share.id).eq("ip_hash", ipHash).gte("created_at", since);
    if ((count ?? 0) >= MAX_FAILED_PASSWORDS) {
      return err("Too many wrong passwords. Try again in 15 minutes.", "rate_limited", 429);
    }
    const password = typeof body.password === "string" ? body.password.slice(0, 128) : "";
    const { data: ok, error } = await admin.rpc("dataroom_check_password", { p_share_id: share.id, p_password: password });
    if (error) throw error;
    if (!ok) {
      await admin.from("dataroom_access_attempts").insert({ share_id: share.id, ip_hash: ipHash });
      return err(password ? "That password is incorrect." : "This link needs a password.", "password_required", 401);
    }
  }

  const visitId = crypto.randomUUID();
  if (share.requires_nda) {
    if (body.accept_nda !== true) return err("Accept the NDA to open this data room.", "nda_required", 400);
    if (name.length < 2) return err("Type your full name to sign the NDA.", "name_required", 400);
    const { error } = await admin.from("dataroom_agreements").insert({
      share_id: share.id, visit_id: visitId, viewer_name: name, viewer_email: email || null,
      agreement_text: NDA_TEXT, ip_address: ip, user_agent: ua,
    });
    if (error) throw error;
  }

  const claims: Claims = {
    s: share.id, v: visitId, n: name || undefined, e: email || undefined,
    pv: passwordVersion(share), nda: share.requires_nda, exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_S,
  };

  if (!isBot) {
    const base = { share_id: share.id, visit_id: visitId, viewer_name: name || null, viewer_email: email || null, user_agent: ua };
    if (share.requires_nda) await logEvent(admin, { ...base, event: "nda_accept" });
    await logEvent(admin, { ...base, event: "room_open" });
    const { error } = await admin.rpc("dataroom_count_visit", { p_share_id: share.id });
    if (error) console.error("[dataroom] count:", error.message);
  }

  return json({ viewer_token: await signClaims(claims), room: await roomPayload(admin, share, claims) });
}

async function room(admin: SupabaseClient, body: Record<string, unknown>) {
  const share = await loadShare(admin, body.token);
  if (share instanceof Response) return share;
  const c = await claimsFor(share, body.viewer_token);
  if (c instanceof Response) return c;
  return json({ room: await roomPayload(admin, share, c) });
}

async function file(admin: SupabaseClient, req: Request, body: Record<string, unknown>, isBot: boolean) {
  const share = await loadShare(admin, body.token);
  if (share instanceof Response) return share;
  const c = await claimsFor(share, body.viewer_token);
  if (c instanceof Response) return c;
  if (typeof body.file_id !== "string" || !/^[0-9a-f-]{36}$/i.test(body.file_id)) {
    return err("Document not found.", "not_found", 404);
  }
  const { data } = await admin.from("vault_files").select(FILE_COLS)
    .eq("id", body.file_id).eq("user_id", share.user_id).maybeSingle();
  const f = data as VaultFile | null;
  if (!f || !isVisible(share, f)) return err("Document not found.", "not_found", 404);

  const download = body.download === true;
  if (download && !share.allow_download) return err("The founder hasn't allowed downloads.", "download_blocked", 403);
  const preview = previewKind(f.file_type);
  if (!download && !preview) {
    return err("This file type can't be previewed yet.", share.allow_download ? "download_only" : "no_preview", 415);
  }

  const ttl = !download && preview === "video" ? VIDEO_URL_TTL_S : SIGNED_URL_TTL_S;
  const { data: signed, error } = await admin.storage.from("vault")
    .createSignedUrl(f.storage_path, ttl, download ? { download: f.filename } : undefined);
  if (error || !signed?.signedUrl) {
    console.error("[dataroom] sign:", error?.message);
    return err("This document is unavailable right now.", "unavailable", 503);
  }
  if (!isBot) {
    await logEvent(admin, {
      share_id: share.id, visit_id: c.v, file_id: f.id, files_viewed: [f.id],
      viewer_name: c.n || null, viewer_email: c.e || null,
      user_agent: clean(req.headers.get("user-agent"), 400) || null,
      event: download ? "download" : "file_view",
    });
  }
  return json({ url: signed.signedUrl, preview, file_type: f.file_type, expires_in: ttl });
}

async function leave(admin: SupabaseClient, body: Record<string, unknown>) {
  const share = await loadShare(admin, body.token);
  if (share instanceof Response) return share;
  const c = await claimsFor(share, body.viewer_token);
  if (c instanceof Response) return c;
  const seconds = Math.max(0, Math.min(6 * 3600, Math.round(Number(body.seconds) || 0)));
  await admin.from("dataroom_views").update({ duration_seconds: seconds })
    .eq("share_id", share.id).eq("visit_id", c.v).eq("event", "room_open");
  return json({ ok: true });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return err("Method not allowed", "bad_request", 405);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const isBot = BOT_UA.test(req.headers.get("user-agent") ?? "");
  try {
    const raw = await req.text();
    if (raw.length > 8192) return err("Request too large", "bad_request", 413);
    const body = (raw ? JSON.parse(raw) : {}) as Record<string, unknown>;
    switch (body.action) {
      case "open": return await open(admin, body);
      case "access": return await access(admin, req, body, isBot);
      case "room": return await room(admin, body);
      case "file": return await file(admin, req, body, isBot);
      case "leave": return await leave(admin, body);
      default: return err("Unknown action", "bad_request", 400);
    }
  } catch (e) {
    if (e instanceof SyntaxError) return err("Invalid request", "bad_request", 400);
    console.error("[dataroom]", e);
    return err("The data room is having trouble right now. Try again in a moment.", "unavailable", 500);
  }
});
