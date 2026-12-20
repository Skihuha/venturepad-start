// ── Gee in the answer box ───────────────────────────────────────────────────
// Like a writing assistant: click into an application question and a small Gee
// badge sits in the box's bottom-right corner. Gee suggests right there:
//   • short questions (company name, website, country, amount...) get the value
//     from the founder's Vault or deck at once, free; two disagreeing values are
//     both offered and the founder picks;
//   • long questions get a saved answer that still fits (free), or a "Draft"
//     button (1 Gee use, never spent without that click);
//   • while typing, the badge counts characters or words against the limit.
// Nothing goes into the page until the founder clicks Insert. Gee never submits.
//
// The UI lives in a closed shadow root on its own layer (position: fixed), so the
// page can't read Gee's suggestions or restyle them, and Gee never changes the
// page's own elements except to insert the text the founder chose. Calls to
// VenturePrep go through the service worker; this script holds no tokens.
import { describe } from "./fields";
import { insertText } from "./insert";
import type { InlineReply, InlineRequest } from "../shared/messages";

declare const __GEE_FACE_SVG__: string;
declare const __GEE_FACE_CSS__: string;
declare const __GEE_TEST__: boolean;

const TEXT_TYPES = new Set(["", "text", "url", "number"]);
const MIN_W = 120;
const MIN_H = 16;

type Target = HTMLInputElement | HTMLTextAreaElement | HTMLElement;
interface Limits { chars: number | null; words: number | null }
interface FieldCtx { el: Target; question: string; help: string; limits: Limits; long: boolean; tag: string; type: string; maxlength: number | null; options: string[] }

let host: HTMLElement | null = null;
let root: ShadowRoot | null = null;
let badge: HTMLButtonElement | null = null;
let counter: HTMLSpanElement | null = null;
let card: HTMLDivElement | null = null;
let current: FieldCtx | null = null;
let raf = 0;
let enabled = true;
// When the founder last clicked or typed on this page (trusted events only). A page can
// move focus by script; Gee only fetches and pops up a suggestion after a real click or key.
let lastUserInput = 0;
const userDriven = () => Date.now() - lastUserInput < 1500;
const suggestions = new Map<string, InlineReply>(); // per question, for this page
const drafts = new Map<string, InlineReply>();
let funder: Extract<InlineReply, { kind: "suggest" }>["funder"] = null; // for this page, from the last suggestion

// ── which boxes ─────────────────────────────────────────────────────────────
function editable(el: Element | null): Target | null {
  if (!el || el.nodeType !== 1) return null;
  const h = el as HTMLElement;
  if (h.closest("gee-inline")) return null;
  if (h.tagName === "TEXTAREA") return h as HTMLTextAreaElement;
  if (h.tagName === "INPUT") {
    const i = h as HTMLInputElement;
    if (!TEXT_TYPES.has(i.type) || i.readOnly || i.disabled) return null;
    if (/search|captcha|otp|password|coupon/i.test(`${i.name} ${i.id} ${i.autocomplete} ${i.placeholder}`) || i.closest("[role=search],form[role=search]")) return null;
    return i;
  }
  const ed = h.closest("[contenteditable=''],[contenteditable='true'],[role='textbox']") as HTMLElement | null;
  return ed && ed.isContentEditable !== false ? ed : null;
}

function limitsOf(text: string, maxlength: number | null): Limits {
  const t = text.toLowerCase().replace(/,(?=\d{3})/g, "");
  const words = /(?:max(?:imum)?|up to|no more than|not exceed(?:ing)?|limit(?:ed)? to|at most|under)?\s*(\d{1,5})\s*words?/.exec(t);
  const chars = /(\d{2,6})\s*(?:characters?|chars?)/.exec(t);
  return { words: words ? Number(words[1]) : null, chars: chars ? Number(chars[1]) : maxlength };
}

