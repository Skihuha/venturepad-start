// ── MyGee's scout: the badge, "Circle with MyGee" and "Ask MyGee about this" ──────
// MyGee is useful while the founder browses, not only on application forms:
//   • Badge: on a page that looks like a funding call, an investor's page or a
//     LinkedIn profile (scout-core.ts pageKind, read in the browser; nothing is
//     sent to decide it), a small MyGee sits in the bottom-right corner with one
//     line. It never pops up or speaks first. Tap it for actions; hide it for a
//     site or everywhere (popup). On an investor's own site it checks
//     VenturePrep's records (free) and offers "Add to tracker".
//   • Circle with MyGee (badge, right-click menu, Alt+Shift+C): the founder draws
//     round a person, a fund or a funding call. MyGee reads the words inside the
//     circle (and its links), says who or what it is, whether the firm is an
//     investor in our records (rounds in 2 years, fit), and adds it to the
//     Investor tracker in one tap.
//   • Ask MyGee about this (right-click on selected text): plain words, what it
//     means for the founder's startup, and what's easy to miss.
// Like the in-box helper, the UI is a closed shadow root in the top layer, and
// every call goes through the service worker (no tokens here).
import { BADGE_LINE, bigEnough, box, inPolygon, pageKind, type PageKind, type Pt } from "./scout-core";
import type { CaptureResult, Explained, InlineReply, InlineRequest } from "../shared/messages";

declare const __GEE_FACE_SVG__: string;
declare const __GEE_FACE_CSS__: string;
declare const __GEE_TEST__: boolean;

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
.pill { position: fixed; right: 16px; bottom: 20px; z-index: 2147483646; display: flex; align-items: center; gap: 8px; min-height: 44px; max-width: min(340px, calc(100vw - 32px));
  padding: 6px 14px 6px 6px; border-radius: 22px; border: 1px solid #DCE5DC; background: #fff; color: #0F1419; font-size: 13px; font-weight: 600; cursor: pointer;
  box-shadow: 0 4px 16px rgba(15,20,25,.18); animation: rise .35s ease-out both; }
