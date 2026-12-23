// ── gee: the API behind the MyGee browser extension ───────────────────────────
// Base URL: <SUPABASE_URL>/functions/v1/gee/v1/...   (verify_jwt = false: checked here)
//
// Every request:
//   1. Bearer token → supabase.auth.getUser (the Auth server verifies it)
//   2. X-Gee-Session → an extension sign-in of this user, not revoked, bound to the
//      token's own Auth session (only POST /v1/auth/session may omit it)
//   3. gee_account_state → suspended / no package / expired / no MyGee / uses left
//   4. the route's access level (open | premium | metered) decides; see entitlement.ts
//   5. rate limits; then the handler, whose queries are all scoped to the user
// Errors: { error, code, request_id }. Every response carries x-request-id.
// Full reference: docs/G_API_REFERENCE.md, live spec: GET /v1/openapi.json.

import { serve } from "../_shared/trace.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { accountState, type Access, decide, type DbAccountState } from "../_shared/gee/entitlement.ts";
import { allow, daily } from "../_shared/rate-limit.ts";
import { logError } from "../_shared/error-log.ts";
import { nairobiDay } from "../_shared/tz.ts";
import { ApiError, clientVersion, compareVersions, CORS, type Ctx, json, Reply, versionInfo } from "./http.ts";
import * as H from "./handlers.ts";
import { openapi } from "./openapi.ts";
import { withCors } from "../_shared/cors.ts";
import { UPLOAD_MAX_BYTES } from "../_shared/gee/file-text.ts";

import { setAiAgent } from "../_shared/ai-usage.ts";
setAiAgent("gee");
type Handler = (ctx: Ctx) => unknown | Promise<unknown>;
export interface Route { method: string; path: string; re: RegExp; access: Access; handler: Handler; summary: string; body?: string; noSession?: boolean; ai?: boolean; upload?: boolean }

const ID = "([0-9a-fA-F-]{36})";
const r = (method: string, path: string, access: Access, handler: Handler, summary: string, extra: Partial<Route> = {}): Route => ({
  method, path, access, handler, summary,
  re: new RegExp(`^${path.replace(/\{[a-z_]+\}/g, ID)}/?$`), ...extra,
});

