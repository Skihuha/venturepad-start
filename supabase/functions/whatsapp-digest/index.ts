// ── whatsapp-digest: teaser posts for the VenturePrep WhatsApp channel ───────
// Scheduled (Bearer CRON_SECRET), Mon/Wed/Fri:
//   compose → drafts today's post (1–2 funding calls / events + "see more" link). Once per slot.
//   send    → if auto-send is on and a gateway is set up: re-checks every item (still open,
//             deadline ≥ 3 days, link answers), swaps out any that fail, then posts.
//             Otherwise emails the admins that the post is ready to copy (route C).
// Admins (signed in, admin role):
//   state · compose_now · update {id, body} · skip {id} · mark_posted {id} · retry {id}
//   send_now {id} · settings {autosend?, paused?}
// Gateway (route A) — an unofficial WhatsApp API provider (e.g. Whapi.Cloud) connected to a
// SEPARATE number that is an admin of the channel (never the owner's number):
//   WA_GATEWAY_TOKEN, WA_CHANNEL_ID (…@newsletter), optional WA_GATEWAY_URL.
import { serviceKey as getServiceKey, anonKey as getAnonKey } from "../_shared/keys.ts";
import { serve } from "../_shared/trace.ts";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { authenticateScheduledRequest } from "../_shared/cron-secret.ts";
import { sendLogged } from "../_shared/mailer.ts";
import { isAdminSession } from "../_shared/admin-check.ts";
import { withErrorCode } from "../_shared/respond.ts";
import {
  daysBetween, type Ev, eventDay, eligibleEvents, eligibleOpps, nairobiDay, type Opp, pick, postText, rankOpps, slotFor, weekLink,
} from "../_shared/wa-digest.ts";

import { setAiAgent } from "../_shared/ai-usage.ts";
import { safeFetch } from "../_shared/safe-fetch.ts";
setAiAgent("whatsapp-digest");
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(withErrorCode(body, status)), { status, headers: { ...CORS, "Content-Type": "application/json" } });
class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }

