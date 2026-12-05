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

export interface RoomGates {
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
}

export interface SearchHit { file_id: string; title: string; page_no: number; snippet: string }

export type RoomErrorCode =
  | "not_found" | "inactive" | "expired" | "gate_required" | "email_required" | "bad_email" | "email_blocked"
  | "code_required" | "code_invalid" | "password_required" | "rate_limited" | "nda_required" | "name_required"
  | "download_blocked" | "download_only" | "no_preview" | "unavailable" | "bad_request";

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

// The viewer token lives for this browser tab only (12 h max, server-checked).
const storeKey = (token: string) => `dataroom:${token}`;
export const viewerSession = {
  get: (token: string) => sessionStorage.getItem(storeKey(token)),
  set: (token: string, vt: string) => sessionStorage.setItem(storeKey(token), vt),
  clear: (token: string) => sessionStorage.removeItem(storeKey(token)),
};

type V = { token: string; vt: string };
export type EventKind = "voice_play" | "video_play" | "link_open" | "update_read";

export const dataroom = {
  open: (token: string) => call<RoomGates>({ action: "open", token }),
  sendCode: (token: string, email: string) => call<{ sent: boolean }>({ action: "send_code", token, email }),
  access: (token: string, a: { name?: string; email?: string; code?: string; password?: string; accept_nda?: boolean }) =>
    call<{ viewer_token: string; room: Room }>({ action: "access", token, ...a }),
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
  event: ({ token, vt }: V, kind: EventKind, file_id?: string | null) => beacon({ action: "event", token, viewer_token: vt, kind, file_id }),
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