export const ROUTES: Route[] = [
  r("POST", "/v1/auth/session", "open", H.registerSession, "Register this extension sign-in (after Supabase Auth sign-in)", { noSession: true, body: "RegisterSession" }),
  r("GET", "/v1/auth/me", "open", H.me, "Who is signed in, and their MyGee access"),
  r("GET", "/v1/auth/status", "open", H.status, "Account state only"),
  r("POST", "/v1/auth/logout", "open", H.logout, "End this extension sign-in and its Supabase session"),
  r("GET", "/v1/auth/sessions", "open", H.listSessions, "Extension sign-ins on this account"),
  r("POST", "/v1/auth/sessions/{id}/revoke", "open", H.revokeSession, "End one extension sign-in"),

  r("POST", "/v1/client/error", "open", H.clientError, "Report an error from the extension (codes and ids only, never page text)", { body: "ClientErrorBody" }),
  r("POST", "/v1/client/event", "open", H.clientEvent, "Record a product event from the extension (allowed names only)", { body: "ClientEventBody" }),

  r("GET", "/v1/entitlements", "open", H.entitlements, "MyGee access from the founder's VenturePrep package"),
  r("GET", "/v1/subscription/status", "open", H.entitlements, "Same as /v1/entitlements"),
  r("POST", "/v1/subscription/portal", "open", H.portal, "Where to buy or renew a package (VenturePrep packages page)"),

  r("POST", "/v1/page/analyse", "premium", H.pageAnalyse, "Classify a page: opportunity, application form, both or neither (no AI)", { body: "PageBody" }),
  r("POST", "/v1/page/funder", "open", H.pageFunder, "Where inserted text goes, and whether VenturePrep knows that funder (no AI)", { body: "FunderBody" }),
  r("POST", "/v1/page/extract", "premium", H.pageExtract, "Deadline, amounts, document requirements, form summary (no AI)", { body: "PageBody" }),

  r("POST", "/v1/opportunities/analyse", "metered", H.analyseOpportunity, "Read an opportunity and assess it against the Vault (1 MyGee use)", { body: "AnalyseBody", ai: true }),
  r("GET", "/v1/opportunities", "open", H.listOpportunities, "Opportunities analysed (paged)"),
  r("GET", "/v1/opportunities/{id}", "open", H.getOpportunity, "One opportunity with its latest assessment"),

  r("POST", "/v1/applications/detect", "premium", H.detect, "Application questions on a page, with limits and Vault readiness", { body: "DetectBody" }),
  r("POST", "/v1/applications/generate-answer", "metered", H.generateAnswer, "Write one answer from the Vault (1 MyGee use; reusing a saved answer is free)", { body: "GenerateBody", ai: true }),
  r("POST", "/v1/applications/suggest", "premium", H.suggest, "What MyGee can offer for one field right away (a Vault fact or a saved answer; no AI, no use)", { body: "SuggestBody" }),
  r("POST", "/v1/applications/validate-answer", "premium", H.validateAnswer, "Exact counts, limits and Vault consistency of any answer", { body: "ValidateBody" }),
  r("POST", "/v1/applications/insert-log", "open", H.insertLog, "Record that the founder inserted an answer (never submits)", { body: "InsertLogBody" }),
  r("POST", "/v1/answers/feedback", "open", H.answerFeedback, "What the founder thinks of MyGee's answers; reasons and note become standing wishes", { body: "AnswerFeedbackBody" }),
  r("GET", "/v1/answers/wishes", "open", H.getWishes, "The founder's standing wishes for every answer"),
  r("PUT", "/v1/answers/wishes", "open", H.putWishes, "Change the standing wishes (empty clears them)", { body: "WishesBody" }),
  r("GET", "/v1/applications/history", "open", H.applicationHistory, "Applications (paged; ?status=)"),
  r("GET", "/v1/applications/{id}", "open", H.getApplication, "One application with questions and answers"),

  r("POST", "/v1/memory/save-answer", "premium", H.saveMemory, "Save an answer the founder approved", { body: "SaveMemoryBody" }),
  r("GET", "/v1/memory/search", "open", H.searchMemory, "Saved answers (?q= ranks by similarity)"),
  r("PUT", "/v1/memory/{id}", "open", H.updateMemory, "Edit a saved answer", { body: "UpdateMemoryBody" }),
  r("DELETE", "/v1/memory/{id}", "open", H.deleteMemory, "Delete a saved answer"),

  r("POST", "/v1/documents/analyse-requirements", "premium", H.analyseRequirements, "Documents a page or opportunity asks for", { body: "RequirementsBody" }),
  r("POST", "/v1/documents/recommend", "premium", H.recommendDocs, "Match requirements to Vault documents (available, outdated, expired, missing)", { body: "RecommendBody" }),
  r("GET", "/v1/documents/availability", "open", H.documentAvailability, "The founder's Vault documents, classified"),

  r("POST", "/v1/data-rooms", "premium", H.createRoom, "Create a Founder Vault data room", { body: "CreateRoomBody" }),
  r("GET", "/v1/data-rooms", "open", H.listRooms, "Data rooms (paged)"),
  r("GET", "/v1/data-rooms/{id}", "open", H.getRoom, "A room: documents, links, link states"),
  r("POST", "/v1/data-rooms/{id}/documents", "premium", H.addRoomDocs, "Add Vault documents to a room", { body: "AddDocsBody" }),
  r("POST", "/v1/data-rooms/{id}/share", "premium", H.shareRoom, "Create a link (founder must confirm; expiry required)", { body: "ShareBody" }),
  r("POST", "/v1/data-rooms/{id}/revoke", "open", H.revokeRoom, "Turn a room's links off (always allowed)", { body: "RevokeBody" }),

  r("POST", "/v1/tracking", "premium", H.createTracking, "Track an application", { body: "CreateTrackingBody" }),
  r("GET", "/v1/tracking", "open", H.listTracking, "Tracked applications (paged; ?status=)"),
  r("GET", "/v1/tracking/{id}", "open", H.getTracking, "One tracked application"),
  r("PATCH", "/v1/tracking/{id}", "open", H.patchTracking, "Change status, deadline, notes, documents; submission needs founder confirmation", { body: "PatchTrackingBody" }),
  r("DELETE", "/v1/tracking/{id}", "open", H.deleteTracking, "Delete a tracked application"),

  r("GET", "/v1/usage", "open", H.usageSummary, "Uses left and the last 30 days"),
  r("GET", "/v1/usage/history", "open", H.usageHistory, "MyGee calls (paged)"),

  r("POST", "/v1/vault/upload", "premium", H.uploadVaultFile, "Add a pitch deck, financial model or cap table to the Founder Vault and read it (multipart: file, slot, replace_id; no use)", { upload: true }),
  r("GET", "/v1/vault/files", "open", H.vaultFiles, "The founder's pitch deck, financial model and cap table, with what MyGee read from each"),
  r("POST", "/v1/vault/read", "premium", H.readVault, "Read the founder's deck, plan or financial model into facts (no use; once per file version)"),
  r("GET", "/v1/vault/facts", "open", H.listFacts, "Vault facts with provenance, conflicts and outdated flags"),
  r("POST", "/v1/vault/facts", "premium", H.addFact, "Add a fact the founder supplies (dated, unverified)", { body: "FactBody" }),
  r("GET", "/v1/team", "open", H.teamView, "Your MyGee team: members you invited, or the founder whose Vault you write from"),
  r("POST", "/v1/team/invite", "premium", H.teamInvite, "Invite a co-founder: a one-time code, valid 7 days", { body: "TeamInviteBody" }),
  r("POST", "/v1/team/join", "open", H.teamJoin, "Join a founder's MyGee team with their code", { body: "TeamJoinBody" }),
  r("POST", "/v1/team/{id}/remove", "open", H.teamRemove, "Remove a member, cancel an invite, or leave a team"),
  r("POST", "/v1/investor/at-page", "premium", H.investorAtPage, "Is this page a fund in VenturePrep's records? Focus, cheque, deal team, fit", { body: "InvestorAtPageBody" }),
  r("POST", "/v1/investor/outreach", "metered", H.investorOutreach, "Draft a first email to this fund from the Vault (1 MyGee use)", { body: "OutreachBody", ai: true }),
  r("POST", "/v1/investor/track", "premium", H.investorTrack, "Add this fund to the Investor tracker", { body: "InvestorTrackBody" }),
  r("POST", "/v1/capture/read", "premium", H.captureRead, "Circle with MyGee: what the founder circled on a page (person, fund, funding call), checked against the text, and whether it's an investor in VenturePrep's records", { body: "CaptureReadBody", ai: true }),
  r("POST", "/v1/capture/track", "premium", H.captureTrack, "Add a circled person or fund to the Investor tracker", { body: "CaptureTrackBody" }),
  r("POST", "/v1/explain", "premium", H.explain, "Ask MyGee about this: selected text in plain words, and what it means for the founder's startup", { body: "ExplainBody", ai: true }),
  r("POST", "/v1/voice/transcribe", "premium", H.transcribe, "Say it: the founder's spoken answer as text (multipart: file, language; not stored; no use)", { upload: true, ai: true }),
  r("DELETE", "/v1/vault/facts/{id}", "open", H.deleteFact, "Delete a fact the founder added"),
];

