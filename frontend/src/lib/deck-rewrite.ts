// ── Deck Rewrite client ──────────────────────────────────────────────────────
// Talks to the deck-rewrite Edge Function. The rules every new line must pass (fit,
// numbers, names) live in one file shared with the function
// (supabase/functions/_shared/deck-rewrite-core.ts); the app reuses them for the live
// "fits" counter while a founder edits a line, and for the PDF rewrite sheet.
import { supabase } from "@/lib/supabase";
import { functionRegionHeaders } from "@/lib/backend-config";
import type { Change, Decision, DesignNote, Flag, NewSlidePlan, PlanOut } from "../../../supabase/functions/_shared/deck-rewrite-core.ts";
import { parseMarked, stripMarkers } from "../../../supabase/functions/_shared/pptx-model.ts";
import { fits, marginFor, wrap } from "../../../supabase/functions/_shared/text-fit.ts";

export type { Change, Decision, DesignNote, Flag, NewSlidePlan, PlanOut };
export { stripMarkers };

export interface Geometry {
  width: number; font: string | null; sizePt: number; bold: boolean; bolds: boolean[]; styles: number; wrap: boolean;
  role: string; text: string; plain: string; max_lines: number | null;
}
export interface RenderSlide { n: number; outside: number; overflow: string[]; before: string | null; after: string | null }
export interface RenderResult { done: boolean; available: boolean; error?: string; slides?: RenderSlide[]; withdrawn?: number }
export interface Extras {
  order: number[] | null;
  new_slides: NewSlidePlan[];
  design_notes: DesignNote[];
  skipped: Array<{ slide: number; box: string; para: number; reason: string }>;
  geometry: Record<string, Geometry>;
  unknown_fonts: string[];
  text_in_image: number[];
  slides: Array<{ n: number; hidden: boolean; job: string }>;
}
export interface RewriteRow {
  id: string; review_id: string | null; title: string; source_kind: "pptx" | "pdf" | "gslides"; status: "working" | "ready" | "failed";
  options: { slides: number[] | null; notes: boolean; reorder: boolean; add_missing: boolean };
  plan: PlanOut | null; changes: Change[]; extras: Extras; decisions: Record<string, Decision>; output_path: string | null;
  render: RenderResult | null; charged: number; error: string | null; created_at: string;
}
export interface StartOptions { slides?: number[] | null; notes?: boolean; reorder?: boolean; add_missing?: boolean }

export type RewriteErrorCode = "auth_required" | "insufficient_credits" | "rate_limited" | "unavailable" | "no_source" | "no_blocks" | "unresolved" | "bad_file" | "not_found";
export class RewriteError extends Error {
  constructor(message: string, public code: RewriteErrorCode, public extra: Record<string, unknown> = {}) { super(message); }
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("deck-rewrite", { headers: functionRegionHeaders(), body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let b: Record<string, unknown> | null = null;
    try { b = ctx ? await ctx.clone().json() : null; } catch { /* not JSON */ }
    const status = ctx?.status ?? 0;
    const code = (typeof b?.code === "string" ? b.code : status === 401 ? "auth_required" : status === 402 ? "insufficient_credits" : "unavailable") as RewriteErrorCode;
    throw new RewriteError(typeof b?.error === "string" ? b.error : "Couldn't reach Deck Rewrite. Try again in a moment.", code, b ?? {});
  }
  return data as T;
}

export const deckRewrite = {
  start: (review_id: string, options: StartOptions, model?: unknown) =>
    call<RewriteRow & { id: string }>({ action: "start", review_id, options, ...(model ? { model } : {}) }),
  check: (id: string) => call<{ id: string; render: RenderResult | null; changes?: Change[] }>({ action: "check", id }),
  decide: (id: string, decisions: Decision[]) => call<{ id: string }>({ action: "decide", id, decisions }),
  apply: (id: string, o: { decisions: Decision[]; reorder?: boolean; new_slides?: string[]; model?: unknown }) =>
    call<{ id: string; kind: "pptx" | "pdf" | "gslides"; url?: string | null; output_path?: string; applied?: number; added?: number; edits?: Array<{ box: string; para: number; text: string }>; overflow: string[] }>(
      { action: "apply", id, ...o }),
  remove: (id: string) => call<{ ok: boolean }>({ action: "remove", id }),
  async get(id: string): Promise<RewriteRow | null> {
    const { data } = await supabase.from("deck_rewrites" as never).select("*").eq("id", id).maybeSingle();
    return data as unknown as RewriteRow | null;
  },
  async forReview(reviewId: string): Promise<RewriteRow[]> {
    const { data } = await supabase.from("deck_rewrites" as never).select("*").eq("review_id", reviewId).order("created_at", { ascending: false }).limit(5);
    return (data ?? []) as unknown as RewriteRow[];
  },
  async previews(render: RenderResult | null): Promise<Record<number, { before: string; after: string }>> {
    const slides = (render?.slides ?? []).filter((s) => s.before && s.after);
    if (!slides.length) return {};
    const paths = slides.flatMap((s) => [s.before!, s.after!]);
    const { data } = await supabase.storage.from("vault").createSignedUrls(paths, 3600);
    const url = new Map((data ?? []).filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]));
    return Object.fromEntries(slides.filter((s) => url.has(s.before!) && url.has(s.after!)).map((s) => [s.n, { before: url.get(s.before!)!, after: url.get(s.after!)! }]));
  },
};

