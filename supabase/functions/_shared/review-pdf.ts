// ── Deck Doctor review as a PDF ──────────────────────────────────────────────
// The file a founder downloads, and the one a reader gets from a shared link after
// signing up. Built on the server from the stored review only, so everyone gets the
// same document. Plain layout: score, the investor's view, the changes that matter
// most, missing slides, then slide by slide.
import { PDFDocument, type PDFFont, type PDFPage, rgb, StandardFonts } from "npm:pdf-lib@1.17.1";

type R = Record<string, unknown>;
const s = (v: unknown, max = 600) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const arr = <T = R>(v: unknown) => (Array.isArray(v) ? v : []) as T[];
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** The built-in PDF fonts only know Latin-1 (WinAnsi): swap typographic marks, drop the rest. */
export function pdfSafe(t: string): string {
  return t
    .replace(/[\u2018\u2019\u201B\u2032]/g, "'").replace(/[\u201C\u201D\u201F\u2033]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, "-").replace(/\u2026/g, "...").replace(/[\u2022\u25AA\u25CF\u25A0\u25C6]/g, "-")
    .replace(/\u2192/g, "->").replace(/\u20A6/g, "NGN ").replace(/[\u00A0\u2007\u202F]/g, " ")
    .replace(/[^\x20-\x7E\u00A1-\u00FF\u20AC]/g, "");
}

const VERDICT: Record<string, string> = { works: "Keep", fix: "Fix", rewrite: "Rewrite" };
const ISSUE: Record<string, string> = { unclear: "unclear", unsupported: "no proof", jargon: "jargon", risky: "risky claim", wordy: "too wordy", weak: "weak" };
const NAVY = rgb(0.06, 0.12, 0.2), GREY = rgb(0.4, 0.4, 0.4), GREEN = rgb(0.13, 0.55, 0.33), INK = rgb(0.1, 0.1, 0.1);

export interface ReviewForPdf { title?: string | null; health?: number | null; created_at?: string | null; result?: R | null }
export interface PdfOptions { sharedBy?: string | null; site?: string }