function contextFor(el: Target): FieldCtx | null {
  const d = describe(el);
  if (!d || !d.label || d.label.length < 2) return null;
  const long = el.tagName === "TEXTAREA" || (el as HTMLElement).isContentEditable || el.getBoundingClientRect().height > 60;
  return { el, question: d.label, help: d.help ?? "", limits: limitsOf(`${d.label}\n${d.help ?? ""}`, d.maxlength), long, tag: d.tag, type: d.type, maxlength: d.maxlength, options: d.options };
}

const valueOf = (el: Target) => ("value" in el && typeof (el as HTMLInputElement).value === "string" ? (el as HTMLInputElement).value : (el as HTMLElement).innerText ?? "");
const countWords = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);
const countChars = (s: string) => [...s].length;

// ── the layer ───────────────────────────────────────────────────────────────
const CSS = `
:host { all: initial; }
* { box-sizing: border-box; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
.badge { position: fixed; z-index: 2147483646; width: 30px; height: 30px; border-radius: 50%; border: 0; padding: 0; cursor: pointer;
  background: #fff; box-shadow: 0 1px 4px rgba(15,20,25,.28); display: grid; place-items: center; transition: transform .12s; }
.badge:hover, .badge:focus-visible { transform: scale(1.08); outline: 2px solid #2F7D32; outline-offset: 2px; }
.badge svg { width: 80%; height: 80%; }
.badge .dot { position: absolute; top: -1px; right: -1px; width: 10px; height: 10px; border-radius: 50%; background: #2F7D32; border: 2px solid #fff; display: none; }
.badge.has .dot { display: block; }
.badge.busy svg { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .badge, .badge.busy svg { transition: none; animation: none; } }
.count { position: fixed; z-index: 2147483646; font-size: 12px; line-height: 18px; padding: 0 6px; border-radius: 9px; background: #EEF5EE; color: #1B4D1E; pointer-events: none; }
.count.over { background: #FDECEC; color: #9B1C1C; font-weight: 600; }
.card { position: fixed; z-index: 2147483647; width: 340px; max-width: calc(100vw - 16px); background: #fff; color: #0F1419; border-radius: 12px;
  box-shadow: 0 8px 28px rgba(15,20,25,.22); border: 1px solid #E3E8E3; font-size: 14px; line-height: 1.45; overflow: hidden; }
.head { display: flex; align-items: center; gap: 8px; padding: 8px 8px 8px 12px; border-bottom: 1px solid #EEF1EE; font-weight: 600; }
.head svg { width: 22px; height: 22px; flex: none; }
.head .x { margin-left: auto; width: 32px; height: 32px; border: 0; background: none; font-size: 20px; cursor: pointer; border-radius: 8px; color: #555; }
.head .x:hover { background: #F2F4F2; }
.body { padding: 10px 12px; max-height: 300px; overflow: auto; }
.draft { white-space: pre-wrap; background: #F7FAF7; border-radius: 8px; padding: 8px 10px; margin: 0 0 8px; }
.muted { color: #5B6470; font-size: 12px; margin: 4px 0; }
.note { font-size: 12px; background: #FFF7E6; color: #6B4A00; border-radius: 8px; padding: 6px 8px; margin: 6px 0; }
.warn { font-size: 12px; background: #FDECEC; color: #8A1C1C; border-radius: 8px; padding: 6px 8px; margin: 6px 0; }
.pick { display: flex; align-items: center; gap: 8px; width: 100%; text-align: left; min-height: 40px; border: 1px solid #DCE5DC; background: #fff; border-radius: 8px; padding: 6px 10px; margin: 0 0 6px; cursor: pointer; font-size: 14px; }
.pick:hover, .pick:focus-visible { border-color: #2F7D32; background: #F3FAF3; outline: none; }
.pick small { display: block; color: #5B6470; font-size: 12px; }
.row { display: flex; gap: 8px; padding: 0 12px 12px; flex-wrap: wrap; }
.btn { min-height: 40px; padding: 0 14px; border-radius: 8px; border: 1px solid #2F7D32; background: #2F7D32; color: #fff; font-size: 14px; font-weight: 600; cursor: pointer; }
.btn.ghost { background: #fff; color: #2F7D32; }
.btn:disabled { opacity: .5; cursor: default; }
.said { width: 100%; min-height: 90px; border: 1px solid #DCE5DC; border-radius: 8px; padding: 8px 10px; font: inherit; font-size: 14px; resize: vertical; margin: 0 0 6px; }
.rec { display: flex; align-items: center; gap: 8px; margin: 4px 0 8px; font-weight: 600; }
.rec i { width: 10px; height: 10px; border-radius: 50%; background: #C62828; animation: blink 1.2s ease-in-out infinite; }
@keyframes blink { 50% { opacity: .25; } }
@media (prefers-reduced-motion: reduce) { .rec i { animation: none; } }
a { color: #2F7D32; }
`;