const PER_MINUTE = Number(Deno.env.get("GEE_RATE_PER_MINUTE") ?? 60);
const AI_PER_HOUR = 60;
const AI_PER_DAY = 300;

function requestId(req: Request) {
  const given = req.headers.get("x-request-id") ?? "";
  return /^[A-Za-z0-9._-]{8,64}$/.test(given) ? given : crypto.randomUUID();
}

function claims(jwt: string): Record<string, unknown> {
  try {
    const part = jwt.split(".")[1] ?? "";
    return JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=")));
  } catch { return {}; }
}

async function route(req: Request): Promise<Response> {
  const rid = requestId(req);
  const t0 = Date.now();
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...CORS, "x-request-id": rid } });
  const url = new URL(req.url);
  const path = url.pathname.replace(/^.*?\/gee(?=\/|$)/, "") || "/";
  let routeName = "unknown";
  let uid: string | null = null;
  try {
    if (req.method === "GET" && (path === "/v1/openapi.json" || path === "/v1")) return json(openapi(ROUTES), 200, rid);
    if (req.method === "GET" && path === "/v1/health") return json({ ok: true }, 200, rid);
    const candidates = ROUTES.filter((x) => x.re.test(path));
    if (!candidates.length) throw new ApiError(404, "no_route", "This version of MyGee needs a newer server. It will work once VenturePrep's update is live.");
    const route = candidates.find((x) => x.method === req.method);
    if (!route) throw new ApiError(405, "method_not_allowed", `Use ${candidates.map((x) => x.method).join(" or ")}.`);
    routeName = `${route.method} ${route.path}`;

    // 0. an extension older than the server supports (a known bug, an API change) is asked to update;
    //    signing out and error reports always work
    const ver = clientVersion(req.headers.get("x-client-info"));
    const min = versionInfo().min_version;
    if (ver && min && compareVersions(ver, min) < 0 && !["/v1/auth/logout", "/v1/client/error"].includes(route.path)) {
      throw new ApiError(426, "update_required", "Please update MyGee: this version is too old for VenturePrep's server. Chrome updates extensions by itself within a few hours, or update it now in chrome://extensions.", versionInfo());
    }

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!SUPABASE_URL || !SERVICE) throw new ApiError(500, "misconfigured", "MyGee isn't set up on the server yet.");
    const admin = createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

    // 1. who
    const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    if (!jwt || jwt.split(".").length !== 3) throw new ApiError(401, "auth_required", "Sign in to VenturePrep to use MyGee.");
    const { data: u, error: ue } = await admin.auth.getUser(jwt);
    if (ue || !u?.user) throw new ApiError(401, "session_expired", "Your sign-in has expired. Sign in again.");
    uid = u.user.id;
    const c = claims(jwt);
    const authSessionId = typeof c.session_id === "string" ? c.session_id : null;

    // 2. which extension sign-in
    let session = null;
    if (!route.noSession) {
      const sid = req.headers.get("x-gee-session") ?? "";
      if (!/^[0-9a-f-]{36}$/i.test(sid)) throw new ApiError(401, "session_required", "Sign in to MyGee again.");
      const { data: s, error: se } = await admin.from("gee_sessions").select("*").eq("id", sid).eq("user_id", uid).maybeSingle();
      if (se) throw se;
      if (!s) throw new ApiError(401, "session_required", "Sign in to MyGee again.");
      if (s.revoked_at) throw new ApiError(401, "session_revoked", "This MyGee sign-in was ended. Sign in again.");
      if (authSessionId && s.auth_session_id !== authSessionId) throw new ApiError(401, "session_mismatch", "Sign in to MyGee again.");
      session = s;
      if (Date.now() - Date.parse(s.last_seen_at) > 5 * 60_000) await admin.from("gee_sessions").update({ last_seen_at: new Date().toISOString() }).eq("id", s.id);
    }

    // 3–4. may they
    const { data: st, error: ste } = await admin.rpc("gee_account_state", { _user: uid });
    if (ste) throw ste;
    const db = st as DbAccountState;
    const state = accountState(db);
    const d = decide(state, route.access);
    if (!d.allowed) {
      if (state === "suspended" && session && !session.revoked_at) {
        await admin.from("gee_sessions").update({ revoked_at: new Date().toISOString(), revoked_reason: "suspended" }).eq("user_id", uid).is("revoked_at", null);
      }
      throw new ApiError(d.status, d.code!, d.message!, { account_state: state, manage_url: `${(Deno.env.get("SITE_URL") ?? "https://ventureprepservices.com").replace(/\/+$/, "")}/credits?need=gee` });
    }

    // 5. how often (signing out always works: ending a session must never be refused; error
    // and event reports have their own hourly limits and must never use up the founder's minute)
    const signingOut = route.method === "POST" && route.path === "/v1/auth/logout";
    const report = route.method === "POST" && route.path.startsWith("/v1/client/");
    if (!signingOut && !report && !(await allow(admin, { key: `min:gee:${uid}`, limit: PER_MINUTE, windowS: 60 }))) throw new ApiError(429, "rate_limited", "Too many requests. Wait a minute.");
    if (route.ai && !(await allow(admin, { key: `hour:gee-ai:${uid}`, limit: AI_PER_HOUR, windowS: 3600 }, daily("gee-ai", uid, AI_PER_DAY)))) {
      throw new ApiError(429, "rate_limited", "You've reached MyGee's hourly or daily writing limit. Try again later.");
    }

    let body: unknown = undefined;
    if (route.upload) {
      // a file: multipart only, size known up front (the handler checks type and content)
      const type = req.headers.get("content-type") ?? "";
      const size = Number(req.headers.get("content-length") ?? NaN);
      if (!/^multipart\/form-data;/i.test(type)) throw new ApiError(415, "multipart_required", "Send the file as multipart/form-data.");
      if (!Number.isFinite(size) || size > UPLOAD_MAX_BYTES + 64 * 1024) throw new ApiError(413, "too_large", "Files can be up to 20 MB here. Add bigger files on the VenturePrep website.");
      try { body = await req.formData(); } catch { throw new ApiError(400, "invalid_upload", "The file didn't arrive whole. Try again."); }
    } else if (["POST", "PUT", "PATCH"].includes(req.method)) {
      const raw = await req.text();
      if (raw.length > 400_000) throw new ApiError(413, "too_large", "That page is too large for MyGee to read.");
      try { body = raw ? JSON.parse(raw) : {}; } catch { throw new ApiError(400, "invalid_json", "The request body isn't valid JSON."); }
    }
    // a team member writes from the team owner's Vault (read-only), with their own uses
    const { data: tm } = await admin.from("gee_team").select("owner_id").eq("member_id", uid).not("accepted_at", "is", null).is("revoked_at", null).maybeSingle();
    let team: Ctx["team"] = null;
    if (tm?.owner_id) {
      const { data: op } = await admin.from("profiles").select("full_name").eq("id", tm.owner_id).maybeSingle();
      team = { owner_id: tm.owner_id, owner_name: op?.full_name ?? null };
    }
    const ctx: Ctx = { req, rid, admin, uid, vaultUid: team?.owner_id ?? uid, team, email: u.user.email ?? null, jwt, authSessionId, session, db, state, params: path.match(route.re)!.slice(1), query: url.searchParams, body, today: nairobiDay() };
    const out = await route.handler(ctx);
    const res = out instanceof Reply ? out : new Reply(200, out);
    console.log(JSON.stringify({ rid, route: routeName, uid, status: res.status, ms: Date.now() - t0 }));
    return json(res.body, res.status, rid);
  } catch (e) {
    if (e instanceof ApiError) {
      console.log(JSON.stringify({ rid, route: routeName, uid, status: e.status, code: e.code, ms: Date.now() - t0 }));
      return json({ error: e.message, code: e.code, request_id: rid, ...(e.extra ?? {}) }, e.status, rid);
    }
    const msg = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
    console.error(JSON.stringify({ rid, route: routeName, uid, status: 500, err: msg.slice(0, 300) }));
    await logError("gee", `${routeName}: ${msg.slice(0, 300)}`, { rid }, uid);
    return json({ error: "Something went wrong on our side. Try again in a moment.", code: "server_error", request_id: rid }, 500, rid);
  }
}

/** The function as served: routes, with the origin rule (_shared/cors.ts) on every response. */
export const handle = withCors(route);

if (import.meta.main) serve(handle);
