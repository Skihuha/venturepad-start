// ── Typed client for the gee API ────────────────────────────────────────────
// Timeouts, cancellation, request ids, idempotency keys for AI calls and sharing,
// one retry for reads. The extension never decides access itself: it shows what
// the server says.
import { API_BASE, VERSION } from "./config";
import { currentSession, geeSessionId, setGeeSessionId } from "./auth";
import type * as T from "./types";
import type { AnswerFeedback, AnswerWishes, FeedbackReason } from "../shared/messages";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public extra: Record<string, unknown> = {}) { super(message); }
  get signedOut() { return [401].includes(this.status) || this.code === "account_suspended"; }
}

const SESSION_CODES = new Set(["auth_required", "session_expired", "session_required", "session_revoked", "session_mismatch", "bad_token"]);
let onSignedOut: ((reason: string) => void) | null = null;
export const whenSignedOut = (fn: (reason: string) => void) => { onSignedOut = fn; };
let onUpdateRequired: (() => void) | null = null;
export const whenUpdateRequired = (fn: () => void) => { onUpdateRequired = fn; };

interface Opts { timeoutMs?: number; signal?: AbortSignal; idempotencyKey?: string; noSession?: boolean; noReport?: boolean }

/** Dotted version compare: -1, 0, 1. */
export function compareVersions(a: string, b: string): number {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d < 0 ? -1 : 1; }
  return 0;
}

// ── Reporting what goes wrong (codes and ids only, never page text or answers) ──
let reporting = 0;
export function reportError(where: string, code: string, message = "", extra: { request_id?: string; route?: string } = {}) {
  if (reporting > 10) return; // a burst of failures is reported once per few seconds at most
  reporting++;
  setTimeout(() => { reporting = Math.max(0, reporting - 1); }, 5000);
  request("POST", "/client/error", { where: where.slice(0, 60), code: code.slice(0, 60), message: message.slice(0, 300), ...extra }, { timeoutMs: 8000, noReport: true }).catch(() => undefined);
}
/** A product event (allowed names only; the server refuses any other). */
export type ClientEvent = "gee_popup_opened" | "gee_panel_opened" | "gee_inline_opened" | "gee_funder_warning_shown" | "gee_first_open" | "gee_every_page_on" | "gee_circle"
  | "gee_installed" | "gee_welcome_done" | "gee_first_help" | "gee_first_insert" | "gee_options_shown" | "gee_option_picked" | "gee_shortcut_used" | "gee_application_filled" | "gee_feedback_shown";
export function trackEvent(name: ClientEvent, props: Record<string, string | number | boolean> = {}) {
  request("POST", "/client/event", { name, props }, { timeoutMs: 8000, noReport: true }).catch(() => undefined);
}

async function request<R>(method: string, path: string, body?: unknown, o: Opts = {}, attempt = 0): Promise<R> {
  const session = await currentSession();
  if (!session) throw new ApiError(401, "auth_required", "Sign in to use MyGee.");
  const sid = await geeSessionId();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new DOMException("timeout", "TimeoutError")), o.timeoutMs ?? 15_000);
  o.signal?.addEventListener("abort", () => ctrl.abort(o.signal!.reason));
  const headers: Record<string, string> = {
    authorization: `Bearer ${session.access_token}`,
    "x-request-id": crypto.randomUUID(), "x-client-info": `gee-extension/${VERSION}`,
  };
  const form = body instanceof FormData;
  if (!form) headers["content-type"] = "application/json";
  if (!o.noSession && sid) headers["x-gee-session"] = sid;
  if (o.idempotencyKey) headers["idempotency-key"] = o.idempotencyKey;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { method, headers, body: body === undefined ? undefined : form ? body : JSON.stringify(body), signal: ctrl.signal });
  } catch (e) {
    clearTimeout(timer);
    if (o.signal?.aborted) throw new ApiError(0, "cancelled", "Cancelled.");
    if (method === "GET" && attempt === 0) return request(method, path, body, o, 1);
    const timedOut = (e as Error)?.name === "TimeoutError" || ctrl.signal.reason?.name === "TimeoutError";
    if (!o.noReport && timedOut) reportError("api", "timeout", "", { route: `${method} ${path.split("?")[0]}` });
    throw new ApiError(0, timedOut ? "timeout" : "offline", timedOut ? "MyGee is taking too long. Try again." : "MyGee can't reach VenturePrep. Check your connection.");
  }
  clearTimeout(timer);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 503 && method === "GET" && attempt === 0) return request(method, path, body, o, 1);
    // an extension newer than the server (the update isn't live yet): say so plainly
    const message = data.code === "no_route" || (res.status === 404 && data.error === "Unknown endpoint.")
      ? "This part of MyGee isn't live on VenturePrep's server yet. It will work once the update is out." : data.error ?? "Something went wrong.";
    const err = new ApiError(res.status, data.code ?? "error", message, data);
    if (!o.noReport && res.status >= 500) reportError("api", err.code, "", { request_id: data.request_id, route: `${method} ${path.split("?")[0]}` });
    if (err.code === "update_required") onUpdateRequired?.();
    if (SESSION_CODES.has(err.code) || err.code === "account_suspended") {
      await setGeeSessionId(null);
      onSignedOut?.(err.code === "account_suspended" ? err.message : err.code === "session_revoked" ? "You were signed out of MyGee." : "Your sign-in expired. Sign in again.");
    }
    throw err;
  }
  return data as R;
}