/** Gee's face as an SVG node: parsed once from the build-time markup, never from page or server text. */
let faceNode: Element | null = null;
function face(): Node {
  if (!faceNode) {
    const doc = new DOMParser().parseFromString(__GEE_FACE_SVG__, "image/svg+xml");
    faceNode = doc.documentElement.nodeName === "svg" ? doc.documentElement : document.createElement("span");
  }
  return document.importNode(faceNode, true);
}
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};

/** The layer lives in the browser's top layer (a manual popover): no page element can sit above it. */
function raise() {
  if (!host) return;
  try {
    if (host.matches(":popover-open")) host.hidePopover();
    host.showPopover();
  } catch { /* no popover support: stays a fixed layer with the highest z-index */ }
}

function ensureLayer() {
  if (host?.isConnected) return;
  host = document.createElement("gee-inline");
  // CSSOM, not a style attribute or <style> tag: pages' style rules (CSP) allow it
  host.style.cssText = "all: initial; position: fixed; top: 0; left: 0; width: 0; height: 0; z-index: 2147483646;";
  // closed: the page can't reach in and read Gee's suggestions (test builds open it for the browser tests)
  root = host.attachShadow({ mode: __GEE_TEST__ ? "open" : "closed" });
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS + __GEE_FACE_CSS__);
    root.adoptedStyleSheets = [sheet];
  } catch {
    const style = document.createElement("style");
    style.textContent = CSS + __GEE_FACE_CSS__;
    root.append(style);
  }
  badge = document.createElement("button");
  badge.className = "badge";
  badge.type = "button";
  badge.setAttribute("aria-label", "Gee: help with this answer");
  badge.title = "Gee: help with this answer";
  badge.append(face(), el("span", "dot"));
  badge.addEventListener("mousedown", (e) => e.preventDefault()); // keep the box focused
  badge.addEventListener("click", () => { if (current) openCard(current); });
  counter = document.createElement("span");
  counter.className = "count";
  root.append(badge, counter);
  host.setAttribute("popover", "manual");
  document.documentElement.append(host);
  raise();
}

function hideAll() {
  if (badge) badge.style.display = "none";
  if (counter) counter.style.display = "none";
  closeCard();
}

function place() {
  raf = 0;
  if (!current || !badge || !counter) return;
  const el = current.el;
  if (!el.isConnected) { current = null; hideAll(); return; }
  const r = el.getBoundingClientRect();
  const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
  const visible = r.width >= MIN_W && r.height >= MIN_H && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
  if (!visible) { badge.style.display = "none"; counter.style.display = "none"; return; }
  const size = !current.long && r.height < 34 ? 24 : 30; // smaller on thin one-line boxes
  badge.style.width = badge.style.height = `${size}px`;
  // bottom-right inside the box; single-line boxes: centred on the right
  const top = current.long ? r.bottom - size - 6 : r.top + (r.height - size) / 2;
  const left = r.right - size - 6;
  badge.style.display = "grid";
  badge.style.top = `${Math.max(2, Math.min(vh - size - 2, top))}px`;
  badge.style.left = `${Math.max(2, Math.min(vw - size - 2, left))}px`;
  const lim = current.limits;
  if (lim.chars || lim.words) {
    const v = valueOf(el);
    const used = lim.words ? countWords(v) : countChars(v);
    const max = (lim.words ?? lim.chars)!;
    counter.textContent = `${used}/${max}${lim.words ? " words" : ""}`;
    counter.classList.toggle("over", used > max);
    counter.style.display = "block";
    counter.style.top = `${Math.max(2, (current.long ? r.bottom - 24 : r.bottom + 2))}px`;
    counter.style.left = `${Math.max(2, left - (current.long ? counter.offsetWidth + 6 : counter.offsetWidth - size))}px`;
  } else counter.style.display = "none";
  if (card) placeCard(r);
}
const schedule = () => { if (!raf) raf = requestAnimationFrame(place); };

