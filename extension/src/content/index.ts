// ── MyGee content script ──────────────────────────────────────────────────────
// Declared for every site in the manifest (since 1.2.0, like a writing assistant), and
// put into tabs already open when MyGee is installed or updated. On most pages it only
// listens: it acts on an application, a funding call or an investor page, or when the
// founder asks (a click into a box, "//", the right-click menu, a shortcut). It reads the page, shows MyGee in the answer box the founder
// clicks into (inline.ts), shows MyGee's badge on funding calls, investor pages and
// LinkedIn profiles, and lets the founder circle or ask about anything (scout.ts).
// It inserts text only when the founder clicks, and never submits anything.
import { describe, fieldElement, findFields } from "./fields";
import { chooseOptions, insertText, readOptions } from "./insert";
import { snapshot } from "./reader";
import { fillAll, startInline } from "./inline";
import { explain, startCircle, startScout } from "./scout";
import type { ContentRequest } from "../shared/messages";
import { catchGeeCrashes } from "./crash";

declare global { interface Window { __geeContent?: boolean; __gee?: unknown } }
declare const __GEE_TEST__: boolean;

let observer: MutationObserver | null = null;
let picking: ((v: unknown) => void) | null = null;

function highlight(el: Element) {
  const h = el as HTMLElement;
  h.scrollIntoView({ block: "center", behavior: "smooth" });
  const prev = h.style.outline;
  const prevOffset = h.style.outlineOffset;
  h.style.outline = "3px solid #7ED957";
  h.style.outlineOffset = "2px";
  setTimeout(() => { h.style.outline = prev; h.style.outlineOffset = prevOffset; }, 1600);
}

function startPick(): Promise<unknown> {
  return new Promise((resolve) => {
    picking?.(null);
    const overlay = document.createElement("div");
    overlay.setAttribute("style", "position:fixed;z-index:2147483647;left:50%;top:12px;transform:translateX(-50%);background:#0F1419;color:#fff;font:14px system-ui;padding:8px 14px;border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.25)");
    overlay.textContent = "MyGee: click the answer box you want help with (Esc to cancel)";
    document.documentElement.appendChild(overlay);
    const finish = (v: unknown) => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKey, true);
      overlay.remove();
      picking = null;
      resolve(v);
    };
    const onClick = (e: MouseEvent) => {
      const f = describe(e.target as Element);
      if (!f) return; // keep waiting until a field is clicked
      e.preventDefault();
      e.stopPropagation();
      highlight(fieldElement(f.field_id)!);
      finish(f);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") finish(null); };
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKey, true);
    picking = finish;
  });
}

function watch(on: boolean) {
  observer?.disconnect();
  observer = null;
  if (!on) return;
  let timer: ReturnType<typeof setTimeout> | null = null;
  // multi-step forms swap one step's questions for the next, often without changing how
  // many there are, and often by hiding and showing rather than adding: compare the questions
  const sig = () => { const f = findFields(document); return { n: f.length, s: f.map((x) => `${x.label}|${x.type}`).join("\n") }; };
  let last = sig();
  observer = new MutationObserver(() => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      const now = sig();
      if (now.s !== last.s) { last = now; try { chrome.runtime.sendMessage({ type: "gee:fields-changed", count: now.n }).catch(() => watch(false)); } catch { watch(false); } }
    }, 700);
  });
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class", "hidden", "aria-hidden", "inert"] });
  // stop watching after 30 minutes even if the panel never says so
  setTimeout(() => watch(false), 30 * 60_000);
}

export async function handle(msg: ContentRequest): Promise<unknown> {
  switch (msg.type) {
    case "gee:snapshot": return snapshot(document);
    case "gee:insert": return insertText(fieldElement(msg.field_id), msg.text);
    case "gee:choose": return chooseOptions(fieldElement(msg.field_id), msg.values);
    case "gee:options": return readOptions(fieldElement(msg.field_id));
    case "gee:highlight": { const el = fieldElement(msg.field_id); if (el) highlight(el); return { ok: !!el }; }
    case "gee:active": { const a = document.activeElement; return a && a !== document.body ? describe(a) : null; }
    case "gee:pick": return startPick();
    case "gee:watch": watch(msg.on); return { ok: true };
    case "gee:ping": return { ok: true };
    case "gee:circle": startCircle(); return { ok: true };
    case "gee:explain": void explain(msg.text); return { ok: true };
    case "gee:fill": void fillAll(); return { ok: true };
  }
}

if (!window.__geeContent) {
  window.__geeContent = true;
  catchGeeCrashes();
  if (typeof chrome !== "undefined" && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((msg: ContentRequest, _sender, send) => {
      if (!msg || typeof msg.type !== "string" || !msg.type.startsWith("gee:")) return false;
      handle(msg).then(send, (e) => send({ error: String(e) }));
      return true;
    });
  }
  // test builds expose the same functions to Playwright fixtures; production builds don't
  if (__GEE_TEST__) window.__gee = { handle };
}
// on its own guard: a copy that stepped aside ("gee:retire") comes back when injected again
startInline();
// the badge on funding calls, investor pages and LinkedIn profiles (top frame only)
startScout();
