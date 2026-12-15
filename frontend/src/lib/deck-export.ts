// ── Deck Doctor export: a redesign brief (for Claude or a designer) and a printable report ──
// The brief is Markdown written as instructions: paste it into Claude (or hand it to a
// designer) together with the deck, and it says exactly what to change on each slide.
import { jobLabel, type SlideCard } from "@/lib/deck-doctor";
import type { DeckResult, ReadSlide } from "@/lib/deck-doctor";

const VERDICT_WORD: Record<SlideCard["verdict"], string> = { works: "Keep", fix: "Fix", rewrite: "Rewrite" };
const ISSUE_WORD: Record<string, string> = { unclear: "unclear", unsupported: "no proof", jargon: "jargon", risky: "risky claim", wordy: "too wordy", weak: "weak" };
const STAGE_WORD: Record<string, string> = { pre_seed: "pre-seed", seed: "seed", series_a: "Series A" };

const q = (s: string) => `“${s.replace(/\s+/g, " ").trim()}”`;

/** A redesign brief in Markdown: what to change, slide by slide, in the founder's words. */
export function deckBrief(r: DeckResult, slides: ReadSlide[], title: string): string {
  const cards = r.cards ?? [];
  const L: string[] = [];
  const stage = r.stage ? STAGE_WORD[r.stage] ?? r.stage : "";
  L.push(`# Redesign brief: ${title}${r.version ? ` (v${r.version})` : ""}`);
  L.push("");
  L.push(`Use this brief to update the ${stage ? `${stage} ` : ""}pitch deck I'm sharing with you. Keep my design, brand and slide order unless the brief says otherwise. Apply every change below. Where it says **[your number]**, leave that placeholder visible so I can fill in the real figure — don't invent numbers.`);
  L.push("");
  L.push(`Deck health from VenturePrep's Deck Doctor: **${r.health ?? "—"}/100**${r.previous_health != null ? ` (was ${r.previous_health})` : ""}.`);
  if (r.deck?.verdict) L.push(`Investor's overall view: ${r.deck.verdict}`);
  L.push("");

  if (r.format.warnings.length) {
    L.push("## General", "");
    for (const w of r.format.warnings) L.push(`- ${w}`);
    L.push("- Aim for one message per slide and under ~40 words; move detail to speaker notes or an appendix.", "");
  }

  const top = r.deck?.top_changes ?? [];
  if (top.length) {
    L.push("## The changes that matter most", "");
    top.forEach((t, i) => L.push(`${i + 1}. ${t.slide ? `**Slide ${t.slide}:** ` : ""}${t.change}${t.why ? ` — _${t.why}_` : ""}`));
    L.push("");
  }

  L.push("## Slide by slide", "");
  const untouched = (c: SlideCard) => c.verdict === "works" && !c.edits.length && !c.pushbacks.some((p) => p.from && p.to) && !c.missing.length && (slides[c.n - 1]?.words ?? 0) <= 60;
  const keep = cards.filter(untouched).map((c) => c.n);
  if (keep.length) L.push(`Keep as they are: slide${keep.length > 1 ? "s" : ""} ${keep.join(", ")}.`, "");
  for (const c of cards) {
    if (untouched(c)) continue;
    const s = slides[c.n - 1];
    L.push(`### Slide ${c.n} — ${VERDICT_WORD[c.verdict]}${c.jobs.length ? ` (${c.jobs.map(jobLabel).join(" + ")})` : ""}`);
    if (c.doing) L.push(`- Purpose: ${c.doing}`);
    if (c.headline && c.verdict !== "works") L.push(`- **New headline:** ${q(c.headline)}`);
    for (const p of c.pushbacks) if (p.from && p.to) L.push(`- **Replace** ${q(p.from)} **with** ${q(p.to)}${p.why ? ` — because investors will ask ${q(p.question)}` : ""}`);
    for (const e of c.edits) L.push(`- **Replace** ${q(e.from)} **with** ${q(e.to)} (${ISSUE_WORD[e.issue] ?? e.issue})`);
    for (const m of c.missing) L.push(`- Add / fix: ${m}`);
    if (s && s.words > 60) L.push(`- Cut the text: ${s.words} words now, aim for under 40.`);
    L.push("");
  }

  const cons = r.deck?.consistency ?? [];
  if (cons.length) {
    L.push("## Numbers that must match across slides", "");
    for (const x of cons) L.push(`- ${x.what} (slides ${x.slides.join(", ")}): ${x.fix}`);
    L.push("");
  }

  const drafts = r.deck?.drafts ?? [];
  const missing = r.map?.rows.filter((x) => x.status === "missing") ?? [];
  if (drafts.length || missing.length) {
    L.push("## New slides to add", "");
    for (const d of drafts) {
      L.push(`### ${d.label}`, `Headline: ${q(d.headline)}`);
      for (const b of d.bullets) L.push(`- ${b}`);
      L.push("");
    }
    for (const m of missing) if (!drafts.some((d) => d.job === m.job)) L.push(`- Add a **${m.label}** slide.`);
    L.push("");
  }

  const out = r.map?.rows.filter((x) => x.status === "out_of_order") ?? [];
  if (out.length) {
    L.push("## Order", "", `Investors expect this order: ${(r.map?.rows ?? []).filter((x) => x.slides.length).map((x) => x.label).join(" → ")}. Move: ${out.map((x) => `${x.label} (slide ${x.slides.join(", ")})`).join("; ")}.`, "");
  }

  if (r.ask && (r.ask.vault_usd || r.ask.deal)) {
    L.push("## The ask", "");
    if (r.ask.vault_usd) L.push(`- My Vault says I'm raising USD ${r.ask.vault_usd.toLocaleString("en-US")}. Make sure the ask slide says the same.`);
    if (r.ask.deal) L.push(`- My latest deal: ${r.ask.deal.currency} ${r.ask.deal.amount.toLocaleString("en-US")} (${r.ask.deal.instrument}).`);
    L.push("");
  }

  L.push("---", `_Generated by VenturePrep Deck Doctor${r.created_at ? ` on ${new Date(r.created_at).toLocaleDateString()}` : ""}._`);
  return L.join("\n");
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

/** Minimal Markdown → HTML for the brief (headings, lists, bold, italics, rules). */
export function briefHtml(md: string): string {
  const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|\s)_(.+?)_(?=\s|$|[.,;])/g, "$1<i>$2</i>");
  const out: string[] = [];
  let list: "ul" | "ol" | null = null;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const line of md.split("\n")) {
    const h = line.match(/^(#{1,3}) (.*)$/);
    const ul = line.match(/^- (.*)$/);
    const ol = line.match(/^\d+\. (.*)$/);
    if (h) { close(); out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); }
    else if (ul || ol) {
      const want = ul ? "ul" : "ol";
      if (list !== want) { close(); out.push(`<${want}>`); list = want; }
      out.push(`<li>${inline((ul ?? ol)![1])}</li>`);
    } else if (line === "---") { close(); out.push("<hr>"); }
    else if (line.trim()) { close(); out.push(`<p>${inline(line)}</p>`); }
    else close();
  }
  close();
  return out.join("\n");
}