function placeCard(r: DOMRect) {
  if (!card) return;
  const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
  const w = Math.min(340, vw - 16);
  const h = card.offsetHeight || 220;
  const below = r.bottom + 8 + h <= vh || r.top < h + 8;
  card.style.top = `${Math.max(8, below ? r.bottom + 8 : r.top - h - 8)}px`;
  card.style.left = `${Math.max(8, Math.min(vw - w - 8, r.right - w))}px`;
}

// ── talking to Gee (through the service worker) ─────────────────────────────
const STALE: InlineReply = { kind: "error", message: "Gee was updated. Reload this page to use the new Gee here." };
/** After an update or reload of the extension, a copy left in an open page is cut off from it. */
const cutOff = () => { try { return !chrome.runtime?.id; } catch { return true; } };
function ask(msg: InlineRequest): Promise<InlineReply> {
  if (cutOff()) { setTimeout(stop, 4000); return Promise.resolve(STALE); }
  let sent: Promise<unknown>;
  try { sent = chrome.runtime.sendMessage(msg); } catch { setTimeout(stop, 4000); return Promise.resolve(STALE); }
  return sent.then((r) => (r ?? { kind: "error", message: "Gee didn't answer. Try again." }) as InlineReply,
    () => ({ kind: "error", message: "Gee was updated or restarted. Reload this page to use it here." }) as InlineReply);
}
const key = (f: FieldCtx) => `${f.question}\u0000${f.help.slice(0, 200)}`;
/** The page around an embedded form (Chrome tells a frame its ancestors' origins). */
function topUrl(): string | undefined {
  if (window.top === window) return undefined;
  const a = (location as Location & { ancestorOrigins?: DOMStringList }).ancestorOrigins;
  const outer = a && a.length ? a[a.length - 1] : "";
  if (outer) return outer;
  try { return document.referrer || undefined; } catch { return undefined; }
}
const req = (f: FieldCtx) => ({ question: f.question, help: f.help, page_url: location.href, top_url: topUrl(),
  field: { tag: f.tag, type: f.type, maxlength: f.maxlength, char_limit: f.limits.chars, word_limit: f.limits.words, options: f.options.slice(0, 50) } });

async function prefetch(f: FieldCtx) {
  const k = key(f);
  if (!suggestions.has(k)) {
    const r = await ask({ type: "gee:inline:suggest", ...req(f) });
    suggestions.set(k, r);
  }
  const s = suggestions.get(k)!;
  if (current === f && badge) badge.classList.toggle("has", s.kind === "suggest" && (!!s.direct || !!s.saved));
  // a short, empty box with a value Gee knows: show it right away, like a typing suggestion,
  // but only on a funder VenturePrep knows (or one the founder checked before). Elsewhere
  // the badge shows a dot and the founder opens the card.
  const trusted = s.kind === "suggest" && (s.funder?.status === "known" || s.funder?.status === "seen");
  if (current === f && s.kind === "suggest" && s.direct && trusted && !f.long && !valueOf(f.el).trim() && !card && userDriven()) openCard(f);
}

// ── the card ────────────────────────────────────────────────────────────────
function closeCard() {
  card?.remove(); card = null;
  if (listening) { stopListening(); void ask({ type: "gee:inline:voice-cancel" }); }
}