/** Does the founder's own edit still fit the box? Same rule as the server's. */
export function fitNow(g: Geometry | undefined, text: string): { ok: boolean; lines: number; max: number } | null {
  if (!g) return null;
  const segs = (t: string) => parseMarked(t, g.styles).map((s) => ({ text: s.text, bold: g.bolds[s.style] ?? g.bold }));
  if (g.max_lines) {
    const w = wrap(segs(text), { font: g.font, sizePt: g.sizePt, bold: g.bold }, g.width * marginFor(g.font), true);
    return { ok: w.lines <= g.max_lines, lines: w.lines, max: g.max_lines };
  }
  const f = fits(segs(g.text), segs(text), { width: g.width, wrap: g.wrap, font: g.font, sizePt: g.sizePt, bold: g.bold });
  return { ok: f.ok, lines: f.lines, max: f.maxLines };
}

/** A founder's plain edit with the original emphasis put back where the same words still appear. */
export function reMark(original: string, plain: string): string {
  let out = plain;
  for (const seg of parseMarked(original, 10)) {
    if (seg.style === 0 || !seg.text.trim()) continue;
    const i = out.indexOf(seg.text);
    // don't wrap inside an existing marker
    if (i >= 0 && !/\{\d+\}[^{]*$/.test(out.slice(0, i))) out = `${out.slice(0, i)}{${seg.style}}${seg.text}{/${seg.style}}${out.slice(i + seg.text.length)}`;
  }
  return out;
}

/** "{1}40%{/1} a month" → parts to show the founder's emphasis in bold. */
export const emphasis = (text: string, styles = 9) => parseMarked(text, styles).map((s) => ({ text: s.text, strong: s.style > 0 }));

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** The rewrite sheet (opens in Word): every slide's new words, its old words, and the line limits. */
export function sheetDoc(title: string, changes: Change[], decisions: Record<string, Decision>): string {
  const live = changes.filter((c) => (decisions[c.id]?.status ?? "accepted") !== "rejected");
  const bySlide = new Map<number, Change[]>();
  for (const c of live) (bySlide.get(c.slide) ?? bySlide.set(c.slide, []).get(c.slide)!).push(c);
  const rows = [...bySlide.entries()].sort((a, b) => a[0] - b[0]).map(([n, cs]) => `
    <h2>Slide ${n}</h2>
    <table border="1" cellpadding="6" style="border-collapse:collapse;width:100%">
      <tr><th align="left" width="45%">Now</th><th align="left" width="45%">Write instead</th><th align="left">Fits</th></tr>
      ${cs.map((c) => {
        const after = decisions[c.id]?.status === "edited" && decisions[c.id]?.text ? decisions[c.id].text! : c.after;
        return `<tr><td>${esc(stripMarkers(c.before)).replace(/\n/g, "<br>")}</td><td><b>${esc(stripMarkers(after)).replace(/\n/g, "<br>")}</b>${c.why ? `<br><i>${esc(c.why)}</i>` : ""}</td><td>${c.kind === "notes" ? "speaker notes" : `${c.lines} of ${c.max_lines} line${c.max_lines === 1 ? "" : "s"}`}</td></tr>`;
      }).join("")}
    </table>`).join("");
  return `<html><head><meta charset="utf-8"><title>${esc(title)} - rewrite sheet</title></head><body style="font-family:Calibri,Arial,sans-serif">
    <h1>${esc(title)}: rewrite sheet</h1>
    <p>Each new line is measured to fit the same text box in your deck, in the same number of lines or fewer. Paste it over your words; your design doesn't change. Lines that say [your number] need your real number.</p>
    ${rows || "<p>No changes.</p>"}
    <p style="color:#666">Made by Deck Doctor on VenturePrep.</p></body></html>`;
}
export const sheetFileName = (title: string) => `${(title || "deck").replace(/[^\p{L}\p{N} ._-]+/gu, "").trim() || "deck"} - rewrite sheet.doc`;

export const REASON_LABEL: Record<string, string> = {
  more_lines: "didn't fit the box",
  too_wide: "too wide for the box",
  too_short: "lost too much",
  new_name: "named something not in your deck or Vault",
  hype: "used a hype word",
  markers: "broke your formatting",
  paragraphs: "changed the box's layout",
  unknown_box: "didn't match a box",
  empty: "came back empty",
  overflow_rendered: "spilled out of its box when drawn",
  locked: "can't be changed",
};
