// ── Investor side of shared decks / data rooms ───────────────────────────────
// Talks to the `dataroom` Edge Function, which checks every gate (email, code,
// password, NDA) on the server and hands out short-lived document URLs. Nothing
// here reads tables or storage directly.
import { supabase, supabaseUrl, supabaseAnonKey } from "@/lib/supabase";
import { functionRegionHeaders } from "@/lib/backend-config";

export interface Branding {
  accent: string | null;
  logo_url: string | null;
  welcome?: string | null;
  description?: string | null;
}

/** The welcome screen. Private links (password, NDA, verified email) get only the welcome text. */
export interface Cover {
  welcome: string;
  description: string | null;
  round: Room["round"];
  folders: Array<{ name: string; count: number; items: string[] }>;
  total_files: number | null;
  video: { embed_url: string | null; url: string | null; type: string | null } | null;
  ask_email: boolean;
}

export interface RoomGates {
  cover: Cover | null;
  startup_name: string;
  title: string;
  investor_name?: string | null;
  require_email: boolean;
  verify_email: boolean;
  restricted: boolean;
  has_password: boolean;
  requires_nda: boolean;
  nda_text: string;
  branding: Branding | null;
}

export type PreviewKind = "pages" | "pdf" | "image" | "video" | "text" | "sheet" | "link" | null;

export interface SheetMeta { name: string; rows: number; cols: number; truncated?: boolean }

export interface RoomFile {
  id: string;
  filename: string;
  display_name: string;
  description?: string | null;
  file_type: string;
  file_size: number;
  section: string;
  folder: string;
  is_featured: boolean;
  created_at: string;
  updated_at: string;
  kind: string;
  version: number;
  page_count: number;
  preview: PreviewKind;
  external_url: string | null;
  embed_url: string | null;
  sheet_meta: SheetMeta[] | null;
  preparing?: boolean;
}

export interface Kpi { label: string; value: string; change?: string }
export interface RoomUpdate { id: string; title: string; body: string; kpis: Kpi[] | null; published_at: string }

export interface Room {
  kind: "document" | "room" | "vault";
  title: string;
  startup_name: string;
  label?: string | null;
  investor_name?: string | null;
  investor_firm?: string | null;
  requires_nda: boolean;
  nda_accepted: boolean;
  allow_download: boolean;
  enable_qa: boolean;
  enable_ai_qa: boolean;
  viewer: { name: string | null; email: string | null };
  branding: Branding | null;
  files: RoomFile[];
  total_files: number;
  updates: RoomUpdate[];
  allow_comments?: boolean;
  purpose?: "investor" | "advisor";
  can_invite?: boolean;
  /** Folder names in reading order. */
  folders?: string[];
  cover?: Cover | null;
  /** The founder's own "View as investor": nothing is recorded. */
  preview?: boolean;
  round?: Partial<Record<"amount" | "currency" | "instrument" | "valuation" | "min_ticket" | "committed" | "close_date" | "lead" | "use_of_funds", string>> | null;
  verified?: {
    provider: string; account_label: string | null; period_start: string; period_end: string; verified_at: string;
    monthly: Array<{ month: string; currency: string; amount: number; count: number }>;
  } | null;
}

export interface PageImage { n: number; url: string | null; voice: { url: string; seconds: number | null } | null }
export interface PagesResult { version: number; page_count: number; expires_in: number; pages: PageImage[] }

export interface Citation { file_id: string; page_no: number; title: string }
export interface Question {
  id: string;
  body: string;
  file_id: string | null;
  page_no: number | null;
  created_at: string;
  status: "open" | "answered" | "ai_answered";
  answer: string | null;
  answer_source: "founder" | "ai" | "answer_bank" | null;
  citations: Citation[];
  answered_at: string | null;
  kind?: "question" | "comment";
  revised_at?: string | null;
}

export interface SearchHit { file_id: string; title: string; page_no: number; snippet: string }

export type RoomErrorCode =
  | "not_found" | "inactive" | "expired" | "gate_required" | "email_required" | "bad_email" | "email_blocked"
  | "code_required" | "code_invalid" | "password_required" | "rate_limited" | "nda_required" | "name_required"
  | "download_blocked" | "download_only" | "no_preview" | "unavailable" | "bad_request" | "remember_invalid";