function shell(title: string): HTMLDivElement {
  closeCard();
  card = document.createElement("div");
  card.className = "card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "Gee's suggestion");
  const head = el("div", "head");
  const x = el("button", "x", "×");
  x.type = "button";
  x.setAttribute("aria-label", "Close");
  x.addEventListener("click", () => { closeCard(); current?.el.focus(); });
  head.append(face(), el("span", "", title), x);
  const body = el("div", "body");
  body.setAttribute("aria-live", "polite");
  card.append(head, body, el("div", "row"));
  card.addEventListener("mousedown", (e) => { if (!(e.target as Element).closest("button")) e.preventDefault(); });
  root!.append(card);
  raise(); // above anything the page opened since
  return card;
}

function render(f: FieldCtx, s: InlineReply) {
  const c = shell("Gee");
  const body = c.querySelector(".body")!, row = c.querySelector(".row")!;
  const btn = (label: string, on: () => void, ghost = false) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = `btn${ghost ? " ghost" : ""}`; b.textContent = label;
    b.addEventListener("click", on);
    row.append(b);
    return b;
  };
  const line = (cls: string, text: string) => { const p = document.createElement("p"); p.className = cls; p.textContent = text; body.append(p); };

  if (s.kind === "signed_out") {
    line("", "Sign in to Gee to get suggestions here.");
    line("muted", "Click the Gee icon in your Chrome toolbar, then sign in.");
    btn("Open Gee", () => ask({ type: "gee:inline:open-panel" }).then((r) => { if (r.kind === "error") line("muted", r.message); }));
  } else if (s.kind === "error") {
    line("warn", s.message);
    btn("Try again", () => { suggestions.delete(key(f)); openCard(f); }, true);
  } else if (s.kind === "suggest") {
    if (s.funder) funder = s.funder;
    const empty = !valueOf(f.el).trim();
    if (s.direct) {
      line("muted", s.direct.values.length > 1 ? `Your files give different answers for ${s.direct.label.toLowerCase()}. Pick the right one (and fix the other in your Vault):` : `From your Vault:`);
      for (const v of s.direct.values) {
        const b = document.createElement("button");
        b.type = "button"; b.className = "pick";
        const span = el("span", "", v.value);
        span.append(el("small", "", v.from));
        b.append(span);
        b.addEventListener("click", () => insert(f, v.value, null));
        body.append(b);
      }
    }
    if (s.saved) {
      line("muted", "An answer you approved before for a similar question:");
      const p = document.createElement("p"); p.className = "draft"; p.textContent = s.saved.answer; body.append(p);
      btn(empty ? "Insert" : "Replace my text", () => insert(f, s.saved!.answer, null));
    }
    if (!s.direct && !s.saved) {
      if (s.can_draft) line("", f.long ? "Gee can draft this answer from your files for you to edit." : "Gee can write this from your files.");
      else line("", s.missing.length ? `Your Vault doesn't have this yet (${s.missing.join(", ").toLowerCase()}). Add it to your Founder Vault and Gee will use it.` : "Your Vault doesn't cover this question yet.");
    }
    if (s.can_draft && s.pages.length && !s.direct) line("muted", `Gee would write from: ${s.pages.join("; ")}`);
    else if (s.basis) line("muted", s.basis);
    for (const g of s.gaps.slice(0, 2)) line("note", g);
    // short boxes too: "Raising" or "Post-money valuation" can need a sentence from the deck
    if (s.can_draft && (f.long || (!s.direct && !s.saved))) btn(drafts.has(key(f)) ? "Show my draft" : f.long ? "Draft it (1 use)" : "Write it (1 use)", () => draft(f), !!(s.direct || s.saved));
    if (f.long) btn("Say it", () => sayIt(f), true);
  } else if (s.kind === "draft") {
    const p = document.createElement("p"); p.className = "draft"; p.textContent = s.answer; body.append(p);
    const lim = f.limits;
    const n = lim.words ? `${s.word_count} words${lim.words ? ` of ${lim.words}` : ""}` : `${s.character_count} characters${lim.chars ? ` of ${lim.chars}` : ""}`;
    line("muted", `${n}. Read it through: it's your answer.`);
    if (s.pages.length) line("muted", `From your files: ${s.pages.slice(0, 4).join("; ")}`);
    else if (s.from.length) line("muted", `Used: ${s.from.slice(0, 4).join("; ")}`);
    if (s.missing.length) line("note", `Not in your Vault, so left in [brackets]: ${s.missing.slice(0, 4).join("; ")}`);
    for (const g of s.gaps) line("note", g);
    for (const w of s.warnings.slice(0, 3)) line("warn", w);
    btn(valueOf(f.el).trim() ? "Replace my text" : "Insert", () => insert(f, s.answer, s.answer_id));
    btn("Redo (1 use)", () => { drafts.delete(key(f)); draft(f, true); }, true);
    if (f.long) btn("Say it instead", () => sayIt(f), true);
  } else if (s.kind === "insufficient") {
    line("", s.message);
    if (s.missing.length) line("muted", `Missing: ${s.missing.join(", ")}`);
    for (const g of s.gaps) line("note", g);
    line("muted", "Or say the answer in your own words and Gee will write it up.");
    btn("Say it", () => sayIt(f), true);
  }
  // where the text goes, and whether VenturePrep knows the funder, before any Insert
  if (funder && (s.kind === "suggest" || s.kind === "draft")) {
    if (funder.status === "unknown") void ask({ type: "gee:inline:event", name: "gee_funder_warning_shown" });
    const p = el("p", funder.status === "unknown" ? "note" : "muted", `Goes into: ${funder.destination}. ${funder.note}`);
    p.dataset.funder = funder.status;
    body.append(p);
  }
  const r = f.el.getBoundingClientRect();
  placeCard(r);
}