.pill:hover, .pill:focus-visible { border-color: #2F7D32; outline: none; }
.pill .face { width: 32px; height: 32px; border-radius: 50%; background: #F3FAF3; display: grid; place-items: center; flex: none; }
.pill .face svg { width: 84%; height: 84%; }
.pill .t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@keyframes rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
.card { position: fixed; z-index: 2147483647; width: 360px; max-width: calc(100vw - 16px); background: #fff; color: #0F1419; border-radius: 12px;
  box-shadow: 0 8px 28px rgba(15,20,25,.22); border: 1px solid #E3E8E3; font-size: 14px; line-height: 1.45; overflow: hidden; }
.head { display: flex; align-items: center; gap: 8px; padding: 8px 8px 8px 12px; border-bottom: 1px solid #EEF1EE; font-weight: 600; }
.head svg { width: 22px; height: 22px; flex: none; }
.head .x { margin-left: auto; width: 40px; height: 40px; border: 0; background: none; font-size: 20px; cursor: pointer; border-radius: 8px; color: #555; }
.head .x:hover { background: #F2F4F2; }
.body { padding: 10px 12px; max-height: 360px; overflow: auto; }
.muted { color: #5B6470; font-size: 12px; margin: 4px 0; }
.big { font-size: 16px; font-weight: 700; margin: 0; }
.tags { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
.tag { font-size: 12px; border-radius: 10px; padding: 2px 8px; background: #EEF5EE; color: #1B4D1E; }
.tag.no { background: #FFF4E5; color: #6B4A00; }
.note { font-size: 12px; background: #FFF7E6; color: #6B4A00; border-radius: 8px; padding: 6px 8px; margin: 6px 0; }
.ok { font-size: 13px; background: #EEF5EE; color: #1B4D1E; border-radius: 8px; padding: 6px 8px; margin: 6px 0; }
ul { margin: 4px 0 0; padding-left: 18px; }
.row { display: flex; gap: 8px; padding: 0 12px 12px; flex-wrap: wrap; }
.btn { min-height: 40px; padding: 0 14px; border-radius: 8px; border: 1px solid #2F7D32; background: #2F7D32; color: #fff; font-size: 14px; font-weight: 600; cursor: pointer; }
.btn.ghost { background: #fff; color: #2F7D32; }
.btn.link { border: 0; background: none; color: #5B6470; font-weight: 500; padding: 0 6px; }
.btn:disabled { opacity: .5; cursor: default; }
a { color: #2F7D32; }
.draw { position: fixed; inset: 0; z-index: 2147483647; cursor: crosshair; background: rgba(15,20,25,.06); touch-action: none; }
.draw svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.hint { position: fixed; left: 50%; top: 14px; transform: translateX(-50%); z-index: 2147483647; background: #0F1419; color: #fff; font-size: 14px; padding: 8px 14px; border-radius: 8px; box-shadow: 0 4px 16px rgba(0,0,0,.25); pointer-events: none; }
@media (prefers-reduced-motion: reduce) { .pill { animation: none; } }
`;

let host: HTMLElement | null = null;
let root: ShadowRoot | null = null;
let pill: HTMLButtonElement | null = null;
let card: HTMLDivElement | null = null;
let kind: PageKind = null;
let lastUrl = "";

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};
let faceNode: Element | null = null;
function face(): Node {
  if (!faceNode) {
    const doc = new DOMParser().parseFromString(__GEE_FACE_SVG__, "image/svg+xml");
    faceNode = doc.documentElement.nodeName === "svg" ? doc.documentElement : document.createElement("span");
  }
  return document.importNode(faceNode, true);
}

function layer() {
  if (host?.isConnected && root) return root;
  host = document.createElement("gee-scout");
  host.style.cssText = "all: initial; position: fixed; top: 0; left: 0; width: 0; height: 0; z-index: 2147483646;";
  root = host.attachShadow({ mode: __GEE_TEST__ ? "open" : "closed" });
  try { const sheet = new CSSStyleSheet(); sheet.replaceSync(CSS + __GEE_FACE_CSS__); root.adoptedStyleSheets = [sheet]; }
  catch { const st = document.createElement("style"); st.textContent = CSS + __GEE_FACE_CSS__; root.append(st); }
  host.setAttribute("popover", "manual");
  document.documentElement.append(host);
  try { host.showPopover(); } catch { /* fixed layer with the highest z-index */ }
  return root;
}

const cutOff = () => { try { return !chrome.runtime?.id; } catch { return true; } };
async function ask<T>(msg: InlineRequest): Promise<{ ok: true; data: T } | { ok: false; message: string; signedOut?: boolean }> {
  if (cutOff()) return { ok: false, message: "MyGee was updated. Reload this page to use it here." };
  try {
    const r = (await chrome.runtime.sendMessage(msg)) as InlineReply | undefined;
    if (!r) return { ok: false, message: "MyGee didn't answer. Try again." };
    if (r.kind === "data") return { ok: true, data: r.data as T };
    if (r.kind === "signed_out") return { ok: false, signedOut: true, message: "Sign in to MyGee first: click the MyGee icon in your Chrome toolbar." };
    return { ok: false, message: r.kind === "error" ? r.message : "MyGee couldn't do that. Try again." };
  } catch {
    return { ok: false, message: "MyGee was updated or restarted. Reload this page to use it here." };
  }
}

// ── the card ────────────────────────────────────────────────────────────────
function closeCard() { card?.remove(); card = null; }
function openCard(title: string, near?: { left: number; top: number; right: number; bottom: number }) {
  const r = layer();
  closeCard();
  card = el("div", "card");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", title);
  const head = el("div", "head");
  const x = el("button", "x", "×");
  x.type = "button"; x.setAttribute("aria-label", "Close"); x.addEventListener("click", closeCard);
  head.append(face(), el("span", "", title), x);
  const body = el("div", "body");
  const row = el("div", "row");
  card.append(head, body, row);
  r.append(card);
  const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
  const w = Math.min(360, vw - 16);
  if (near) {
    const below = near.bottom + 8 + 240 <= vh;
    card.style.top = `${Math.max(8, below ? near.bottom + 8 : Math.max(8, near.top - 260))}px`;
    card.style.left = `${Math.max(8, Math.min(vw - w - 8, near.left))}px`;
  } else {
    card.style.right = "16px"; card.style.bottom = "76px";
  }
  return { body, row };
}
const button = (label: string, cls: string, onClick: () => void) => { const b = el("button", cls, label); b.type = "button"; b.addEventListener("click", onClick); return b; };
const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeCard(); };

// ── the badge ───────────────────────────────────────────────────────────────
async function scoutOn(): Promise<boolean> {
  try {
    const v = await chrome.storage.sync.get(["gee.scout", "gee.scout.hidden"]);
    if (v["gee.scout"] === false) return false;
    const hidden = (v["gee.scout.hidden"] as string[] | undefined) ?? [];
    return !hidden.includes(location.hostname);
  } catch { return false; }
}

function showPill() {
  pill?.remove(); pill = null;
  if (!kind) return;
  const r = layer();
  pill = el("button", "pill");
  pill.type = "button";
  const f = el("span", "face"); f.append(face());
  pill.append(f, el("span", "t", BADGE_LINE[kind]));
  pill.setAttribute("aria-label", `MyGee: ${BADGE_LINE[kind]}`);
  pill.addEventListener("click", () => void menu());
  r.append(pill);
}

async function hideHere() {
  const v = await chrome.storage.sync.get("gee.scout.hidden").catch(() => ({} as Record<string, unknown>));
  const list = new Set((v["gee.scout.hidden"] as string[] | undefined) ?? []);
  list.add(location.hostname);
  await chrome.storage.sync.set({ "gee.scout.hidden": [...list].slice(-200) }).catch(() => undefined);
  pill?.remove(); pill = null; closeCard();
}

async function menu() {
  const { body, row } = openCard("MyGee");
  if (kind === "funding") {
    body.append(el("p", "", "This looks like a funding call. MyGee can check it against your startup: who it's for, what you'd give up, what's easy to miss, and the documents you're missing."));
    row.append(button("Is this for me?", "btn", () => { void chrome.runtime.sendMessage({ type: "gee:inline:open-panel" }).catch(() => undefined); closeCard(); }));
  } else if (kind === "investor") {
    body.append(el("p", "muted", "Checking VenturePrep's records…"));
    const r = await ask<{ investor: { id: string; name: string; ticket_display: string | null; stages_focus: string[]; sectors_focus: string[]; profile_url: string } | null;
      fit: { sector: boolean | null; stage: boolean | null; country: boolean | null } | null; in_tracker: boolean }>({ type: "gee:inline:investor-at", page_url: location.href });
    body.textContent = "";
    if (r.ok && r.data.investor) {
      const inv = r.data.investor;
      body.append(el("p", "big", inv.name));
      const facts = [inv.stages_focus?.slice(0, 3).join(", "), inv.sectors_focus?.slice(0, 3).join(", "), inv.ticket_display ? `Cheque ${inv.ticket_display}` : ""].filter(Boolean).join(" · ");
      if (facts) body.append(el("p", "muted", facts));
      fitTags(body, r.data.fit);
      const add = button(r.data.in_tracker ? "In your tracker" : "Add to tracker", "btn", async () => {
        add.disabled = true;
        const t = await ask<{ already: boolean }>({ type: "gee:inline:track-investor", investor_id: inv.id });
        add.textContent = t.ok ? "In your tracker" : "Try again";
        if (!t.ok) { add.disabled = false; body.append(el("p", "note", t.message)); }
      });
      add.disabled = r.data.in_tracker;
      const profile = el("a", "btn ghost", "Their record"); profile.href = inv.profile_url; profile.target = "_blank"; profile.rel = "noopener";
      profile.style.cssText = "display:inline-flex;align-items:center;text-decoration:none";
      row.append(add, profile);
    } else {
      body.append(el("p", "", r.ok ? "This fund isn't in VenturePrep's records yet. Circle its name or a partner's profile and MyGee will add them to your tracker." : r.message));
    }
  } else {
    body.append(el("p", "", "Circle this person or fund with your mouse. MyGee reads the name, role and firm, checks VenturePrep's records and adds them to your tracker."));
  }
  row.append(button("Circle something", kind === "funding" || kind === "investor" ? "btn ghost" : "btn", () => { closeCard(); startCircle(); }));
  row.append(button("Hide on this site", "btn link", () => void hideHere()));
}

function fitTags(body: HTMLElement, fit: { sector: boolean | null; stage: boolean | null; country: boolean | null } | null) {
  if (!fit) return;
  const tags = el("div", "tags");
  const add = (v: boolean | null, yes: string, no: string) => { if (v != null) tags.append(el("span", v ? "tag" : "tag no", v ? yes : no)); };
  add(fit.sector, "Your sector", "Not your sector"); add(fit.stage, "Your stage", "Not your stage"); add(fit.country, "Your country", "Not your country");
  if (tags.childElementCount) body.append(tags);
}

export async function checkPage() {
  if (window.top !== window) return;
  if (location.href === lastUrl) return;
  lastUrl = location.href;
  if (!(await scoutOn())) { pill?.remove(); pill = null; kind = null; return; }
  kind = pageKind(location.href, document.title, document.body?.innerText ?? "");
  showPill();
}

// ── circle ──────────────────────────────────────────────────────────────────
let drawing = false;
export function startCircle() {
  if (drawing) return;
  drawing = true;
  closeCard();
  const r = layer();
  const pad = el("div", "draw");
  const hint = el("div", "hint", "Circle a person, a fund or a funding call. Esc to stop.");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("fill", "rgba(47,125,50,.08)"); path.setAttribute("stroke", "#2F7D32"); path.setAttribute("stroke-width", "3");
  path.setAttribute("stroke-linecap", "round"); path.setAttribute("stroke-linejoin", "round");
  svg.append(path); pad.append(svg);
  r.append(pad, hint);
  const pts: Pt[] = [];
  const stop = () => { drawing = false; pad.remove(); hint.remove(); document.removeEventListener("keydown", esc, true); };
  const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); stop(); } };
  document.addEventListener("keydown", esc, true);
  pad.addEventListener("pointerdown", (e) => { pts.length = 0; pts.push({ x: e.clientX, y: e.clientY }); pad.setPointerCapture(e.pointerId); });
  pad.addEventListener("pointermove", (e) => {
    if (!pts.length) return;
    pts.push({ x: e.clientX, y: e.clientY });
    path.setAttribute("d", `M ${pts.map((p) => `${p.x} ${p.y}`).join(" L ")}`);
  });
  pad.addEventListener("pointerup", () => {
    const poly = [...pts];
    stop();
    if (!bigEnough(poly)) { const { body } = openCard("MyGee"); body.append(el("p", "", "Draw a loop round the name or the text you want, then let go.")); return; }
    void readCircle(poly);
  });
}

/** The words and links inside the circle, in page order. */
function collect(poly: Pt[]): { text: string; links: string[] } {
  const b = box(poly);
  const parts: string[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      const p = n.parentElement;
      if (!p || !n.textContent?.trim() || p.closest("script,style,noscript,gee-scout,gee-inline")) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const range = document.createRange();
  let total = 0;
  let lastParent: Element | null = null;
  for (let n = walker.nextNode(); n && total < 4000; n = walker.nextNode()) {
    range.selectNodeContents(n);
    const rect = range.getBoundingClientRect();
    if (!rect.width || rect.bottom < b.top || rect.top > b.bottom || rect.right < b.left || rect.left > b.right) continue;
    const c = { x: rect.left + Math.min(rect.width, 40) / 2, y: rect.top + rect.height / 2 };
    if (!inPolygon(c, poly) && !inPolygon({ x: rect.left + rect.width / 2, y: c.y }, poly)) continue;
    const t = n.textContent!.replace(/\s+/g, " ").trim();
    const block = n.parentElement!.closest("p,li,h1,h2,h3,h4,div,section,article,td,span");
    parts.push(block !== lastParent ? `\n${t}` : ` ${t}`);
    lastParent = block;
    total += t.length;
  }
  const links: string[] = [];
  for (const a of document.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    const rr = a.getBoundingClientRect();
    if (!rr.width || !inPolygon({ x: rr.left + rr.width / 2, y: rr.top + rr.height / 2 }, poly)) continue;
    if (/^https?:/.test(a.href)) links.push(a.href);
    if (links.length >= 30) break;
  }
  return { text: parts.join("").trim().slice(0, 4000), links };
}

async function readCircle(poly: Pt[]) {
  const { text, links } = collect(poly);
  const near = box(poly);
  if (text.length < 3) { const { body } = openCard("MyGee", near); body.append(el("p", "", "There's no text inside that circle. Circle a name or some words.")); return; }
  const { body, row } = openCard("MyGee", near);
  body.append(el("p", "muted", "Reading what you circled…"));
  const r = await ask<CaptureResult>({ type: "gee:inline:capture", text, links, page_url: location.href, page_title: document.title });
  body.textContent = "";
  if (!r.ok) { body.append(el("p", "note", r.message)); return; }
  showCapture(body, row, r.data, text);
}

function showCapture(body: HTMLElement, row: HTMLElement, d: CaptureResult, text: string) {
  const c = d.captured;
  if (c.person) {
    body.append(el("p", "big", c.person.name));
    const role = [c.person.title, c.firm].filter(Boolean).join(" · ");
    if (role) body.append(el("p", "muted", role));
  } else if (c.firm && (c.kind === "fund" || c.kind === "company")) {
    body.append(el("p", "big", c.firm));
  } else if (c.kind === "opportunity" && c.opportunity_name) {
    body.append(el("p", "big", c.opportunity_name));
  }
  if (c.summary) body.append(el("p", "", c.summary));
  if (d.investor) {
    const inv = d.investor;
    const line = inv.rounds > 0
      ? `${inv.name} is in VenturePrep's records: ${inv.rounds} round${inv.rounds === 1 ? "" : "s"} in the last two years${inv.led ? `, ${inv.led} led` : ""}.`
      : `${inv.name} is in VenturePrep's records (no rounds in the last two years).`;
    body.append(el("p", "ok", line));
    fitTags(body, d.fit);
  } else if (c.kind === "company" && c.is_investor === false) {
    body.append(el("p", "note", "This looks like a company, not an investor."));
  } else if ((c.kind === "person" || c.kind === "fund") && c.firm) {
    body.append(el("p", "muted", `${c.firm} isn't in VenturePrep's records yet. You can still track them.`));
  }

  if (d.can_track) {
    const add = button(d.in_tracker ? "In your tracker" : "Add to tracker", "btn", async () => {
      add.disabled = true;
      const t = await ask<{ already: boolean }>({ type: "gee:inline:capture-track", body: {
        person_name: c.person?.name, person_title: c.person?.title ?? undefined, firm: d.investor?.name ?? c.firm ?? undefined,
        email: c.person?.email ?? undefined, linkedin_url: c.person?.linkedin_url ?? undefined, website: d.investor?.website ?? undefined,
        investor_id: d.investor?.id, page_url: location.href,
      } });
      if (t.ok) { add.textContent = t.data.already ? "Already in your tracker" : "Added to your tracker"; }
      else { add.disabled = false; body.append(el("p", "note", t.message)); }
    });
    add.disabled = d.in_tracker;
    row.append(add);
  }
  if (c.kind === "opportunity") {
    row.append(button("Is this for me?", "btn", () => { void chrome.runtime.sendMessage({ type: "gee:inline:open-panel" }).catch(() => undefined); closeCard(); }));
  }
  if (d.investor) {
    const a = el("a", "btn ghost", "Their record"); a.href = d.investor.profile_url; a.target = "_blank"; a.rel = "noopener";
    a.style.cssText = "display:inline-flex;align-items:center;text-decoration:none";
    row.append(a);
  }
  row.append(button("Explain this", "btn link", () => void explain(text)));
}

// ── Ask MyGee about this ──────────────────────────────────────────────────────
export async function explain(text: string) {
  const t = text.replace(/\s+/g, " ").trim().slice(0, 3000);
  const sel = window.getSelection();
  const rect = sel && sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
  const { body } = openCard("Ask MyGee about this", rect && rect.width ? rect : undefined);
  if (t.length < 3) { body.append(el("p", "", "Select a few words first.")); return; }
  body.append(el("p", "muted", "Reading it…"));
  const r = await ask<Explained>({ type: "gee:inline:explain", text: t, page_url: location.href, page_title: document.title });
  body.textContent = "";
  if (!r.ok) { body.append(el("p", "note", r.message)); return; }
  if (r.data.status !== "ready") { body.append(el("p", "note", r.data.message)); return; }
  body.append(el("p", "", r.data.plain));
  if (r.data.for_you) { const p = el("p", "ok"); p.append(el("strong", "", "For you: "), document.createTextNode(r.data.for_you)); body.append(p); }
  if (r.data.watch_out.length) {
    body.append(el("p", "muted", "Easy to miss:"));
    const ul = el("ul");
    for (const w of r.data.watch_out) ul.append(el("li", "", w));
    body.append(ul);
  }
}

// ── start ───────────────────────────────────────────────────────────────────
let started = false;
export function startScout() {
  if (started || window.top !== window) return;
  started = true;
  document.addEventListener("keydown", onKey, true);
  const go = () => setTimeout(() => void checkPage(), 1500);
  if (document.readyState === "complete") go(); else window.addEventListener("load", go, { once: true });
  // pages that change address without loading (LinkedIn and other single-page sites)
  setInterval(() => { if (location.href !== lastUrl) void checkPage(); }, 2000);
  try {
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area === "sync" && (ch["gee.scout"] || ch["gee.scout.hidden"])) { lastUrl = ""; void checkPage(); }
    });
  } catch { /* cut off after an update */ }
}
