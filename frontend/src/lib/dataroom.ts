// ── Investor side of shared decks / data rooms ───────────────────────────────
// Talks to the `dataroom` Edge Function, which checks every gate (email, password,
// NDA) on the server and hands out short-lived document URLs. Nothing here reads
// tables or storage directly.
import { supabase, supabaseUrl, supabaseAnonKey } from "@/lib/supabase";
import { functionRegionHeaders } from "@/lib/backend-config";

export interface RoomGates {
  startup_name: string;
  investor_name?: string | null;
  require_email: boolean;
  has_password: boolean;
  requires_nda: boolean;
  nda_text: string;
}

export type PreviewKind = "pdf" | "image" | "video" | "text" | null;

export interface RoomFile {
  id: string;
  filename: string;
  display_name: string;
  description?: string | null;
  file_type: string;
  file_size: number;
  section: string;
  is_featured: boolean;
  created_at: string;
  preview: PreviewKind;
}

export interface Room {
  startup_name: string;
  label?: string | null;
  investor_name?: string | null;
  investor_firm?: string | null;
  requires_nda: boolean;
  nda_accepted: boolean;
  allow_download: boolean;
  viewer: { name: string | null; email: string | null };
  files: RoomFile[];
  total_files: number;
}

export type RoomErrorCode =
  | "not_found" | "inactive" | "expired" | "gate_required" | "email_required" | "bad_email"
  | "password_required" | "rate_limited" | "nda_required" | "name_required" | "download_blocked"
  | "download_only" | "no_preview" | "unavailable" | "bad_request";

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

// The viewer token lives for this browser tab only (12 h max, server-checked).
const storeKey = (token: string) => `dataroom:${token}`;
export const viewerSession = {
  get: (token: string) => sessionStorage.getItem(storeKey(token)),
  set: (token: string, vt: string) => sessionStorage.setItem(storeKey(token), vt),
  clear: (token: string) => sessionStorage.removeItem(storeKey(token)),
};

export const dataroom = {
  open: (token: string) => call<RoomGates>({ action: "open", token }),
  access: (token: string, a: { name?: string; email?: string; password?: string; accept_nda?: boolean }) =>
    call<{ viewer_token: string; room: Room }>({ action: "access", token, ...a }),
  room: (token: string, viewer_token: string) => call<{ room: Room }>({ action: "room", token, viewer_token }),
  file: (token: string, viewer_token: string, file_id: string, download = false) =>
    call<{ url: string; preview: PreviewKind; file_type: string; expires_in: number }>(
      { action: "file", token, viewer_token, file_id, download }),
  /** Best effort when the tab closes: `keepalive` lets the request outlive the page. */
  leave: (token: string, viewer_token: string, seconds: number) => {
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
        body: JSON.stringify({ action: "leave", token, viewer_token, seconds }),
      }).catch(() => {});
    } catch { /* page is unloading */ }
  },
};