async function openCard(f: FieldCtx) {
  const k = key(f);
  void ask({ type: "gee:inline:event", name: "gee_inline_opened" });
  if (drafts.has(k)) return render(f, drafts.get(k)!);
  const c = shell("Gee");
  c.querySelector(".body")!.append(el("p", "muted", "Gee is looking in your Vault…"));
  placeCard(f.el.getBoundingClientRect());
  if (!suggestions.has(k)) suggestions.set(k, await ask({ type: "gee:inline:suggest", ...req(f) }));
  if (current === f) render(f, suggestions.get(k)!);
}

async function draft(f: FieldCtx, again = false, spoken = "") {
  const k = key(f);
  if (!again && !spoken && drafts.has(k)) return render(f, drafts.get(k)!);
  const c = shell("Gee");
  c.querySelector(".body")!.append(el("p", "muted", "Gee is writing from your Vault and files… (up to a minute the first time, while it reads your deck)"));
  placeCard(f.el.getBoundingClientRect());
  badge?.classList.add("busy");
  const r = await ask({ type: "gee:inline:draft", ...req(f), ...(spoken ? { spoken } : {}) });
  badge?.classList.remove("busy");
  if (r.kind === "draft") drafts.set(k, r);
  if (current === f) render(f, r);
}

// ── Say it: the founder speaks, Gee writes it down ─────────────────────────
// Recorded in Gee's offscreen page (the website never hears it); the words come
// back to edit, insert as said (free), or have Gee write the answer from them
// and the Vault (1 use).
let listening: { f: FieldCtx; t0: number; tick: ReturnType<typeof setInterval> } | null = null;
function stopListening() { if (listening) { clearInterval(listening.tick); listening = null; } }