export class RoomError extends Error {
  constructor(message: string, public code: RoomErrorCode, public status = 0) { super(message); }
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("dataroom", { headers: functionRegionHeaders(), body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let detail = "";
    let code = "";
    try {
      const b = ctx ? await ctx.clone().json() : null;
      detail = b?.error || "";
      code = b?.code || "";
    } catch { /* non-JSON body */ }
    throw new RoomError(detail || "We couldn't reach the data room. Check your connection and try again.",
      (code || "unavailable") as RoomErrorCode, ctx?.status ?? 0);
  }
  return data as T;
}

/** Fire-and-forget POST that survives the tab closing (`keepalive`). */
function beacon(body: Record<string, unknown>) {
  try {
    fetch(`${supabaseUrl}/functions/v1/dataroom`, {
      method: "POST",
      keepalive: true,
      headers: {
        "Content-Type": "application/json",
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${supabaseAnonKey}`,
        ...functionRegionHeaders(),
      },
      body: JSON.stringify(body),
    }).catch(() => {});
  } catch { /* page is unloading */ }
}

// The viewer token (12 h, server-checked) lives for this tab: each new tab or return is a new
// visit, which is what "came back 3 times" counts. The remember token (30 days, per link) lets a
// returning investor skip the email/code step; the server still re-checks password and NDA.
const storeKey = (token: string) => `dataroom:${token}`;
const rememberKey = (token: string) => `dataroom:r:${token}`;
const safe = <T,>(fn: () => T, fallback: T): T => { try { return fn(); } catch { return fallback; } };
export const viewerSession = {
  get: (token: string) => safe(() => sessionStorage.getItem(storeKey(token)), null),
  set: (token: string, vt: string) => safe(() => sessionStorage.setItem(storeKey(token), vt), undefined),
  clear: (token: string) => safe(() => sessionStorage.removeItem(storeKey(token)), undefined),
  remembered: (token: string) => safe(() => localStorage.getItem(rememberKey(token)), null),
  remember: (token: string, rt: string) => safe(() => localStorage.setItem(rememberKey(token), rt), undefined),
  forget: (token: string) => safe(() => { localStorage.removeItem(rememberKey(token)); sessionStorage.removeItem(storeKey(token)); }, undefined),
};

type V = { token: string; vt: string };
export type EventKind = "voice_play" | "video_play" | "link_open" | "update_read" | "folder_open";

export const dataroom = {
  open: (token: string, preview = false) => call<RoomGates>({ action: "open", token, preview }),
  /** Founder only (their sign-in is sent): the room as investors see it, without being counted. */
  preview: (token: string) => call<{ viewer_token: string; room: Room }>({ action: "preview", token }),
  sendCode: (token: string, email: string) => call<{ sent: boolean }>({ action: "send_code", token, email }),
  access: (token: string, a: { name?: string; email?: string; code?: string; password?: string; accept_nda?: boolean }) =>
    call<{ viewer_token: string; remember_token?: string; returning?: boolean; room: Room }>({ action: "access", token, ...a }),
  returning: (token: string, remember: string) =>
    call<{ viewer_token: string; remember_token?: string; returning?: boolean; room: Room }>({ action: "access", token, remember }),
  invite: ({ token, vt }: V, email: string, name: string) =>
    call<{ url: string; emailed: boolean }>({ action: "invite", token, viewer_token: vt, email, name }),
  comment: ({ token, vt }: V, body: string, file_id?: string | null, page_no?: number | null) =>
    call<{ question: Question }>({ action: "comment", token, viewer_token: vt, body, file_id, page_no }),
  room: (token: string, viewer_token: string) => call<{ room: Room }>({ action: "room", token, viewer_token }),
  pages: ({ token, vt }: V, file_id: string, from: number, to: number, size: "lg" | "sm") =>
    call<PagesResult>({ action: "pages", token, viewer_token: vt, file_id, from, to, size }),
  sheet: ({ token, vt }: V, file_id: string) => call<{ url: string; version: number }>({ action: "sheet", token, viewer_token: vt, file_id }),
  file: (token: string, viewer_token: string, file_id: string, download = false) =>
    call<{ url: string; preview: PreviewKind; file_type?: string; embed_url?: string | null; expires_in?: number }>(
      { action: "file", token, viewer_token, file_id, download }),
  search: ({ token, vt }: V, q: string) => call<{ results: SearchHit[] }>({ action: "search", token, viewer_token: vt, q }),
  ask: ({ token, vt }: V, body: string, file_id?: string | null, page_no?: number | null) =>
    call<{ question: Question }>({ action: "ask", token, viewer_token: vt, body, file_id, page_no }),
  questions: ({ token, vt }: V) => call<{ questions: Question[] }>({ action: "questions", token, viewer_token: vt }),
  fx: ({ token, vt }: V) => call<{ base: string; rates: Record<string, number>; fetched_at: string; source: string }>(
    { action: "fx", token, viewer_token: vt }),
  event: ({ token, vt }: V, kind: EventKind, file_id?: string | null, folder?: string) =>
    beacon({ action: "event", token, viewer_token: vt, kind, file_id, folder }),
  track: ({ token, vt }: V, items: TrackItem[], unloading = false) => {
    if (!items.length) return;
    if (unloading) beacon({ action: "track", token, viewer_token: vt, items });
    else call({ action: "track", token, viewer_token: vt, items }).catch(() => {});
  },
  leave: (token: string, viewer_token: string, seconds: number) => beacon({ action: "leave", token, viewer_token, seconds }),
};

// ── Page-level reading time ──────────────────────────────────────────────────
// One page is "active" at a time; time only counts while the tab is visible.
// Batches are flushed every 15 s and when the tab hides, so a reader costs a
// handful of requests per session, not one per page turn.
export interface TrackItem { f: string; v: number; p: number; ms: number; n: number }

const MAX_IDLE_MS = 2 * 60_000; // no input for 2 minutes: stop counting (they walked away)

export class PageTracker {
  private pending = new Map<string, TrackItem>();
  private current: { f: string; v: number; p: number } | null = null;
  private since = 0;
  private lastInput = Date.now();
  private timer: number | undefined;
  private cleanup: Array<() => void> = [];

  constructor(private who: V) {
    const onVis = () => {
      if (document.visibilityState === "hidden") { this.bank(); this.flush(true); }
      else { this.since = Date.now(); this.lastInput = Date.now(); }
    };
    const onHide = () => { this.bank(); this.flush(true); };
    const onInput = () => {
      if (Date.now() - this.lastInput > MAX_IDLE_MS) this.since = Date.now(); // coming back from idle
      this.lastInput = Date.now();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", onHide);
    for (const ev of ["pointermove", "keydown", "wheel", "touchstart", "scroll"]) window.addEventListener(ev, onInput, { passive: true, capture: true });
    this.cleanup.push(
      () => document.removeEventListener("visibilitychange", onVis),
      () => window.removeEventListener("pagehide", onHide),
      () => { for (const ev of ["pointermove", "keydown", "wheel", "touchstart", "scroll"]) window.removeEventListener(ev, onInput, { capture: true }); },
    );
    this.timer = window.setInterval(() => { this.bank(); this.flush(false); }, 15_000);
  }

  /** Mark a page (or a sheet tab, or a whole single-page file as p=1) as the one being read. */
  setActive(f: string, v: number, p: number) {
    if (this.current && this.current.f === f && this.current.v === v && this.current.p === p) return;
    this.bank();
    this.current = { f, v, p };
    this.since = Date.now();
    this.item(f, v, p).n += 1;
  }

  clearActive() { this.bank(); this.current = null; }

  private item(f: string, v: number, p: number) {
    const k = `${f}:${v}:${p}`;
    let it = this.pending.get(k);
    if (!it) { it = { f, v, p, ms: 0, n: 0 }; this.pending.set(k, it); }
    return it;
  }

  private bank() {
    if (!this.current || document.visibilityState === "hidden") return;
    const now = Date.now();
    const end = Math.min(now, this.lastInput + MAX_IDLE_MS);
    const ms = Math.max(0, end - this.since);
    this.since = now;
    if (ms > 0) this.item(this.current.f, this.current.v, this.current.p).ms += ms;
  }

  private flush(unloading: boolean) {
    const items = [...this.pending.values()].filter((i) => i.ms > 0 || i.n > 0).map((i) => ({ ...i, ms: Math.round(i.ms) }));
    this.pending.clear();
    dataroom.track(this.who, items.slice(0, 200), unloading);
  }

  destroy() {
    this.bank();
    this.flush(true);
    window.clearInterval(this.timer);
    this.cleanup.forEach((c) => c());
  }
}

/** Slow or metered connection: start in lite mode (smaller page images). */
export function prefersLite(): boolean {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !!c && (c.saveData === true || ["slow-2g", "2g", "3g"].includes(c.effectiveType ?? ""));
}

// ── What this investor has already opened, on this device ────────────────────
// Ticks on opened files and "New" on files added since their last visit. Kept in
// the browser only: it works without an email and tells the founder nothing extra.
export interface SeenState { files: string[]; lastVisit: string | null }
const seenKey = (token: string) => `dataroom:seen:${token}`;
export const seen = {
  load(token: string): SeenState {
    return safe(() => {
      const raw = JSON.parse(localStorage.getItem(seenKey(token)) || "null");
      return { files: Array.isArray(raw?.files) ? raw.files.filter((x: unknown) => typeof x === "string").slice(-500) : [], lastVisit: typeof raw?.lastVisit === "string" ? raw.lastVisit : null };
    }, { files: [], lastVisit: null });
  },
  save(token: string, st: SeenState) { safe(() => localStorage.setItem(seenKey(token), JSON.stringify(st)), undefined); },
};

/** Uploaded since the investor's last visit (never on a first visit). */
export function isNewSince(f: Pick<RoomFile, "created_at">, lastVisit: string | null): boolean {
  return !!lastVisit && Date.parse(f.created_at) > Date.parse(lastVisit);
}
/** Seen entries are "id@version": opened at all, and opened at this version. */
export const seenEntry = (f: Pick<RoomFile, "id" | "version">) => `${f.id}@${f.version}`;
export function seenStatus(f: Pick<RoomFile, "id" | "version">, files: string[]): "opened" | "updated" | null {
  if (files.includes(seenEntry(f))) return "opened";
  return files.some((x) => x.startsWith(`${f.id}@`)) ? "updated" : null;
}
