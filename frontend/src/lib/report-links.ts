// ── Shared review links (client) ─────────────────────────────────────────────
// A founder shares a Deck Doctor review as a link; the reader sees a preview at
// /r/<token> and signs up to download the full review as a PDF. The report-link
// Edge Function makes the links and the PDFs; links, counts and files are the server's.
import { supabase } from "@/lib/supabase";
import { functionRegionHeaders } from "@/lib/backend-config";

export interface SharePreview {
  title: string; health: number | null; verdict: string; slides: number;
  top: Array<{ slide: number | null; change: string }>; more: number; missing: string[];
}
export interface PreviewAnswer { state: "ok" | "expired" | "off"; preview?: SharePreview; message?: string; shared_by: string; own: boolean; expires_at: string }
export interface ShareLink { id: string; token: string; sent_to: string | null; views: number; downloads: number; expires_at: string; revoked_at: string | null; created_at: string }

export class ShareError extends Error { constructor(message: string, public code: string) { super(message); } }

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("report-link", { headers: functionRegionHeaders(), body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let b: Record<string, unknown> | null = null;
    try { b = ctx ? await ctx.clone().json() : null; } catch { /* not JSON */ }
    const code = typeof b?.code === "string" ? b.code : ctx?.status === 401 ? "auth_required" : "unavailable";
    throw new ShareError(typeof b?.error === "string" ? b.error : "Couldn't reach VenturePrep. Try again in a moment.", code);
  }
  return data as T;
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export const pdfName = (title: string | null | undefined) =>
  `${(title ?? "").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 80) || "deck"}-deck-review.pdf`;

export const shareLinks = {
  create: (reviewId: string) => call<{ id: string; token: string; url: string; expires_at: string }>({ action: "create", review_id: reviewId }),
  revoke: (id: string) => call<{ ok: boolean }>({ action: "revoke", id }),
  preview: (token: string) => call<PreviewAnswer>({ action: "preview", token }),
  async download(token: string, title: string) { save(await call<Blob>({ action: "download", token }), pdfName(title)); },
  async ownPdf(reviewId: string, title: string) { save(await call<Blob>({ action: "pdf", review_id: reviewId }), pdfName(title)); },
  async list(reviewId: string): Promise<ShareLink[]> {
    const { data } = await supabase.from("report_links" as never).select("id, token, sent_to, views, downloads, expires_at, revoked_at, created_at")
      .eq("report_id", reviewId).order("created_at", { ascending: false }).limit(20);
    return (data ?? []) as unknown as ShareLink[];
  },
};

export const linkLive = (l: Pick<ShareLink, "expires_at" | "revoked_at">, now = Date.now()) => !l.revoked_at && Date.parse(l.expires_at) > now;

// ── Coming back after sign-up ────────────────────────────────────────────────
// A reader who signs up from a shared review is sent back to it to download.
const KEY = "vp-shared-review";
const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;
export function rememberSharedReview(token: string) {
  if (TOKEN_RE.test(token)) localStorage.setItem(KEY, JSON.stringify({ token, at: Date.now() }));
}
/** The page to open after sign-in if the reader came from a shared review (once, within a day). */
export function takeSharedReview(): string | null {
  const raw = localStorage.getItem(KEY);
  if (!raw) return null;
  localStorage.removeItem(KEY);
  try {
    const { token, at } = JSON.parse(raw) as { token?: string; at?: number };
    if (!token || !TOKEN_RE.test(token) || !at || Date.now() - at > 86_400_000) return null;
    return `/r/${token}?download=1`;
  } catch { return null; }
}