async function sayIt(f: FieldCtx) {
  if (listening) return;
  const c = shell("Gee is listening");
  const body = c.querySelector(".body")!, row = c.querySelector(".row")!;
  body.append(el("p", "muted", "Getting the microphone ready…"));
  placeCard(f.el.getBoundingClientRect());
  const r = await ask({ type: "gee:inline:voice-start" });
  if (current !== f) { void ask({ type: "gee:inline:voice-cancel" }); return; }
  body.textContent = "";
  if (r.kind === "data" && (r.data as { needs_mic?: boolean }).needs_mic) {
    c.querySelector(".head span")!.textContent = "Gee";
    body.append(el("p", "", "Gee needs your microphone once. Chrome will ask in a new tab; after that, Say it works on every site."));
    const b = el("button", "btn", "Allow the microphone"); b.type = "button";
    b.addEventListener("click", () => { void ask({ type: "gee:inline:mic-allow" }); closeCard(); });
    row.append(b);
    return;
  }
  if (r.kind !== "ok") { body.append(el("p", "warn", r.kind === "error" ? r.message : "Sign in to Gee first: click the Gee icon in your Chrome toolbar.")); return; }
  const rec = el("div", "rec");
  rec.append(el("i"), el("span", "", "0:00"));
  body.append(rec, el("p", "", "Say your answer in your own words, as you'd tell a friend. Press Done when you've finished."));
  listening = { f, t0: Date.now(), tick: setInterval(() => {
    const s = Math.floor((Date.now() - (listening?.t0 ?? Date.now())) / 1000);
    rec.querySelector("span")!.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    if (s >= 180) void finishSaying(f);
  }, 500) };
  const done = el("button", "btn", "Done"); done.type = "button"; done.addEventListener("click", () => void finishSaying(f));
  const cancel = el("button", "btn ghost", "Cancel"); cancel.type = "button";
  cancel.addEventListener("click", () => { stopListening(); void ask({ type: "gee:inline:voice-cancel" }); closeCard(); f.el.focus(); });
  row.append(done, cancel);
}

async function finishSaying(f: FieldCtx) {
  if (!listening) return;
  stopListening();
  const c = shell("Gee");
  const body = c.querySelector(".body")!, row = c.querySelector(".row")!;
  body.append(el("p", "muted", "Writing down what you said…"));
  placeCard(f.el.getBoundingClientRect());
  const r = await ask({ type: "gee:inline:voice-stop" });
  body.textContent = "";
  if (r.kind !== "data") {
    body.append(el("p", "warn", r.kind === "error" ? r.message : "Gee couldn't write that down. Try again."));
    const again = el("button", "btn ghost", "Try again"); again.type = "button"; again.addEventListener("click", () => sayIt(f)); row.append(again);
    return;
  }
  const said = el("textarea", "said");
  said.value = (r.data as { text: string }).text;
  said.setAttribute("aria-label", "What you said");
  body.append(el("p", "muted", "What you said (fix any words Gee misheard):"), said);
  const b = (label: string, on: () => void, ghost = false) => { const x = el("button", `btn${ghost ? " ghost" : ""}`, label); x.type = "button"; x.addEventListener("click", on); row.append(x); };
  b("Write it from this (1 use)", () => { const t = said.value.trim(); if (t) void draft(f, true, t); });
  b("Insert as I said it", () => { const t = said.value.trim(); if (t) void insert(f, t, null); }, true);
}

async function insert(f: FieldCtx, text: string, answerId: string | null) {
  closeCard();
  const res = await insertText(f.el, text);
  if (!res.ok) {
    const c = shell("Gee");
    c.querySelector(".body")!.append(
      el("p", "warn", res.reason === "too_long" ? "That's longer than this box allows. Shorten it first." : "This page didn't take the text. Copy it and paste it in yourself."),
      el("p", "draft", text));
    placeCard(f.el.getBoundingClientRect());
  }
  ask({ type: "gee:inline:inserted", answer_id: answerId, answer_text: text, matched: res.ok }).catch(() => undefined);
  schedule();
}

// ── following focus ─────────────────────────────────────────────────────────
function onFocus(e: FocusEvent) {
  const path = e.composedPath();
  if (host && path.includes(host)) return;
  track(editable((path[0] as Element) ?? (e.target as Element)));
}