export async function reviewPdf(review: ReviewForPdf, o: PdfOptions = {}): Promise<Uint8Array> {
  const r = review.result ?? {};
  const deck = (r.deck ?? {}) as R;
  const doc = await PDFDocument.create();
  const title = pdfSafe(s(review.title, 120)) || "Pitch deck";
  doc.setTitle(`${title} - Deck Doctor review`);
  doc.setProducer("VenturePrep Deck Doctor");
  doc.setCreator("VenturePrep");
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const italic = await doc.embedFont(StandardFonts.HelveticaOblique);

  const W = 595.28, H = 841.89, M = 50, BOTTOM = 60;
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;
  const newPage = () => { page = doc.addPage([W, H]); y = H - M; };
  const need = (h: number) => { if (y - h < BOTTOM) newPage(); };

  const lines = (text: string, font: PDFFont, size: number, width: number): string[] => {
    const out: string[] = [];
    for (const para of pdfSafe(text).split("\n")) {
      let cur = "";
      for (const word of para.split(" ").filter(Boolean)) {
        const next = cur ? `${cur} ${word}` : word;
        if (font.widthOfTextAtSize(next, size) <= width) { cur = next; continue; }
        if (cur) out.push(cur);
        // a word wider than the line: cut it
        let w = word;
        while (font.widthOfTextAtSize(w, size) > width && w.length > 1) {
          let k = w.length - 1;
          while (k > 1 && font.widthOfTextAtSize(w.slice(0, k), size) > width) k--;
          out.push(w.slice(0, k)); w = w.slice(k);
        }
        cur = w;
      }
      out.push(cur);
    }
    return out;
  };
  const text = (t: string, o2: { font?: PDFFont; size?: number; color?: ReturnType<typeof rgb>; indent?: number; gap?: number } = {}) => {
    const font = o2.font ?? regular, size = o2.size ?? 10.5, indent = o2.indent ?? 0, lh = size * 1.4;
    for (const l of lines(t, font, size, W - 2 * M - indent)) {
      need(lh);
      page.drawText(l, { x: M + indent, y: y - size, size, font, color: o2.color ?? INK });
      y -= lh;
    }
    y -= o2.gap ?? 4;
  };
  const heading = (t: string) => { need(40); y -= 10; text(t, { font: bold, size: 14, color: NAVY, gap: 2 }); page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.5, color: rgb(0.8, 0.8, 0.8) }); y -= 8; };
  const bullet = (t: string, indent = 0, font = regular) => {
    const size = 10.5;
    need(size * 1.4);
    page.drawText("-", { x: M + indent, y: y - size, size, font: regular, color: GREY });
    text(t, { indent: indent + 12, font, gap: 2 });
  };

  // ── Cover block ──
  const date = s(review.created_at, 10);
  text("Deck Doctor review", { size: 10, color: GREY, gap: 2 });
  text(title, { font: bold, size: 22, color: NAVY, gap: 6 });
  if (o.sharedBy) text(`Shared by ${pdfSafe(o.sharedBy)}${date ? ` · reviewed ${date}` : ""}`, { size: 10, color: GREY, gap: 10 });
  else if (date) text(`Reviewed ${date}`, { size: 10, color: GREY, gap: 10 });

  const health = num(review.health) ?? num(r.health);
  if (health !== null) {
    need(60);
    page.drawRectangle({ x: M, y: y - 50, width: 150, height: 50, color: NAVY });
    page.drawText(`${Math.round(health)}`, { x: M + 16, y: y - 38, size: 28, font: bold, color: rgb(0.55, 0.85, 0.6) });
    page.drawText("/ 100 deck health", { x: M + 16 + bold.widthOfTextAtSize(`${Math.round(health)}`, 28) + 6, y: y - 34, size: 10, font: regular, color: rgb(0.85, 0.88, 0.86) });
    const prev = num(r.previous_health);
    if (prev !== null) page.drawText(`Last version: ${Math.round(prev)}`, { x: M + 166, y: y - 30, size: 10, font: regular, color: GREY });
    y -= 64;
  }
  if (s(deck.verdict)) { text("What an investor would think", { font: bold, size: 11, gap: 2 }); text(s(deck.verdict), { gap: 8 }); }

  // ── The changes that matter most ──
  const top = arr(deck.top_changes).filter((t) => s(t.change));
  if (top.length) {
    heading("The changes that matter most");
    top.slice(0, 5).forEach((t, i) => {
      text(`${i + 1}. ${num(t.slide) ? `Slide ${t.slide}: ` : ""}${s(t.change)}`, { gap: 1 });
      if (s(t.why)) text(s(t.why), { font: italic, color: GREY, indent: 14, size: 9.5 });
    });
  }

  // ── Missing or out of order ──
  const rows = arr((r.map as R | undefined)?.rows);
  const missing = rows.filter((x) => x.status === "missing").map((x) => s(x.label, 60)).filter(Boolean);
  const order = rows.filter((x) => x.status === "out_of_order").map((x) => `${s(x.label, 60)} (slide ${arr<number>(x.slides).join(", ")})`);
  if (missing.length || order.length) {
    heading("What investors look for");
    if (missing.length) bullet(`Missing: ${missing.join(", ")}`);
    if (order.length) bullet(`Out of the usual order: ${order.join("; ")}`);
    for (const d of arr(deck.drafts)) {
      if (!s(d.headline)) continue;
      text(`Suggested ${s(d.label, 60) || "new"} slide: ${s(d.headline, 200)}`, { font: bold, size: 10.5, gap: 1 });
      for (const b of arr<string>(d.bullets)) bullet(s(b, 220), 12);
    }
  }

  const cons = arr(deck.consistency).filter((c) => s(c.what));
  if (cons.length) {
    heading("Numbers that must match");
    for (const c of cons) bullet(`${s(c.what)}${arr(c.slides).length ? ` (slides ${arr<number>(c.slides).join(", ")})` : ""}: ${s(c.fix)}`);
  }

  // ── Slide by slide ──
  const cards = arr(r.cards);
  if (cards.length) {
    heading("Slide by slide");
    for (const c of cards) {
      need(40);
      const verdict = VERDICT[s(c.verdict, 10)] ?? s(c.verdict, 10);
      text(`Slide ${num(c.n) ?? "?"} - ${verdict}`, { font: bold, size: 11.5, color: c.verdict === "works" ? GREEN : NAVY, gap: 1 });
      if (s(c.doing)) text(s(c.doing), { color: GREY, size: 10, gap: 2 });
      if (c.verdict !== "works" && s(c.headline)) bullet(`New headline: "${s(c.headline, 200)}"`, 0, bold);
      for (const p of arr(c.pushbacks)) {
        if (s(p.question)) bullet(`An investor will ask: ${s(p.question, 240)}`);
        if (s(p.from) && s(p.to)) text(`Replace "${s(p.from, 200)}" with "${s(p.to, 240)}"`, { indent: 12, size: 10, gap: 2 });
      }
      for (const e of arr(c.edits)) if (s(e.from) && s(e.to)) bullet(`Replace "${s(e.from, 200)}" with "${s(e.to, 240)}" (${ISSUE[s(e.issue, 20)] ?? s(e.issue, 20)})`);
      for (const m of arr<string>(c.missing)) if (s(m)) bullet(`Add: ${s(m, 240)}`);
      y -= 4;
    }
  }

  // ── Footer on every page ──
  const pages = doc.getPages();
  const foot = pdfSafe(`Made with VenturePrep Deck Doctor${o.site ? ` · ${o.site.replace(/^https?:\/\//, "")}` : ""}`);
  pages.forEach((p, i) => {
    p.drawText(foot, { x: M, y: 30, size: 8.5, font: regular, color: GREY });
    const n = `${i + 1} / ${pages.length}`;
    p.drawText(n, { x: W - M - regular.widthOfTextAtSize(n, 8.5), y: 30, size: 8.5, font: regular, color: GREY });
  });
  return await doc.save();
}

export const reviewPdfName = (title: string | null | undefined) =>
  `${(pdfSafe(s(title, 80)).replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "deck")}-deck-review.pdf`;
