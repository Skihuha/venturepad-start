// ── MyGee in the answer box ───────────────────────────────────────────────────
// Like a writing assistant: click into an application question and a small MyGee
// badge sits in the box's bottom-right corner. MyGee suggests right there:
//   • short questions (company name, website, country, amount...) get the value
//     from the founder's Vault or deck at once, free; two disagreeing values are
//     both offered and the founder picks;
//   • long questions get a saved answer that still fits (free), or a "Draft"
//     button (1 MyGee use, never spent without that click);
//   • while typing, the badge counts characters or words against the limit.
// Nothing goes into the page until the founder clicks Insert. MyGee never submits.
//
// The UI lives in a closed shadow root on its own layer (position: fixed), so the
// page can't read MyGee's suggestions or restyle them, and MyGee never changes the
// page's own elements except to insert the text the founder chose. Calls to
// VenturePrep go through the service worker; this script holds no tokens.
import { describe, fieldElement, findFields, type FieldInfo, labelElementFor } from "./fields";
import { chooseOptions, insertText, replaceBeforeCaret, textBeforeCaret } from "./insert";
import { countLine, ghostText, isOpenShortcut, looksLikeApplication, orderOptions, type Picks, shortcutMatches, slashAt, type Style } from "./assist-core";
import { SITE_URL } from "../lib/config";
import { FEEDBACK_REASONS, type AssistSettings, type FeedbackReason, type InlineReply, type InlineRequest } from "../shared/messages";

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
// move focus by script; MyGee only fetches and pops up a suggestion after a real click or key.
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
  box-shadow: 0 8px 28px rgba(15,20,25,.22); border: 1px solid #E3E8E3; font-size: 14px; line-height: 1.45; overflow: hidden;
  display: flex; flex-direction: column; }