function track(el: Target | null) {
  if (!enabled || !el) return;
  if (current?.el === el) { schedule(); return; }
  const f = contextFor(el);
  if (!f) return;
  ensureLayer();
  closeCard();
  current = f;
  badge?.classList.remove("has");
  schedule();
  if (userDriven()) void prefetch(f);
}

function onBlur() {
  // keep the badge while focus moves into Gee's own card; hide it once focus is elsewhere
  setTimeout(() => {
    const a = document.activeElement;
    if (!current) return;
    if (a === current.el || (host && a === host) || (a && current.el.contains(a))) return;
    current = null;
    hideAll();
  }, 150);
}

function onKey(e: KeyboardEvent) {
  if (e.key === "Escape" && card) { closeCard(); e.stopPropagation(); }
  // Alt+Shift+G: open Gee's card for this box from the keyboard
  if (e.key.toLowerCase() === "g" && e.altKey && e.shiftKey && current) { e.preventDefault(); openCard(current); }
}

const onStorage = (ch: Record<string, chrome.storage.StorageChange>, area: string) => {
  if (area === "local" && "gee.inline.off" in ch) { enabled = !ch["gee.inline.off"].newValue; if (!enabled) { current = null; hideAll(); } }
};
const onUser = (e: Event) => { if (e.isTrusted) lastUserInput = Date.now(); };
const onDown = (e: PointerEvent) => { if (card && host && !e.composedPath().includes(host) && !(current && e.composedPath().includes(current.el))) closeCard(); };
const onFocusGuarded = (e: FocusEvent) => { if (cutOff()) { stop(); return; } onFocus(e); };
const onResize = () => schedule();

/** A newer Gee asks older copies to step aside. A page can send the same event, so only a
 *  copy an update has cut off from the extension obeys it. */
const onRetire = () => { if (cutOff()) stop(); };

/** Takes this copy of Gee out of the page: its listeners and its badge. */
function stop() {
  document.removeEventListener("focusin", onFocusGuarded, true);
  document.removeEventListener("focusout", onBlur, true);
  document.removeEventListener("input", schedule, true);
  document.removeEventListener("keydown", onKey, true);
  document.removeEventListener("pointerdown", onDown, true);
  document.removeEventListener("pointerdown", onUser, true);
  document.removeEventListener("keydown", onUser, true);
  document.removeEventListener("gee:retire", onRetire);
  window.removeEventListener("scroll", schedule, true);
  window.removeEventListener("resize", onResize);
  try { chrome.storage?.onChanged?.removeListener(onStorage); } catch { /* cut off already */ }
  host?.remove();
  host = null;
  current = null;
  (window as unknown as { __geeInline?: boolean }).__geeInline = false;
}

export function startInline() {
  if ((window as unknown as { __geeInline?: boolean }).__geeInline) return;
  (window as unknown as { __geeInline?: boolean }).__geeInline = true;
  // a copy from before an update (a separate script world) steps aside, and its badge goes
  document.dispatchEvent(new CustomEvent("gee:retire"));
  document.querySelectorAll("gee-inline").forEach((n) => n.remove());
  document.addEventListener("gee:retire", onRetire);
  document.addEventListener("pointerdown", onUser, true);
  document.addEventListener("keydown", onUser, true);
  chrome.storage?.local?.get("gee.inline.off").then((v) => { enabled = !v["gee.inline.off"]; }).catch(() => undefined);
  chrome.storage?.onChanged?.addListener(onStorage);
  document.addEventListener("focusin", onFocusGuarded, true);
  document.addEventListener("focusout", onBlur, true);
  document.addEventListener("input", schedule, true);
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("pointerdown", onDown, true);
  window.addEventListener("scroll", schedule, true);
  window.addEventListener("resize", onResize);
  // a box already focused when Gee arrives (e.g. the founder clicked Gee's icon while typing)
  const a = document.activeElement;
  if (a && a !== document.body) track(editable(a));
}