const AI = 60_000;
export const api = {
  registerSession: () => request<{ session_id: string }>("POST", "/auth/session", { device_label: deviceLabel(), extension_version: VERSION }, { noSession: true }),
  me: () => request<T.Me>("GET", "/auth/me"),
  logout: () => request<{ ok: true }>("POST", "/auth/logout", {}),
  sessions: () => request<{ items: T.SessionRow[] }>("GET", "/auth/sessions"),
  revokeSession: (id: string) => request<{ ok: true }>("POST", `/auth/sessions/${id}/revoke`, {}),
  entitlements: () => request<T.Entitlement>("GET", "/entitlements"),
  portal: () => request<{ url: string }>("POST", "/subscription/portal", {}),
  pageAnalyse: (page: T.Snapshot, signal?: AbortSignal) => request<T.PageAnalysis>("POST", "/page/analyse", { page }, { signal }),
  analyse: (page: T.Snapshot, force: boolean, signal?: AbortSignal) => request<T.Analysis>("POST", "/opportunities/analyse", { page, force }, { timeoutMs: AI, signal, idempotencyKey: crypto.randomUUID() }),
  detect: (page: T.Snapshot, application_id?: string) => request<T.Detection>("POST", "/applications/detect", { page, application_id }, { timeoutMs: 20_000 }),
  transcribe: (audio: Blob, language?: string) => {
    const fd = new FormData();
    fd.append("file", audio, "answer.webm");
    if (language) fd.append("language", language);
    return request<{ text: string }>("POST", "/voice/transcribe", fd, { timeoutMs: 60_000 });
  },
  generate: (b: T.GenerateRequest, signal?: AbortSignal) => request<T.Generated | T.Insufficient>("POST", "/applications/generate-answer", b, { timeoutMs: AI, signal, idempotencyKey: crypto.randomUUID() }),
  suggest: (b: { question: string; help?: string; field: T.FieldLimits & { options?: string[] }; page_url?: string; top_url?: string }) => request<T.Suggestion>("POST", "/applications/suggest", b, { timeoutMs: 20_000 }),
  funder: (page_url: string, top_url?: string) => request<{ funder: import("../shared/messages").Funder | null }>("POST", "/page/funder", { page_url, top_url }),
  vaultFiles: () => request<T.VaultFiles>("GET", "/vault/files"),
  upload: (file: File, slot: T.Slot, replaceId?: string) => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("slot", slot);
    if (replaceId) fd.append("replace_id", replaceId);
    return request<T.Uploaded>("POST", "/vault/upload", fd, { timeoutMs: 120_000 });
  },
  readVault: () => request<T.VaultRead>("POST", "/vault/read", {}, { timeoutMs: AI }),
  validate: (b: { answer: string; question: string; help?: string; field: T.FieldLimits }, signal?: AbortSignal) => request<T.Validation>("POST", "/applications/validate-answer", b, { signal }),
  insertLog: (b: { answer_id?: string; application_id?: string; field_id?: string; answer_text: string; matched: boolean }) => request<{ ok: true; ask_feedback?: boolean; feedback_round?: number }>("POST", "/applications/insert-log", b),
  answerFeedback: (b: AnswerFeedback) => request<{ ok: true; wishes: AnswerWishes }>("POST", "/answers/feedback", b),
  wishes: () => request<AnswerWishes>("GET", "/answers/wishes"),
  putWishes: (b: { reasons: FeedbackReason[]; wishes: string }) => request<AnswerWishes>("PUT", "/answers/wishes", b),
  history: (page = 1, status?: string) => request<T.Paged<T.ApplicationRow>>("GET", `/applications/history?page=${page}${status ? `&status=${status}` : ""}`),
  application: (id: string) => request<T.ApplicationDetail>("GET", `/applications/${id}`),
  patchTracking: (id: string, b: Record<string, unknown>) => request<T.ApplicationRow>("PATCH", `/tracking/${id}`, b),
  deleteTracking: (id: string) => request<{ ok: true }>("DELETE", `/tracking/${id}`),
  saveMemory: (b: { question: string; answer: string; application_id?: string; answer_id?: string }) => request<{ id: string; verification_warnings: T.Warning[] }>("POST", "/memory/save-answer", b),
  searchMemory: (q: string) => request<T.Paged<T.MemoryMatch>>("GET", `/memory/search?q=${encodeURIComponent(q)}`),
  deleteMemory: (id: string) => request<{ ok: true }>("DELETE", `/memory/${id}`),
  recommend: (opportunity_id: string) => request<T.Recommendations>("POST", "/documents/recommend", { opportunity_id }),
  availability: () => request<{ items: T.ClassifiedDoc[]; total: number }>("GET", "/documents/availability"),
  createRoom: (b: { name: string; opportunity_id?: string; file_ids: string[] }) => request<{ id: string; name: string; documents_added: number; manage_url: string }>("POST", "/data-rooms", b),
  room: (id: string) => request<T.Room>("GET", `/data-rooms/${id}`),
  share: (id: string, b: { confirmed: true; expires_in_days: number; allow_download: boolean; password?: string; recipient_email?: string; label?: string }) =>
    request<T.ShareResult>("POST", `/data-rooms/${id}/share`, b, { idempotencyKey: crypto.randomUUID() }),
  revoke: (id: string, share_id?: string) => request<{ links_turned_off: number; note: string }>("POST", `/data-rooms/${id}/revoke`, { share_id }),
  facts: () => request<T.FactsView>("GET", "/vault/facts"),
  addFact: (b: { key: string; value: string; as_of?: string }) => request<{ id: string }>("POST", "/vault/facts", b),
  team: () => request<T.TeamView>("GET", "/team"),
  teamInvite: (label?: string) => request<{ id: string; code: string; expires_at: string; note: string }>("POST", "/team/invite", { label }),
  teamJoin: (code: string) => request<{ ok: true; owner: { name: string | null } }>("POST", "/team/join", { code }),
  teamRemove: (id: string) => request<{ ok: true }>("POST", `/team/${id}/remove`, {}),
  investorAtPage: (page_url: string) => request<T.InvestorAtPage>("POST", "/investor/at-page", { page_url }),
  outreach: (investor_id: string, to?: string) => request<T.Outreach>("POST", "/investor/outreach", { investor_id, to }, { timeoutMs: AI, idempotencyKey: crypto.randomUUID() }),
  trackInvestor: (investor_id: string, contact?: string) => request<{ ok: true; id: string; already: boolean }>("POST", "/investor/track", { investor_id, contact }),
  capture: (b: { text: string; links: string[]; page_url: string; page_title: string }) => request<import("../shared/messages").CaptureResult>("POST", "/capture/read", b, { timeoutMs: 30_000 }),
  captureTrack: (b: import("../shared/messages").CaptureTrack) => request<{ ok: true; id: string; already: boolean }>("POST", "/capture/track", b),
  explain: (b: { text: string; page_url: string; page_title: string; question?: string }) => request<import("../shared/messages").Explained>("POST", "/explain", b, { timeoutMs: 30_000 }),
  usage: () => request<{ entitlement: T.Entitlement; last_30_days: Record<string, { calls: number; units: number; refunded: number }>; answers?: { drafted: number; reused: number } }>("GET", "/usage"),
};

function deviceLabel() {
  const ua = navigator.userAgent;
  const os = /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : "computer";
  return `Chrome on ${os}`;
}