.card > .head, .card > .row { flex: none; }
.card:focus { outline: none; }
.head { display: flex; align-items: center; gap: 8px; padding: 8px 8px 8px 12px; border-bottom: 1px solid #EEF1EE; font-weight: 600; }
.head svg { width: 22px; height: 22px; flex: none; }
.head .x { margin-left: auto; width: 32px; height: 32px; border: 0; background: none; font-size: 20px; cursor: pointer; border-radius: 8px; color: #555; }
.head .x:hover { background: #F2F4F2; }
.body { padding: 10px 12px; max-height: 420px; overflow: auto; flex: 1 1 auto; min-height: 0; }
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
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0; }
.btn.chip { font-weight: 500; font-size: 13px; padding: 0 12px; border-color: #C9D8C9; color: #1F3A20; }
.btn.chip[aria-pressed="true"] { background: #E7F4E4; border-color: #2F7D32; color: #1F3A20; font-weight: 600; }
.said { width: 100%; min-height: 90px; border: 1px solid #DCE5DC; border-radius: 8px; padding: 8px 10px; font: inherit; font-size: 14px; resize: vertical; margin: 0 0 6px; }
.rec { display: flex; align-items: center; gap: 8px; margin: 4px 0 8px; font-weight: 600; }
.rec i { width: 10px; height: 10px; border-radius: 50%; background: #C62828; animation: blink 1.2s ease-in-out infinite; }
@keyframes blink { 50% { opacity: .25; } }
@media (prefers-reduced-motion: reduce) { .rec i { animation: none; } }
a { color: #2F7D32; }
.opt { display: block; width: 100%; text-align: left; border: 1px solid #DCE5DC; background: #fff; border-radius: 10px; padding: 8px 10px; margin: 0 0 8px; cursor: pointer; font: inherit; color: inherit; }
.opt.on { border-color: #2F7D32; background: #F3FAF3; box-shadow: inset 3px 0 0 #2F7D32; }
.opt:focus-visible { outline: 2px solid #2F7D32; outline-offset: 1px; }
.opt-top { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; margin-bottom: 4px; }
.opt-top small { color: #5B6470; font-size: 12px; }
.opt-top small.over { color: #9B1C1C; font-weight: 600; }
.opt-text { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; white-space: pre-wrap; font-size: 13px; color: #27303A; }
.opt.on .opt-text { display: block; -webkit-line-clamp: unset; }
.opt.slash { display: flex; gap: 10px; align-items: center; min-height: 40px; margin: 0 0 6px; }
.pick.on { border-color: #2F7D32; background: #F3FAF3; }
kbd { font: 12px ui-monospace, SFMono-Regular, Menlo, monospace; background: #EEF1EE; border-radius: 6px; padding: 2px 6px; color: #1B4D1E; }
.hint { font-size: 12px; color: #1B4D1E; background: #EEF5EE; border-radius: 8px; padding: 6px 8px; margin: 8px 0 0; }
.ghost-text { position: fixed; z-index: 2147483645; pointer-events: none; align-items: center; gap: 8px; color: #8A939C; white-space: nowrap; overflow: hidden; }
.ghost-text .g-text { overflow: hidden; text-overflow: ellipsis; }
.ghost-text .g-key { flex: none; font: 600 12px system-ui, sans-serif; line-height: 18px; color: #1B4D1E; background: #EEF5EE; border: 1px solid #CFE3CF; border-radius: 5px; padding: 0 5px; }
.card.fill { top: 12px; right: 12px; width: 340px; }
.card.fill .body { max-height: 60vh; }
`;

/** MyGee's face as an SVG node: parsed once from the build-time markup, never from page or server text. */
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
  // closed: the page can't reach in and read MyGee's suggestions (test builds open it for the browser tests)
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
  badge.setAttribute("aria-label", "MyGee: help with this answer");
  badge.title = "MyGee: help with this answer";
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
  hideGhost();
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
  placeGhost();
}
const schedule = () => { if (!raf) raf = requestAnimationFrame(place); };

/** Puts the card next to its box: below when it fits, else above; when neither side has
 *  room, on the roomier side with its body scrolling. Never off the screen. */
function placeCard(r?: DOMRect) {
  if (!card) return;
  const rect = r ?? cardFor?.getBoundingClientRect();
  if (!rect) return;
  const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
  const w = Math.min(340, vw - 16);
  const gap = 8;
  // above the box means above its question too: the founder needs to read it
  const top0 = questionTop(rect);
  const roomBelow = vh - rect.bottom - gap * 2, roomAbove = top0 - gap * 2;
  card.style.maxHeight = "";
  const h = card.scrollHeight || 220;
  const side = h <= roomBelow ? "below" : h <= roomAbove ? "above" : roomBelow >= roomAbove ? "below" : "above";
  const room = Math.max(160, side === "below" ? roomBelow : roomAbove);
  if (h > room) card.style.maxHeight = `${room}px`;
  const shown = Math.min(h, room);
  const top = side === "below" ? rect.bottom + gap : top0 - gap - shown;
  card.style.top = `${Math.max(gap, Math.min(vh - shown - gap, top))}px`;
  card.style.left = `${Math.max(gap, Math.min(vw - w - gap, rect.right - w))}px`;
  card.dataset.side = side;
}
/** The top of the box's question label when it sits just above the box, else the box's top. */
const labels = new WeakMap<HTMLElement, Element | null>();
function questionTop(rect: DOMRect): number {
  if (!cardFor) return rect.top;
  if (!labels.has(cardFor)) { let l: Element | null = null; try { l = labelElementFor(cardFor); } catch { /* none */ } labels.set(cardFor, l); }
  const l = labels.get(cardFor);
  if (!l || !l.isConnected) return rect.top;
  const lr = l.getBoundingClientRect();
  // only a label above the box and close to it (not one beside it or far up the page)
  if (!lr.height || lr.top >= rect.top || rect.top - lr.top > 160 || lr.right < rect.left - 40 || lr.left > rect.right) return rect.top;
  return lr.top;
}
/** The box the card belongs to, and a watcher that re-places the card when its content changes size. */
let cardFor: HTMLElement | null = null;
const cardSize = typeof ResizeObserver === "function" ? new ResizeObserver(() => { if (card && !placing) { placing = true; requestAnimationFrame(() => { placing = false; placeCard(); }); } }) : null;
let placing = false;

// ── talking to MyGee (through the service worker) ─────────────────────────────
const STALE: InlineReply = { kind: "error", message: "MyGee was updated. Reload this page to use the new MyGee here." };
/** After an update or reload of the extension, a copy left in an open page is cut off from it. */
const cutOff = () => { try { return !chrome.runtime?.id; } catch { return true; } };
function ask(msg: InlineRequest): Promise<InlineReply> {
  if (cutOff()) { setTimeout(stop, 4000); return Promise.resolve(STALE); }
  let sent: Promise<unknown>;
  try { sent = chrome.runtime.sendMessage(msg); } catch { setTimeout(stop, 4000); return Promise.resolve(STALE); }
  return sent.then((r) => (r ?? { kind: "error", message: "MyGee didn't answer. Try again." }) as InlineReply,
    () => ({ kind: "error", message: "MyGee was updated or restarted. Reload this page to use it here." }) as InlineReply);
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
  // a short, empty box with a value MyGee knows: show it right away, like a typing suggestion,
  // but only on a funder VenturePrep knows (or one the founder checked before). Elsewhere
  // the badge shows a dot and the founder opens the card.
  const trusted = s.kind === "suggest" && (s.funder?.status === "known" || s.funder?.status === "seen");
  if (current === f && s.kind === "suggest" && s.direct && trusted && !f.long && !valueOf(f.el).trim() && !card && userDriven()) openCard(f);
}

// ── the card ────────────────────────────────────────────────────────────────
function closeCard() {
  if (card) cardSize?.unobserve(card);
  card?.remove(); card = null; view = null; cardFor = null;
  if (listening) { stopListening(); void ask({ type: "gee:inline:voice-cancel" }); }
}

function shell(title: string): HTMLDivElement {
  view = null;
  if (listening) { stopListening(); void ask({ type: "gee:inline:voice-cancel" }); }
  const anchor = current?.el ?? cardFor;
  // the card that's already open changes in place (same spot, same box), so "Show the 3
  // options" or "Write again" never opens a second card somewhere else
  if (card && card.isConnected && anchor && anchor === cardFor) {
    // a button in the card was pressed: keep focus in the card while it changes, or the
    // page would think the founder left the box and MyGee would close
    const hadFocus = !!root?.activeElement && card.contains(root.activeElement);
    card.replaceChildren();
    if (hadFocus) card.focus({ preventScroll: true });
  } else {
    closeCard();
    card = document.createElement("div");
    card.className = "card";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", "MyGee's suggestion");
    card.tabIndex = -1;
    card.addEventListener("mousedown", (e) => { if (!(e.target as Element).closest("button")) e.preventDefault(); });
    root!.append(card);
    cardSize?.observe(card);
  }
  cardFor = anchor ?? null;
  const head = el("div", "head");
  const x = el("button", "x", "×");
  x.type = "button";
  x.setAttribute("aria-label", "Close");
  x.addEventListener("click", () => { closeCard(); current?.el.focus(); });
  head.append(face(), el("span", "", title), x);
  const body = el("div", "body");
  body.setAttribute("aria-live", "polite");
  card.append(head, body, el("div", "row"));
  raise(); // above anything the page opened since
  placeCard();
  return card;
}

function render(f: FieldCtx, s: InlineReply) {
  const c = shell("MyGee");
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
    line("", "Sign in to MyGee to get suggestions here.");
    line("muted", "Click the MyGee icon in your Chrome toolbar, then sign in.");
    btn("Open MyGee", () => ask({ type: "gee:inline:open-panel" }).then((r) => { if (r.kind === "error") line("muted", r.message); }));
  } else if (s.kind === "error") {
    line("warn", s.message);
    btn("Try again", () => { suggestions.delete(key(f)); openCard(f); }, true);
  } else if (s.kind === "options") {
    return renderOptions(f, s);
  } else if (s.kind === "suggest") {
    if (s.funder) funder = s.funder;
    const empty = !valueOf(f.el).trim();
    const pickButtons: HTMLButtonElement[] = [];
    if (s.direct) {
      line("muted", s.direct.values.length > 1 ? `Your files give different answers for ${s.direct.label.toLowerCase()}. Pick the right one (and fix the other in your Vault):` : `From your Vault:`);
      for (const v of s.direct.values) {
        const b = document.createElement("button");
        b.type = "button"; b.className = "pick";
        const span = el("span", "", v.value);
        span.append(el("small", "", v.from));
        b.append(span);
        b.addEventListener("click", () => insert(f, v.value, null));
        onHover(b, () => { sel = pickButtons.indexOf(b); markPicks(); });
        pickButtons.push(b);
        body.append(b);
      }
      if (empty) hint(body, s.direct.values.length === 1 && f.el.tagName === "INPUT" ? "Tab puts it in · Esc closes · type // in any box" : "↓ ↑ choose · Enter or Tab puts it in · Esc closes");
      void ask({ type: "gee:inline:event", name: "gee_help_shown", props: { kind: "fact" } });
    }
    const markPicks = () => pickButtons.forEach((b, i) => b.classList.toggle("on", i === sel));
    if (s.saved) {
      line("muted", "An answer you approved before for a similar question:");
      const p = document.createElement("p"); p.className = "draft"; p.textContent = s.saved.answer; body.append(p);
      btn(empty ? "Insert" : "Replace my text", () => insert(f, s.saved!.answer, null));
    }
    if (!s.direct && !s.saved) {
      if (s.can_draft) line("", f.long ? "MyGee can draft this answer from your files for you to edit." : "MyGee can write this from your files.");
      else line("", s.missing.length ? `Your Vault doesn't have this yet (${s.missing.join(", ").toLowerCase()}). Add it to your Founder Vault and MyGee will use it.` : "Your Vault doesn't cover this question yet.");
    }
    if (s.can_draft && s.pages.length && !s.direct) line("muted", `MyGee would write from: ${s.pages.join("; ")}`);
    else if (s.basis) line("muted", s.basis);
    for (const g of s.gaps.slice(0, 2)) line("note", g);
    // short boxes too: "Raising" or "Post-money valuation" can need a sentence from the deck
    if (s.can_draft && f.long) btn(optionCache.has(key(f)) ? "Show the 3 options" : "Write 3 options", () => void showOptions(f), !!(s.direct || s.saved));
    else if (s.can_draft && !s.direct && !s.saved) btn(drafts.has(key(f)) ? "Show my draft" : "Write it", () => draft(f));
    if (f.long) btn("Say it", () => sayIt(f), true);
    if (s.can_draft && isApplication()) line("muted", "One MyGee use covers every answer on this application.");
    if (pickButtons.length && empty) { sel = 0; markPicks(); view = { kind: "picks", count: pickButtons.length, act: (i) => pickButtons[i]?.click(), mark: markPicks }; }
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
    btn("Write again", () => { drafts.delete(key(f)); draft(f, true); }, true);
    if (f.long) btn("Say it instead", () => sayIt(f), true);
  } else if (s.kind === "insufficient") {
    line("", s.message);
    if (s.missing.length) line("muted", `Missing: ${s.missing.join(", ")}`);
    for (const g of s.gaps) line("note", g);
    line("muted", "Or say the answer in your own words and MyGee will write it up.");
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
  const c = shell("MyGee");
  c.querySelector(".body")!.append(el("p", "muted", "MyGee is looking in your Vault…"));
  placeCard(f.el.getBoundingClientRect());
  if (!suggestions.has(k)) suggestions.set(k, await ask({ type: "gee:inline:suggest", ...req(f) }));
  if (current === f) render(f, suggestions.get(k)!);
}

async function draft(f: FieldCtx, again = false, spoken = "") {
  const k = key(f);
  if (!again && !spoken && drafts.has(k)) return render(f, drafts.get(k)!);
  const c = shell("MyGee");
  c.querySelector(".body")!.append(el("p", "muted", "MyGee is writing from your Vault and files… (up to a minute the first time, while it reads your deck)"));
  placeCard(f.el.getBoundingClientRect());
  badge?.classList.add("busy");
  const r = await ask({ type: "gee:inline:draft", ...req(f), ...(spoken ? { spoken } : {}) });
  badge?.classList.remove("busy");
  if (r.kind === "draft") drafts.set(k, r);
  if (current === f) render(f, r);
}

// ── Say it: the founder speaks, MyGee writes it down ─────────────────────────
// Recorded in MyGee's offscreen page (the website never hears it); the words come
// back to edit, insert as said (free), or have MyGee write the answer from them
// and the Vault (1 use).
let listening: { f: FieldCtx; t0: number; tick: ReturnType<typeof setInterval> } | null = null;
function stopListening() { if (listening) { clearInterval(listening.tick); listening = null; } }

async function sayIt(f: FieldCtx) {
  if (listening) return;
  const c = shell("MyGee is listening");
  const body = c.querySelector(".body")!, row = c.querySelector(".row")!;
  body.append(el("p", "muted", "Getting the microphone ready…"));
  placeCard(f.el.getBoundingClientRect());
  const r = await ask({ type: "gee:inline:voice-start" });
  if (current !== f) { void ask({ type: "gee:inline:voice-cancel" }); return; }
  body.textContent = "";
  if (r.kind === "data" && (r.data as { needs_mic?: boolean }).needs_mic) {
    c.querySelector(".head span")!.textContent = "MyGee";
    body.append(el("p", "", "MyGee needs your microphone once. Chrome will ask in a new tab; after that, Say it works on every site."));
    const b = el("button", "btn", "Allow the microphone"); b.type = "button";
    b.addEventListener("click", () => { void ask({ type: "gee:inline:mic-allow" }); closeCard(); });
    row.append(b);
    return;
  }
  if (r.kind !== "ok") { body.append(el("p", "warn", r.kind === "error" ? r.message : "Sign in to MyGee first: click the MyGee icon in your Chrome toolbar.")); return; }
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
  const c = shell("MyGee");
  const body = c.querySelector(".body")!, row = c.querySelector(".row")!;
  body.append(el("p", "muted", "Writing down what you said…"));
  placeCard(f.el.getBoundingClientRect());
  const r = await ask({ type: "gee:inline:voice-stop" });
  body.textContent = "";
  if (r.kind !== "data") {
    body.append(el("p", "warn", r.kind === "error" ? r.message : "MyGee couldn't write that down. Try again."));
    const again = el("button", "btn ghost", "Try again"); again.type = "button"; again.addEventListener("click", () => sayIt(f)); row.append(again);
    return;
  }
  const said = el("textarea", "said");
  said.value = (r.data as { text: string }).text;
  said.setAttribute("aria-label", "What you said");
  body.append(el("p", "muted", "What you said (fix any words MyGee misheard):"), said);
  const b = (label: string, on: () => void, ghost = false) => { const x = el("button", `btn${ghost ? " ghost" : ""}`, label); x.type = "button"; x.addEventListener("click", on); row.append(x); };
  b("Write it from this", () => { const t = said.value.trim(); if (t) void draft(f, true, t); });
  b("Insert as I said it", () => { const t = said.value.trim(); if (t) void insert(f, t, null); }, true);
}

async function insert(f: FieldCtx, text: string, answerId: string | null) {
  closeCard();
  const res = await insertText(f.el, text);
  if (!res.ok) {
    const c = shell("MyGee");
    c.querySelector(".body")!.append(
      el("p", "warn", res.reason === "too_long" ? "That's longer than this box allows. Shorten it first." : "This page didn't take the text. Copy it and paste it in yourself."),
      el("p", "draft", text));
    placeCard(f.el.getBoundingClientRect());
  }
  void ask({ type: "gee:inline:inserted", answer_id: answerId, answer_text: text, matched: res.ok }).then((r) => {
    // after the 5th answer (and the 25th, 75th): how are MyGee's answers?
    if (r.kind === "feedback" && res.ok && !card) feedbackCard(f, r.round, r.answer_ids);
  }, () => undefined);
  if (res.ok) void ask({ type: "gee:inline:event", name: "gee_inserted_inline", props: { kind: f.long ? "answer" : "fact" } });
  hideGhost();
  schedule();
}

// ── MyGee asks how its answers are (after 5, 25 and 75 used answers) ──────────
// What the founder says becomes standing guidance for every later answer; they can
// change it in the popup ("Your wishes"). Nothing here is shown to anyone else.
function feedbackCard(f: FieldCtx, round: number, answerIds: string[]) {
  const c = shell("How are MyGee's answers?");
  c.closest(".card")?.setAttribute("data-feedback", String(round));
  const body = c.querySelector(".body")!, row = c.querySelector(".row")!;
  void ask({ type: "gee:inline:event", name: "gee_feedback_shown", props: { round } });
  body.append(el("p", "", round === 1
    ? "You've used 5 of MyGee's answers. Tell MyGee what to change, and every answer after this follows it."
    : "A quick check: are MyGee's answers still what you want? What you say shapes every answer after this."));
  let verdict: "good" | "mixed" | "poor" | null = null;
  const picked = new Set<FeedbackReason>();
  const verdicts = el("div", "chips");
  verdicts.setAttribute("role", "group"); verdicts.setAttribute("aria-label", "How are the answers?");
  const vb: HTMLButtonElement[] = [];
  for (const [k, label] of [["good", "Spot on"], ["mixed", "Some miss"], ["poor", "Not good"]] as const) {
    const b = el("button", "btn ghost chip", label); b.type = "button"; b.dataset.verdict = k; b.setAttribute("aria-pressed", "false");
    b.addEventListener("click", () => {
      verdict = k; for (const x of vb) x.setAttribute("aria-pressed", String(x === b)); send.disabled = false;
      // what to change only matters when something missed
      why.hidden = k === "good";
      if (k === "good") { picked.clear(); for (const c of Array.from(reasons.children)) c.setAttribute("aria-pressed", "false"); }
    });
    vb.push(b); verdicts.append(b);
  }
  const reasons = el("div", "chips");
  reasons.setAttribute("role", "group"); reasons.setAttribute("aria-label", "What to change");
  for (const r of FEEDBACK_REASONS) {
    const b = el("button", "btn ghost chip", r.label); b.type = "button"; b.dataset.reason = r.key; b.setAttribute("aria-pressed", "false");
    b.addEventListener("click", () => { if (picked.has(r.key)) picked.delete(r.key); else picked.add(r.key); b.setAttribute("aria-pressed", String(picked.has(r.key))); });
    reasons.append(b);
  }
  const note = el("textarea", "said");
  note.maxLength = 600; note.rows = 3;
  note.placeholder = "e.g. Always mention our pilot with Kisumu County. Don't use the word \"innovative\".";
  note.setAttribute("aria-label", "Anything MyGee should always include or avoid?");
  const why = el("div", "");
  why.hidden = true;
  why.append(el("p", "muted", "What should change? (pick any)"), reasons);
  body.append(verdicts, why, el("p", "muted", "Anything MyGee should always include or avoid?"), note);
  const send = el("button", "btn", "Send"); send.type = "button"; send.disabled = true;
  const skip = el("button", "btn ghost", "Not now"); skip.type = "button";
  skip.addEventListener("click", () => { closeCard(); f.el.focus(); });
  send.addEventListener("click", async () => {
    if (!verdict) return;
    send.disabled = true; send.textContent = "Sending…";
    const r = await ask({ type: "gee:inline:feedback", body: { verdict, reasons: [...picked], note: note.value.trim() || undefined, answer_ids: answerIds } });
    const c2 = shell("Thank you");
    const b2 = c2.querySelector(".body")!;
    if (r.kind === "ok") {
      b2.append(el("p", "", picked.size || note.value.trim()
        ? "MyGee will follow this in every answer from now on. You can change it any time: MyGee's menu › Your wishes for answers."
        : "Good to hear. MyGee will keep writing this way."));
    } else b2.append(el("p", "warn", r.kind === "error" ? r.message : "Sign in to MyGee to send this."));
    placeCard(f.el.getBoundingClientRect());
  });
  row.append(send, skip);
  placeCard(f.el.getBoundingClientRect());
}

// ── MyGee writes as soon as you click (applications) ──────────────────────────
// On an application, clicking into a box is the request: short boxes show the
// value from the Vault (grey text inside the box, Tab takes it, or pick below);
// long boxes show three ways to answer, written ahead while the founder reads.
// One MyGee use covers the whole application (the server counts it). Elsewhere
// MyGee waits for its face, "//" or the right-click menu. Nothing goes in without
// a key or a click, and MyGee never submits.
let settings: AssistSettings = { auto: true, autodraft: true, slash: true, hidden: [], paused: false };
const optionCache = new Map<string, InlineReply>(); // per question: options, insufficient or error
const inflight = new Map<string, Promise<InlineReply>>();
let view: { kind: "options" | "picks" | "slash"; count: number; act: (i: number) => void; mark: () => void } | null = null;
let sel = 0;
let ghost: HTMLDivElement | null = null;
let slash: { f: FieldCtx; query: string; len: number } | null = null;
let appCache: { at: number; yes: boolean } | null = null;
let ahead = false;
let signedOutShown = false;
let filling = false;
let fillCard: HTMLDivElement | null = null;
let hints = 0;
let picks: Picks = {};

async function loadSettings() {
  const r = await ask({ type: "gee:inline:settings" });
  if (r.kind === "data") settings = r.data as AssistSettings;
  try {
    const v = await chrome.storage.local.get(["gee.hints", "gee.style.picks"]);
    hints = Number(v["gee.hints"] ?? 0);
    picks = (v["gee.style.picks"] as Picks | undefined) ?? {};
  } catch { /* cut off */ }
}

/** VenturePrep's own site has its own MyGee; only the practice form there gets this one. */
const ownSite = () => { try { const u = new URL(SITE_URL); return location.host.replace(/^www\./, "") === u.host.replace(/^www\./, "") && !location.pathname.startsWith("/gee/try"); } catch { return false; } };
const blockedHere = () => settings.paused || settings.hidden.includes(location.hostname) || ownSite();

function isApplication(): boolean {
  if (appCache && Date.now() - appCache.at < 5000) return appCache.yes;
  const fs = findFields(document).filter((f) => f.label && f.label.length >= 2 && !f.accepts_file);
  const long = fs.filter((f) => f.tag === "textarea" || (f.tag !== "input" && f.tag !== "select" && f.type === "")).length;
  const headings = Array.from(document.querySelectorAll("h1,h2,h3,legend")).slice(0, 12).map((h) => h.textContent ?? "").join(" ").slice(0, 600);
  const yes = looksLikeApplication({ host: location.hostname, path: location.pathname, title: document.title, headings, questions: fs.length, long });
  appCache = { at: Date.now(), yes };
  return yes;
}
const codeEditor = (el: Element) => !!el.closest(".cm-editor,.CodeMirror,.monaco-editor,.ace_editor,pre,code,[data-gramm='false'][spellcheck='false']");

function getSuggest(f: FieldCtx): Promise<InlineReply> {
  const k = key(f);
  if (suggestions.has(k)) return Promise.resolve(suggestions.get(k)!);
  return ask({ type: "gee:inline:suggest", ...req(f) }).then((r) => { if (r.kind !== "error") suggestions.set(k, r); return r; });
}
function getOptions(f: FieldCtx, opts: { ahead?: boolean; again?: boolean } = {}): Promise<InlineReply> {
  const k = key(f);
  if (opts.again) optionCache.delete(k);
  if (optionCache.has(k)) return Promise.resolve(optionCache.get(k)!);
  if (inflight.has(k)) return inflight.get(k)!;
  const p = ask({ type: "gee:inline:draft", ...req(f), options: true, ...(opts.ahead ? { ahead: true } : {}) }).then((r) => {
    inflight.delete(k);
    // errors aren't kept: the next click asks again
    if (r.kind === "options" || r.kind === "insufficient" || r.kind === "draft") optionCache.set(k, r);
    return r;
  });
  inflight.set(k, p);
  return p;
}

/** The founder clicked (or tabbed) into a box. */
async function onEngage(f: FieldCtx) {
  if (filling || blockedHere()) return;
  if (!settings.auto || !isApplication()) { void prefetch(f); return; }
  const r = await getSuggest(f);
  if (current !== f) return;
  if (r.kind === "signed_out") { if (!signedOutShown) { signedOutShown = true; render(f, r); } return; }
  if (r.kind !== "suggest") { render(f, r); return; }
  if (r.funder) funder = r.funder;
  const empty = !valueOf(f.el).trim();
  if (!f.long) {
    if (r.direct && empty) { showGhost(f, r.direct.values.map((v) => v.value)); render(f, r); }
    else badge?.classList.toggle("has", !!r.direct || !!r.saved);
    return;
  }
  if (!empty) { badge?.classList.toggle("has", true); return; }
  if (!r.can_draft) { render(f, r); return; }
  if (!settings.autodraft) { render(f, r); return; }
  await showOptions(f);
  startAhead(f);
}

/** Three ways to answer this box: shown when ready (already written ahead, or now). */
async function showOptions(f: FieldCtx, again = false) {
  const k = key(f);
  if (!optionCache.has(k) || again) {
    const c = shell("MyGee");
    c.querySelector(".body")!.append(el("p", "muted", inflight.has(k) && !again ? "MyGee is finishing three ways to answer this…" : "MyGee is writing three ways to answer this from your files… (a few seconds)"));
    placeCard(f.el.getBoundingClientRect());
    badge?.classList.add("busy");
  }
  const r = await getOptions(f, { again });
  badge?.classList.remove("busy");
  if (current !== f) return;
  render(f, r);
}

/** Once per page: write the other long answers in the background (two at a time). */
function startAhead(from: FieldCtx) {
  if (ahead || !settings.autodraft) return;
  ahead = true;
  const queue: FieldCtx[] = [];
  for (const info of findFields(document)) {
    if (queue.length >= 12) break;
    const node = fieldElement(info.field_id);
    const t = node ? editable(node) : null;
    if (!t || t === from.el || valueOf(t).trim()) continue;
    const f = contextFor(t);
    if (f && f.long) queue.push(f);
  }
  const next = async (): Promise<void> => {
    const f = queue.shift();
    if (!f) return;
    await getOptions(f, { ahead: true });
    return next();
  };
  void Promise.all([next(), next()]);
}

// ── the three options card ──────────────────────────────────────────────────
function renderOptions(f: FieldCtx, s: Extract<InlineReply, { kind: "options" }>) {
  const c = shell("MyGee · 3 ways to answer");
  const body = c.querySelector(".body")!, row = c.querySelector(".row")!;
  const list = orderOptions(s.options, picks);
  sel = 0;
  const empty = !valueOf(f.el).trim();
  const buttons: HTMLButtonElement[] = [];
  const detail = el("div", "detail");
  list.forEach((o, i) => {
    const b = el("button", "opt");
    b.type = "button";
    const top = el("span", "opt-top");
    top.append(el("strong", "", o.label), el("small", o.within_limit ? "" : "over", countLine(o.word_count, o.character_count, f.limits) + (o.within_limit ? "" : " · over the limit")));
    b.append(top, el("span", "opt-text", o.answer));
    onHover(b, () => { sel = i; mark(); });
    b.addEventListener("click", () => choose(i));
    buttons.push(b);
    body.append(b);
  });
  body.append(detail);
  function mark() {
    buttons.forEach((b, i) => { b.classList.toggle("on", i === sel); b.setAttribute("aria-selected", String(i === sel)); });
    detail.textContent = "";
    const o = list[sel];
    if (o.missing.length) detail.append(el("p", "note", `Not in your Vault, so left in [brackets]: ${o.missing.slice(0, 3).join("; ")}`));
    for (const w of o.warnings.slice(0, 2)) detail.append(el("p", "warn", w));
  }
  function choose(i: number) {
    const o = list[i];
    picks = { ...picks, [o.style]: (picks[o.style as Style] ?? 0) + 1 };
    void chrome.storage.local.set({ "gee.style.picks": picks }).catch(() => undefined);
    void ask({ type: "gee:inline:event", name: "gee_option_picked", props: { style: o.style, rank: i } });
    void insert(f, o.answer, o.answer_id);
  }
  mark();
  if (s.pages.length) body.append(el("p", "muted", `From your files: ${s.pages.slice(0, 3).join("; ")}`));
  if (s.charged) body.append(el("p", "muted", "One MyGee use covers every answer on this application."));
  for (const g of s.gaps.slice(0, 1)) body.append(el("p", "note", g));
  hint(body, "Tab inserts the highlighted answer · ↓ ↑ choose · Esc closes · type // in any box");
  const btn = (label: string, on: () => void, ghostBtn = false) => { const x = el("button", `btn${ghostBtn ? " ghost" : ""}`, label); x.type = "button"; x.addEventListener("click", on); row.append(x); return x; };
  btn(empty ? "Insert" : "Replace my text", () => choose(sel));
  btn("Write again", () => void showOptions(f, true), true);
  if (f.long) btn("Say it", () => sayIt(f), true);
  if (isApplication()) btn("Fill the whole form", () => void fillAll(), true);
  view = { kind: "options", count: list.length, act: choose, mark };
  void ask({ type: "gee:inline:event", name: "gee_options_shown", props: { n: list.length } });
  void ask({ type: "gee:inline:event", name: "gee_help_shown", props: { kind: "options" } });
}

/** A tip at the bottom of MyGee's card, the first few times. */
/** Hover picks an option only when the mouse really moves: Chrome sends a mouse-over when a
 *  card appears under a still cursor, which would move the highlight behind the founder's back. */
function onHover(b: HTMLElement, pick: () => void) {
  b.addEventListener("mousemove", (e) => { if (e.isTrusted && (e.movementX || e.movementY)) pick(); });
}

function hint(body: Element, text: string) {
  if (hints >= 3) return;
  hints += 1;
  void chrome.storage.local.set({ "gee.hints": hints }).catch(() => undefined);
  body.append(el("p", "hint", text));
}

// ── grey text inside a short box ────────────────────────────────────────────
function showGhost(f: FieldCtx, values: string[]) {
  hideGhost();
  if (f.el.tagName !== "INPUT" || !root) return;
  const text = ghostText(valueOf(f.el), values);
  if (!text) return;
  ghost = el("div", "ghost-text");
  ghost.append(el("span", "g-text", text), el("span", "g-key", "Tab"));
  root.append(ghost);
  placeGhost();
}
function placeGhost() {
  if (!ghost || !current) return;
  if (valueOf(current.el).trim()) { hideGhost(); return; }
  const r = current.el.getBoundingClientRect();
  const cs = getComputedStyle(current.el);
  const padL = parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
  Object.assign(ghost.style, {
    top: `${r.top}px`, left: `${r.left + padL}px`, height: `${r.height}px`, width: `${Math.max(40, r.width - padL - 40)}px`,
    lineHeight: `${r.height}px`, fontSize: cs.fontSize, fontFamily: cs.fontFamily, display: "flex",
  });
}
function hideGhost() { ghost?.remove(); ghost = null; }
async function takeGhost(f: FieldCtx) {
  const text = ghost?.querySelector(".g-text")?.textContent ?? "";
  hideGhost();
  if (text) { void ask({ type: "gee:inline:event", name: "gee_shortcut_used", props: { kind: "tab" } }); await insert(f, text, null); }
}

// ── "//" in any box ─────────────────────────────────────────────────────────
function onTyped(e: Event) {
  schedule();
  if (!e.isTrusted || !current || filling) return;
  const f = current;
  if (valueOf(f.el).trim()) hideGhost(); else if (!ghost) { const s = suggestions.get(key(f)); if (s?.kind === "suggest" && s.direct && !f.long) showGhost(f, s.direct.values.map((v) => v.value)); }
  if (settings.slash && !blockedHere() && !codeEditor(f.el)) {
    const tok = slashAt(textBeforeCaret(f.el));
    if (tok) { slash = { f, query: tok.query, len: 2 + tok.query.length }; renderSlash(); return; }
  }
  if (slash) { slash = null; closeCard(); return; }
  // the founder is writing it themselves: get out of the way (MyGee's face brings the card back)
  if (card && view && view.kind !== "slash" && valueOf(f.el).trim()) closeCard();
}

function renderSlash() {
  if (!slash) return;
  const s = slash;
  const c = shell("MyGee shortcuts");
  const body = c.querySelector(".body")!;
  const list = shortcutMatches(s.query).slice(0, 7);
  sel = 0;
  const buttons: HTMLButtonElement[] = [];
  if (!list.length) body.append(el("p", "muted", `No shortcut starts with //${s.query}. Try //co, //web or //write.`));
  list.forEach((sc, i) => {
    const b = el("button", "opt slash");
    b.type = "button";
    b.append(el("kbd", "", `//${sc.code}`), el("span", "", sc.label));
    onHover(b, () => { sel = i; mark(); });
    b.addEventListener("click", () => void run(i));
    buttons.push(b);
    body.append(b);
  });
  function mark() { buttons.forEach((b, i) => b.classList.toggle("on", i === sel)); }
  async function run(i: number) {
    const sc = list[i];
    slash = null;
    await replaceBeforeCaret(s.f.el, s.len, "");
    void ask({ type: "gee:inline:event", name: "gee_shortcut_used", props: { kind: sc.code } });
    if (sc.kind === "fill") { closeCard(); return void fillAll(); }
    if (sc.kind === "write") {
      if (!s.f.long) return void draft(s.f);
      return void showOptions(s.f);
    }
    const r = await ask({ type: "gee:inline:suggest", question: sc.question!, help: "", page_url: location.href, top_url: topUrl(), field: { tag: "input", type: "text" } });
    if (r.kind !== "suggest") return render(s.f, r);
    if (!r.direct?.values.length) {
      const c2 = shell("MyGee");
      c2.querySelector(".body")!.append(el("p", "", `Your Vault doesn't have your ${sc.label.toLowerCase()} yet. Add it in your Founder Vault and //${sc.code} will fill it.`));
      return placeCard(s.f.el.getBoundingClientRect());
    }
    if (r.direct.values.length === 1) { closeCard(); await replaceBeforeCaret(s.f.el, 0, r.direct.values[0].value); schedule(); return; }
    // two values in the files: the founder picks
    const c3 = shell("MyGee");
    const b3 = c3.querySelector(".body")!;
    b3.append(el("p", "muted", `Your files give different answers for ${r.direct.label.toLowerCase()}. Pick one:`));
    for (const v of r.direct.values) {
      const p = el("button", "pick"); p.type = "button"; p.append(el("span", "", v.value));
      p.addEventListener("click", async () => { closeCard(); await replaceBeforeCaret(s.f.el, 0, v.value); });
      b3.append(p);
    }
    placeCard(s.f.el.getBoundingClientRect());
  }
  if (list.length) hint(body, "↓ ↑ choose · Enter or Tab picks · Esc closes");
  mark();
  view = { kind: "slash", count: list.length, act: (i) => void run(i), mark };
  placeCard(s.f.el.getBoundingClientRect());
}

/** Keys while MyGee's card or grey text is showing. Only when MyGee has something to offer:
 *  options and picks take Tab and the arrows only in an empty box, so typing is never hijacked. */
function onAssistKey(e: KeyboardEvent): boolean {
  if (!current || e.altKey || e.ctrlKey || e.metaKey || !e.isTrusted) return false;
  const empty = !valueOf(current.el).trim();
  const live = view && card && (view.kind === "slash" || empty);
  if (live && view!.count > 0) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { sel = (sel + (e.key === "ArrowDown" ? 1 : view!.count - 1)) % view!.count; view!.mark(); return true; }
    if ((e.key === "Tab" && !e.shiftKey) || (e.key === "Enter" && (view!.kind !== "picks" || current.el.tagName !== "TEXTAREA"))) {
      if (view!.kind !== "slash") void ask({ type: "gee:inline:event", name: "gee_shortcut_used", props: { kind: e.key === "Tab" ? "tab" : "enter" } });
      view!.act(sel);
      return true;
    }
  }
  if (ghost && empty && e.key === "Tab" && !e.shiftKey) { void takeGhost(current); return true; }
  if (e.key === "Escape" && slash) { slash = null; closeCard(); return true; }
  return false;
}

// ── Fill this application ───────────────────────────────────────────────────
/** Every empty box in this frame: facts from the Vault, the founder's favourite of the three
 *  options for long answers, dropdowns when the Vault names the option. Never submits. */
export async function fillAll() {
  if (filling || blockedHere()) return;
  const infos = findFields(document).filter((i) => i.label && !i.accepts_file);
  if (!infos.length) return; // frames with no questions stay silent
  filling = true;
  closeCard(); hideGhost();
  ensureLayer();
  fillCard?.remove();
  fillCard = el("div", "card fill");
  const head = el("div", "head"); head.append(face(), el("span", "", "MyGee is filling this application"));
  const x = el("button", "x", "×"); x.type = "button"; x.setAttribute("aria-label", "Close"); x.addEventListener("click", () => { fillCard?.remove(); fillCard = null; });
  head.append(x);
  const body = el("div", "body"), row = el("div", "row");
  const status = el("p", "", "Reading the questions…");
  body.append(status);
  fillCard.append(head, body, row);
  root!.append(fillCard);
  const done: Array<{ label: string; el: Element; prev: string }> = [];
  const left: Array<{ label: string; el: Element | null; why: string }> = [];
  const short = (s: string) => (s.length > 60 ? `${s.slice(0, 57)}…` : s);
  let n = 0;
  const one = async (info: FieldInfo) => {
    const node = fieldElement(info.field_id);
    if (!node) return;
    if (info.type === "radio" || info.type === "checkbox") { left.push({ label: info.label, el: node, why: "a choice: pick it yourself" }); return; }
    if (info.tag === "select") {
      if ((node as HTMLSelectElement).value) return;
      const r = await ask({ type: "gee:inline:suggest", question: info.label, help: info.help, page_url: location.href, top_url: topUrl(), field: { tag: "select", type: "select", options: info.options.slice(0, 50) } });
      const v = r.kind === "suggest" && r.direct?.values.length === 1 ? r.direct.values[0].value : null;
      if (v && (await chooseOptions(node, [v])).ok) done.push({ label: info.label, el: node, prev: "" });
      else left.push({ label: info.label, el: node, why: "a list: pick it yourself" });
      return;
    }
    const t = editable(node);
    if (!t) return;
    if (valueOf(t).trim()) return; // the founder's own text stays
    const f = contextFor(t);
    if (!f) return;
    let text: string | null = null, answerId: string | null = null, why = "not in your Vault yet";
    if (!f.long) {
      const s = await getSuggest(f);
      if (s.kind === "suggest" && s.direct?.values.length === 1) text = s.direct.values[0].value;
      else if (s.kind === "suggest" && s.direct && s.direct.values.length > 1) why = "your files give two answers: pick one";
      else if (s.kind === "suggest" && s.saved) text = s.saved.answer;
      else if (s.kind === "suggest" && s.can_draft) {
        const d = await ask({ type: "gee:inline:draft", ...req(f) });
        if (d.kind === "draft") { text = d.answer; answerId = d.answer_id; } else if (d.kind === "error") why = d.message;
      } else if (s.kind === "error" || s.kind === "signed_out") why = s.kind === "error" ? s.message : "sign in to MyGee first";
    } else {
      const r = await getOptions(f);
      if (r.kind === "options" && r.options.length) { const o = orderOptions(r.options, picks)[0]; text = o.answer; answerId = o.answer_id; }
      else if (r.kind === "draft") { text = r.answer; answerId = r.answer_id; }
      else if (r.kind === "insufficient") why = r.missing.length ? `not in your Vault yet (${r.missing[0].toLowerCase()})` : "not in your Vault yet";
      else if (r.kind === "error") why = r.message;
      else if (r.kind === "signed_out") why = "sign in to MyGee first";
    }
    if (text) {
      const res = await insertText(t, text);
      if (res.ok) {
        done.push({ label: f.question, el: t, prev: "" });
        ask({ type: "gee:inline:inserted", answer_id: answerId, answer_text: text, matched: true, ask: false }).catch(() => undefined);
        const h = t as HTMLElement, o = h.style.outline;
        h.style.outline = "2px solid #7ED957"; setTimeout(() => { h.style.outline = o; }, 2500);
      } else left.push({ label: f.question, el: t, why: "this box didn't take the text" });
    } else left.push({ label: f.question, el: t, why });
  };
  // short facts first (quick), then the long answers, a few at a time
  const ordered = [...infos].sort((a, b) => Number(a.tag === "textarea") - Number(b.tag === "textarea"));
  const total = ordered.length;
  const worker = async (): Promise<void> => {
    const info = ordered.shift();
    if (!info) return;
    try { await one(info); } catch { left.push({ label: info.label, el: fieldElement(info.field_id), why: "MyGee couldn't do this one" }); }
    n += 1;
    status.textContent = `Filling ${Math.min(n, total)} of ${total}…`;
    return worker();
  };
  await Promise.all([worker(), worker(), worker()]);
  filling = false;
  body.textContent = "";
  head.querySelector("span")!.textContent = "MyGee filled this application";
  body.append(el("p", "", `MyGee filled ${done.length} of ${done.length + left.length} ${done.length + left.length === 1 ? "box" : "boxes"}. Read every answer before you submit: MyGee never submits.`));
  if (left.length) {
    body.append(el("p", "muted", "Left for you:"));
    for (const l of left.slice(0, 12)) {
      const b = el("button", "pick"); b.type = "button";
      const sp = el("span", "", short(l.label)); sp.append(el("small", "", l.why)); b.append(sp);
      b.addEventListener("click", () => { (l.el as HTMLElement | null)?.scrollIntoView({ block: "center" }); (l.el as HTMLElement | null)?.focus(); });
      body.append(b);
    }
  }
  if (done.length) {
    const u = el("button", "btn ghost", "Undo"); u.type = "button";
    u.addEventListener("click", async () => { for (const d of done) { if (d.el.tagName === "SELECT") continue; await insertText(d.el, d.prev); } fillCard?.remove(); fillCard = null; });
    row.append(u);
  }
  const close = el("button", "btn", "Done"); close.type = "button"; close.addEventListener("click", () => { fillCard?.remove(); fillCard = null; });
  row.append(close);
  void ask({ type: "gee:inline:event", name: "gee_application_filled", props: { filled: done.length, left: left.length } });
  if (done.length) void ask({ type: "gee:inline:event", name: "gee_inserted_inline", props: { kind: "fill" } });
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
  hideGhost();
  slash = null;
  current = f;
  badge?.classList.remove("has");
  schedule();
  if (userDriven() && !filling) void onEngage(f);
}

function onBlur() {
  // keep the badge while focus moves into MyGee's own card; hide it once focus is elsewhere
  setTimeout(() => {
    const a = document.activeElement;
    if (!current) return;
    if (a === current.el || (host && a === host) || (a && current.el.contains(a))) return;
    current = null;
    slash = null;
    hideAll();
  }, 150);
}

function onKey(e: KeyboardEvent) {
  // autofill (saved passwords, addresses) sends keydown events without a key: not ours
  if (typeof e.key !== "string") return;
  if (onAssistKey(e)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
  if (e.key === "Escape" && card) { closeCard(); hideGhost(); e.stopPropagation(); }
  // Alt+Shift+G: open MyGee's card for this box from the keyboard
  if (isOpenShortcut(e) && current) { e.preventDefault(); openCard(current); }
}

const onStorage = (ch: Record<string, chrome.storage.StorageChange>, area: string) => {
  if (area === "local" && "gee.inline.off" in ch) { enabled = !ch["gee.inline.off"].newValue; if (!enabled) { current = null; hideAll(); } }
  if (["gee.inline.off", "gee.auto", "gee.autodraft", "gee.slash", "gee.scout.hidden"].some((k) => k in ch)) void loadSettings();
};
const onUser = (e: Event) => { if (e.isTrusted) lastUserInput = Date.now(); };
const onDown = (e: PointerEvent) => { if (card && host && !e.composedPath().includes(host) && !(current && e.composedPath().includes(current.el))) closeCard(); };
const onFocusGuarded = (e: FocusEvent) => { if (cutOff()) { stop(); return; } onFocus(e); };
const onResize = () => schedule();

/** A newer MyGee asks older copies to step aside. A page can send the same event, so only a
 *  copy an update has cut off from the extension obeys it. */
const onRetire = () => { if (cutOff()) stop(); };

/** Takes this copy of MyGee out of the page: its listeners and its badge. */
function stop() {
  document.removeEventListener("focusin", onFocusGuarded, true);
  document.removeEventListener("focusout", onBlur, true);
  document.removeEventListener("input", onTyped, true);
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
  void loadSettings();
  document.addEventListener("focusin", onFocusGuarded, true);
  document.addEventListener("focusout", onBlur, true);
  document.addEventListener("input", onTyped, true);
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("pointerdown", onDown, true);
  window.addEventListener("scroll", schedule, true);
  window.addEventListener("resize", onResize);
  // a box already focused when MyGee arrives (e.g. the founder clicked MyGee's icon while typing)
  const a = document.activeElement;
  if (a && a !== document.body) track(editable(a));
}