const SITE = () => (Deno.env.get("SITE_URL") || "https://ventureprep.app").replace(/\/+$/, "");
const OPP_COLS = "id, title, organization, type, amount_display, countries, deadline, is_rolling, application_url, last_link_status, created_at, status";
const EV_COLS = "id, title, starts_at, event_date, venue, location, is_virtual, country, price_display, link, organizer, is_active";

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, getServiceKey(), { auth: { persistSession: false } });
  const body = await req.json().catch(() => ({}));
  try {
    // Scheduled calls.
    if (body.action === "compose" || body.action === "send") {
      const denied = authenticateScheduledRequest(req);
      if (denied) return denied;
      if (body.action === "compose") return json(await composeToday(admin));
      return json(await sendToday(admin));
    }
    // Admin calls.
    const userClient = createClient(url, getAnonKey(), { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: "Sign in first" }, 401);
    if (!(await isAdminSession(admin, user.id, req.headers.get("Authorization")))) return json({ error: "Admins only" }, 403);
    switch (body.action) {
      case "state": return json(await state(admin));
      case "compose_now": return json(await composeNow(admin));
      case "update": return json(await updateBody(admin, user.id, body));
      case "skip": return json(await setStatus(admin, user.id, body.id, "skipped"));
      case "mark_posted": return json(await setStatus(admin, user.id, body.id, "posted_manually"));
      case "retry": return json(await retry(admin, body.id));
      case "send_now": return json(await sendPost(admin, String(body.id ?? ""), true));
      case "settings": return json(await saveSettings(admin, user.id, body));
      default: return json({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error("whatsapp-digest", e);
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});

// ── Gateway ────────────────────────────────────────────────────────────────
const gateway = () => {
  const token = Deno.env.get("WA_GATEWAY_TOKEN") ?? "";
  const channel = Deno.env.get("WA_CHANNEL_ID") ?? "";
  const base = (Deno.env.get("WA_GATEWAY_URL") || "https://gate.whapi.cloud").replace(/\/+$/, "");
  return { ready: !!token && /@newsletter$/.test(channel), token, channel, base };
};

async function gatewayPost(text: string): Promise<string> {
  const g = gateway();
  if (!g.ready) throw new HttpError(409, "The WhatsApp gateway isn't set up yet (WA_GATEWAY_TOKEN and WA_CHANNEL_ID).");
  const res = await fetch(`${g.base}/messages/text`, {
    method: "POST", signal: AbortSignal.timeout(20_000),
    headers: { Authorization: `Bearer ${g.token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ to: g.channel, body: text }),
  });
  const b = await res.json().catch(() => ({}));
  if (!res.ok || b?.sent === false) throw new Error(`gateway ${res.status}: ${JSON.stringify(b).slice(0, 300)}`);
  return String(b?.message?.id ?? b?.id ?? b?.messages?.[0]?.id ?? "");
}

// ── Compose ────────────────────────────────────────────────────────────────
async function postedIds(admin: SupabaseClient): Promise<Set<string>> {
  const since = new Date(Date.now() - 120 * 86400_000).toISOString();
  const { data } = await admin.from("whatsapp_posts").select("items, status").gt("created_at", since).neq("status", "skipped");
  return new Set((data ?? []).flatMap((p: { items: { id: string }[] }) => p.items.map((i) => i.id)));
}

async function candidates(admin: SupabaseClient, today: string, exclude: Set<string>) {
  const [o, e] = await Promise.all([
    admin.from("opportunities").select(OPP_COLS).eq("status", "open").limit(500),
    admin.from("networking_events").select(EV_COLS).eq("is_active", true).limit(500),
  ]);
  const allOpps = (o.data ?? []) as Opp[];
  const allEvs = (e.data ?? []) as Ev[];
  return {
    opps: rankOpps(eligibleOpps(allOpps, today, exclude), today),
    events: eligibleEvents(allEvs, today, exclude),
    // For "N more this week": everything still worth applying to / attending, posted or not.
    openOpps: eligibleOpps(allOpps, today, new Set(), 2).length,
    soonEvents: allEvs.filter((x) => { const d = eventDay(x); return !!d && daysBetween(today, d) >= 0 && daysBetween(today, d) <= 14; }).length,
  };
}

async function build(admin: SupabaseClient, slot: { slot: string; kind: "weekly" | "single"; prefer: "opp" | "event" }, today: string, exclude: Set<string>, id: string) {
  const c = await candidates(admin, today, exclude);
  const p = pick(slot.kind, slot.prefer, c.opps, c.events);
  if (!p.opps.length && !p.events.length) return null;
  const text = postText(p, weekLink(SITE(), id), { opps: c.openOpps - p.opps.length, events: c.soonEvents - p.events.length }, slot.kind);
  const items = [...p.opps.map((x) => ({ kind: "opportunity", id: x.id, title: x.title })), ...p.events.map((x) => ({ kind: "event", id: x.id, title: x.title }))];
  return { text, items };
}

async function composeFor(admin: SupabaseClient, slot: { slot: string; kind: "weekly" | "single"; prefer: "opp" | "event" }, today: string) {
  const { data: existing } = await admin.from("whatsapp_posts").select("*").eq("slot", slot.slot).maybeSingle();
  if (existing) return { post: existing, created: false };
  const id = crypto.randomUUID();
  const b = await build(admin, slot, today, await postedIds(admin), id);
  if (!b) return { post: null, created: false, reason: "Nothing new to post: no open funding calls or upcoming events that haven't been posted." };
  const { data, error } = await admin.from("whatsapp_posts").insert({ id, slot: slot.slot, kind: slot.kind, items: b.items, body: b.text }).select("*").single();
  if (error) {
    if (error.code === "23505") return { post: (await admin.from("whatsapp_posts").select("*").eq("slot", slot.slot).single()).data, created: false };
    throw new Error(`insert post: ${error.message}`);
  }
  return { post: data, created: true };
}

async function composeToday(admin: SupabaseClient) {
  const today = nairobiDay();
  const slot = slotFor(today);
  if (!slot) return { ok: true, note: "No post on this day." };
  return composeFor(admin, slot, today);
}

/** Admin: draft now — today's slot if it's a posting day, otherwise an extra one-off. */
async function composeNow(admin: SupabaseClient) {
  const today = nairobiDay();
  const slot = slotFor(today) ?? { slot: `${today}-extra`, kind: "single" as const, prefer: "opp" as const };
  const r = await composeFor(admin, slot, today);
  if (!r.post && r.reason) throw new HttpError(404, r.reason);
  return r;
}

// ── Send ───────────────────────────────────────────────────────────────────
async function linkAnswers(u: string | null): Promise<boolean> {
  if (!u) return false;
  try {
    const res = await safeFetch(u, { method: "GET", signal: AbortSignal.timeout(10_000), headers: { "User-Agent": "Mozilla/5.0 (compatible; VenturePrepBot/1.0)" } });
    await res.body?.cancel();
    return res.status < 400 || [401, 403, 405, 429, 503].includes(res.status);
  } catch { return false; }
}

/** Every item still worth posting right now? Returns ids that are not. */
async function staleItems(admin: SupabaseClient, items: { kind: string; id: string }[], today: string): Promise<string[]> {
  const bad: string[] = [];
  for (const it of items) {
    if (it.kind === "opportunity") {
      const { data: o } = await admin.from("opportunities").select(OPP_COLS).eq("id", it.id).maybeSingle();
      const ok = !!o && o.status === "open" && (o.deadline ? daysBetween(today, o.deadline) >= 3 : !!o.is_rolling) && await linkAnswers(o.application_url);
      if (!ok) bad.push(it.id);
    } else {
      const { data: e } = await admin.from("networking_events").select(EV_COLS).eq("id", it.id).maybeSingle();
      const d = e ? eventDay(e as Ev) : null;
      const ok = !!e && e.is_active && !!d && daysBetween(today, d) >= 1 && await linkAnswers(e.link);
      if (!ok) bad.push(it.id);
    }
  }
  return bad;
}

async function sendPost(admin: SupabaseClient, id: string, byAdmin: boolean) {
  const { data: post } = await admin.from("whatsapp_posts").select("*").eq("id", id).maybeSingle();
  if (!post) throw new HttpError(404, "Post not found.");
  if (post.status !== "draft") throw new HttpError(409, `This post is already ${post.status.replace("_", " ")}.`);
  if (!gateway().ready) throw new HttpError(409, "The WhatsApp gateway isn't set up yet — copy the post into the channel instead.");
  const today = nairobiDay();

  // Re-check just before posting; swap out anything that closed or broke.
  const bad = await staleItems(admin, post.items, today);
  let body = post.body as string, items = post.items;
  if (bad.length) {
    const slot = slotFor(today) ?? { slot: post.slot, kind: post.kind, prefer: "opp" as const };
    const exclude = await postedIds(admin);
    bad.forEach((b) => exclude.add(b));
    post.items.filter((i: { id: string }) => !bad.includes(i.id)).forEach((i: { id: string }) => exclude.delete(i.id));
    const b = await build(admin, { ...slot, kind: post.kind }, today, exclude, post.id);
    if (!b) {
      await admin.from("whatsapp_posts").update({ status: "skipped", error: "Items closed or links broke; nothing to replace them.", updated_at: new Date().toISOString() }).eq("id", id);
      return { ok: false, skipped: true, reason: "Items closed or links broke; nothing left to post." };
    }
    body = b.text; items = b.items;
  }

  // Claim it so a second caller can't post twice.
  const { data: claimed } = await admin.from("whatsapp_posts").update({ route: "gateway", body, items, updated_at: new Date().toISOString() })
    .eq("id", id).eq("status", "draft").is("route", null).select("id").maybeSingle();
  if (!claimed) throw new HttpError(409, "This post is already being sent.");
  try {
    const pid = await gatewayPost(body);
    await admin.from("whatsapp_posts").update({ status: "sent", sent_at: new Date().toISOString(), provider_id: pid, error: null, updated_at: new Date().toISOString() }).eq("id", id);
    return { ok: true, replaced: bad.length, by: byAdmin ? "admin" : "schedule" };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await admin.from("whatsapp_posts").update({ status: "failed", error: msg.slice(0, 500), updated_at: new Date().toISOString() }).eq("id", id);
    await tellAdmins(admin, "WhatsApp post failed to send", `Today's post could not be sent automatically:\n${msg}\n\nOpen Admin → WhatsApp to copy it into the channel or retry.`);
    throw new HttpError(502, `The gateway refused the post: ${msg.slice(0, 200)}`);
  }
}

async function sendToday(admin: SupabaseClient) {
  const { data: s } = await admin.from("whatsapp_settings").select("*").maybeSingle();
  if (s?.paused) return { ok: true, note: "Paused." };
  const c = await composeToday(admin);
  const post = "post" in c ? c.post : null;
  if (!post || post.status !== "draft") return { ok: true, note: post ? `Already ${post.status}.` : ("reason" in c && c.reason) || ("note" in c && c.note) || "Nothing to post." };
  if (s?.autosend && gateway().ready) return sendPost(admin, post.id, false);
  await tellAdmins(admin, "Today's WhatsApp post is ready", `Copy this into the channel (${s?.channel_url ?? ""}), then mark it posted in Admin → WhatsApp:\n\n${post.body}`);
  return { ok: true, note: "Ready for an admin to post." };
}

async function tellAdmins(admin: SupabaseClient, subject: string, text: string) {
  try {
    const { data: roles } = await admin.from("user_roles").select("user_id").eq("role", "admin");
    for (const r of roles ?? []) {
      const { data } = await admin.auth.admin.getUserById(r.user_id);
      const to = data?.user?.email;
      if (!to) continue;
      const html = `<pre style="font:14px/1.5 -apple-system,Segoe UI,sans-serif;white-space:pre-wrap">${text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!))}</pre>`;
      await sendLogged(admin, { to, userId: r.user_id, template: "admin_whatsapp", category: "essential", email: { subject, text, html } });
    }
  } catch (e) { console.warn("whatsapp-digest tellAdmins", String(e)); }
}

// ── Admin ──────────────────────────────────────────────────────────────────
async function state(admin: SupabaseClient) {
  const [s, posts] = await Promise.all([
    admin.from("whatsapp_settings").select("autosend, paused, channel_url, updated_at").maybeSingle(),
    admin.from("whatsapp_posts").select("*").order("created_at", { ascending: false }).limit(30),
  ]);
  const today = nairobiDay();
  const slot = slotFor(today);
  return { settings: s.data, gateway_ready: gateway().ready, today, today_slot: slot?.slot ?? null, posts: posts.data ?? [] };
}

async function updateBody(admin: SupabaseClient, uid: string, b: any) {
  const text = String(b.body ?? "").trim();
  if (text.length < 20 || text.length > 3000) throw new HttpError(400, "The post should be 20–3000 characters.");
  const { data, error } = await admin.from("whatsapp_posts").update({ body: text, edited_by: uid, updated_at: new Date().toISOString() })
    .eq("id", String(b.id ?? "")).in("status", ["draft", "failed"]).select("*").maybeSingle();
  if (error || !data) throw new HttpError(409, "Only drafts can be edited.");
  return { post: data };
}

async function setStatus(admin: SupabaseClient, uid: string, id: unknown, status: "skipped" | "posted_manually") {
  const patch: Record<string, unknown> = { status, edited_by: uid, updated_at: new Date().toISOString() };
  if (status === "posted_manually") Object.assign(patch, { route: "manual", sent_at: new Date().toISOString() });
  const { data } = await admin.from("whatsapp_posts").update(patch).eq("id", String(id ?? "")).in("status", ["draft", "failed"]).select("*").maybeSingle();
  if (!data) throw new HttpError(409, "That post isn't a draft any more.");
  return { post: data };
}

async function retry(admin: SupabaseClient, id: unknown) {
  const { data } = await admin.from("whatsapp_posts").update({ status: "draft", route: null, error: null, updated_at: new Date().toISOString() })
    .eq("id", String(id ?? "")).eq("status", "failed").select("*").maybeSingle();
  if (!data) throw new HttpError(409, "Only failed posts can be retried.");
  return { post: data };
}

async function saveSettings(admin: SupabaseClient, uid: string, b: any) {
  const patch: Record<string, unknown> = { updated_by: uid, updated_at: new Date().toISOString() };
  if (typeof b.autosend === "boolean") {
    if (b.autosend && !gateway().ready) throw new HttpError(409, "Set up the gateway first (WA_GATEWAY_TOKEN and WA_CHANNEL_ID), then send one post by hand to test it.");
    patch.autosend = b.autosend;
  }
  if (typeof b.paused === "boolean") patch.paused = b.paused;
  const { data, error } = await admin.from("whatsapp_settings").update(patch).eq("id", true).select("autosend, paused, channel_url, updated_at").single();
  if (error) throw new Error(error.message);
  return { settings: data };
}