/** Opens a clean, printable report (thumbnails + brief) and the browser's print dialog. */
export function printReport(r: DeckResult, slides: ReadSlide[], title: string, thumbs: Record<number, string>): boolean {
  const w = window.open("", "_blank");
  if (!w) return false;
  const shots = (r.cards ?? []).filter((c) => thumbs[c.n]).map((c) =>
    `<figure><img src="${esc(thumbs[c.n])}" alt="Slide ${c.n}"><figcaption>Slide ${c.n} · ${VERDICT_WORD[c.verdict]}</figcaption></figure>`).join("");
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)} — Deck Doctor report</title>
<style>
  body{font:13px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;color:#111;max-width:820px;margin:24px auto;padding:0 20px}
  h1{font-size:22px;margin:0 0 8px} h2{font-size:16px;margin:22px 0 6px;border-bottom:1px solid #ddd;padding-bottom:4px}
  h3{font-size:14px;margin:16px 0 4px;page-break-after:avoid} li{margin:3px 0} hr{border:0;border-top:1px solid #ddd;margin:20px 0}
  .shots{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:12px 0}
  figure{margin:0} img{width:100%;border:1px solid #ccc;border-radius:3px} figcaption{font-size:10px;color:#555}
  @media print{body{margin:0} .noprint{display:none}}
</style></head><body>
<p class="noprint" style="background:#f4f4f4;padding:8px;border-radius:4px">Choose “Save as PDF” in the print dialog to keep a copy.</p>
${briefHtml(deckBrief(r, slides, title))}
${shots ? `<h2>Your slides</h2><div class="shots">${shots}</div>` : ""}
</body></html>`);
  w.document.close();
  const go = () => { w.focus(); w.print(); };
  const imgs = Array.from(w.document.images);
  if (!imgs.length) setTimeout(go, 200);
  else {
    let left = imgs.length;
    const done = () => { if (--left === 0) go(); };
    imgs.forEach((img) => (img.complete ? done() : (img.onload = img.onerror = done)));
    setTimeout(() => { if (left > 0) { left = 0; go(); } }, 4000);
  }
  return true;
}

export function downloadText(filename: string, text: string, type = "text/markdown") {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const briefFileName = (title: string, version?: number) =>
  `${title.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "deck"}${version ? `-v${version}` : ""}-redesign-brief.md`;

// ── Slide outline: the fixed deck's words, slide by slide, ready to paste ───

/** One slide's text with Deck Doctor's replacements applied (only exact matches change). */
export function fixedSlideText(text: string, c: SlideCard): string {
  let out = text ?? "";
  for (const e of [...c.pushbacks.filter((p) => p.from && p.to).map((p) => ({ from: p.from!, to: p.to! })), ...c.edits]) {
    if (e.from && out.includes(e.from)) out = out.split(e.from).join(e.to);
  }
  return out.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** The outline as rows: headline + body per slide, then new slides to add. */
export function deckOutline(r: DeckResult, slides: ReadSlide[]): Array<{ label: string; headline: string; body: string[]; note: string | null }> {
  const rows: Array<{ label: string; headline: string; body: string[]; note: string | null }> = [];
  for (const c of r.cards ?? []) {
    const s = slides[c.n - 1];
    const fixed = fixedSlideText(s?.text ?? "", c);
    const lines = fixed.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    const headline = c.verdict !== "works" && c.headline ? c.headline : lines[0] ?? "";
    const body = (c.verdict !== "works" && c.headline ? lines : lines.slice(1)).slice(0, 12);
    const todo = [...c.missing, ...(s && s.words > 60 ? [`Cut to under 40 words (now ${s.words})`] : [])];
    rows.push({ label: `Slide ${c.n}`, headline, body, note: todo.length ? todo.join("; ") : null });
  }
  for (const d of r.deck?.drafts ?? []) rows.push({ label: `New slide: ${d.label}`, headline: d.headline, body: d.bullets, note: "Fill in any [your number] with the real figure." });
  return rows;
}

/** A Word-compatible document (.doc, opens in Word and Google Docs) of the outline. */
export function deckOutlineDoc(r: DeckResult, slides: ReadSlide[], title: string): string {
  const rows = deckOutline(r, slides);
  const body = rows.map((x) => `<h2>${esc(x.label)}</h2><p><b>${esc(x.headline)}</b></p>${x.body.length ? `<ul>${x.body.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>` : ""}${x.note ? `<p><i>To do: ${esc(x.note)}</i></p>` : ""}`).join("\n");
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${esc(title)} outline</title>
<style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt}h1{font-size:18pt}h2{font-size:13pt;margin-top:18pt;color:#444}</style></head><body>
<h1>${esc(title)}: slide outline${r.version ? ` (v${r.version})` : ""}</h1>
<p>Your slides with Deck Doctor's changes applied. Copy each slide's headline and points into your deck. Words in [brackets] are figures only you can fill in.</p>
${body}
<p><i>Generated by VenturePrep Deck Doctor.</i></p></body></html>`;
}

export const outlineFileName = (title: string, version?: number) =>
  `${title.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "deck"}${version ? `-v${version}` : ""}-outline.doc`;
