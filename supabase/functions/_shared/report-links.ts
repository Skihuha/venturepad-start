// ── Shared review links ──────────────────────────────────────────────────────
// A founder shares a Deck Doctor review as a link (copied, or in the share email).
// Anyone with the link sees a short preview; the full review downloads as a PDF
// after the reader signs up. Used by the report-link and email-report functions.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";

export const LINK_DAYS = 30;
export const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;

/** 24 random bytes, URL-safe: not guessable, short enough for a link. */
export function newToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export interface LinkRow { id: string; token: string; user_id: string; report_id: string; expires_at: string; revoked_at: string | null; views?: number; downloads?: number }
export type LinkState = "ok" | "expired" | "off";
export function linkState(l: Pick<LinkRow, "expires_at" | "revoked_at">, now = Date.now()): LinkState {
  if (l.revoked_at) return "off";
  return Date.parse(l.expires_at) <= now ? "expired" : "ok";
}

type R = Record<string, unknown>;
const s = (v: unknown, max = 300) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const arr = <T = R>(v: unknown) => (Array.isArray(v) ? v : []) as T[];

export interface Preview {
  title: string; health: number | null; verdict: string; slides: number;
  top: Array<{ slide: number | null; change: string }>; more: number; missing: string[];
}
/** What anyone with the link sees: the score, the investor's view, three changes. The rest is in the PDF. */
export function previewOf(review: { title?: string | null; health?: number | null; result?: R | null }): Preview {
  const r = review.result ?? {};
  const deck = (r.deck ?? {}) as R;
  const top = arr(deck.top_changes).map((t) => ({ slide: typeof t.slide === "number" ? t.slide : null, change: s(t.change, 240) })).filter((t) => t.change);
  return {
    title: s(review.title, 120) || "Pitch deck",
    health: typeof review.health === "number" ? Math.round(review.health) : typeof r.health === "number" ? Math.round(r.health as number) : null,
    verdict: s(deck.verdict, 300),
    slides: arr(r.cards).length,
    top: top.slice(0, 3),
    more: Math.max(0, top.length - 3) + arr(r.cards).length,
    missing: arr((r.map as R | undefined)?.rows).filter((x) => x.status === "missing").map((x) => s(x.label, 60)).filter(Boolean).slice(0, 6),
  };
}

/** A new link for one of the founder's finished reviews, or null if it isn't theirs. */
export async function createLink(admin: SupabaseClient, uid: string, reviewId: string, sentTo: string | null = null): Promise<{ id: string; token: string; expires_at: string } | null> {
  const { data: review } = await admin.from("deck_reviews").select("id").eq("id", reviewId).eq("user_id", uid).eq("status", "done").maybeSingle();
  if (!review) return null;
  const expires_at = new Date(Date.now() + LINK_DAYS * 86_400_000).toISOString();
  const { data, error } = await admin.from("report_links")
    .insert({ token: newToken(), user_id: uid, kind: "deck", report_id: reviewId, sent_to: sentTo, expires_at })
    .select("id, token, expires_at").single();
  if (error) throw new Error(error.message);
  return data as { id: string; token: string; expires_at: string };
}

/** The founder's name for "Shared by …" (never their email). */
export async function sharerName(admin: SupabaseClient, uid: string): Promise<string> {
  const { data } = await admin.from("profiles").select("full_name").eq("id", uid).maybeSingle();
  return s(data?.full_name, 60) || "A founder";
}
