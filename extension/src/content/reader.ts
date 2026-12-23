// ── Reading a page: text, sections, fields, frames ─────────────────────────
// Runs where the founder opened MyGee, or on a site they allowed MyGee on; the snapshot is taken only when the panel asks.
import { clean, findFields, type FieldInfo, isVisible } from "./fields";

export interface Snapshot {
  url: string; title: string; main_text: string; headings: string[];
  sections: Array<{ heading: string; text: string }>; fields: FieldInfo[];
  iframes: Array<{ origin: string; readable: boolean; src?: string }>; links_accepted_hint: boolean;
}

/** Frames that are never the application form: video, maps, captchas, social posts, ads, chat. */
const NOT_FORMS = /^https?:\/\/([^/]*\.)?(youtube(-nocookie)?\.com|youtu\.be|vimeo\.com|player\.|google\.com\/(maps|recaptcha)|maps\.google|recaptcha|hcaptcha\.com|challenges\.cloudflare\.com|facebook\.com|twitter\.com|x\.com|platform\.twitter|instagram\.com|linkedin\.com\/embed|tiktok\.com|spotify\.com|soundcloud\.com|doubleclick\.net|googlesyndication|googletagmanager|intercom|crisp\.chat|tawk\.to|calendly\.com)/i;

const SKIP = "script,style,noscript,template,svg,canvas,iframe,nav,footer,[role='navigation'],[role='banner'] nav,[aria-hidden='true'],[hidden],.cookie,#cookie-banner,[class*='cookie']";

function rootOf(doc: Document): Element {
  return doc.querySelector("main,[role='main'],article") ?? doc.body ?? doc.documentElement;
}

/** Visible text with block breaks, skipping navigation, cookie banners and scripts. */
export function visibleText(root: Element, max = 60_000): string {
  const out: string[] = [];
  let size = 0;
  const walk = (el: Element) => {
    if (size > max || el.matches(SKIP) || !isVisible(el)) return;
    for (const n of Array.from(el.childNodes)) {
      if (n.nodeType === 3) {
        const t = (n.textContent ?? "").replace(/\s+/g, " ");
        if (t.trim()) { out.push(t); size += t.length; }
      } else if (n.nodeType === 1) {
        const c = n as Element;
        const block = /^(P|DIV|LI|H[1-6]|SECTION|ARTICLE|TR|BR|UL|OL|DT|DD|LABEL|FIELDSET|LEGEND|TABLE|BLOCKQUOTE)$/.test(c.tagName);
        if (block) out.push("\n");
        if (c.tagName === "LI") out.push("- ");
        if (/^H[1-6]$/.test(c.tagName)) out.push("#".repeat(Number(c.tagName[1])) + " ");
        walk(c);
        if (block) out.push("\n");
      }
    }
  };
  walk(root);
  return out.join("").replace(/[ \t]+\n/g, "\n").replace(/\n[ \t]+/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
}

function sectionsOf(root: Element): Array<{ heading: string; text: string }> {
  const heads = Array.from(root.querySelectorAll("h1,h2,h3,h4")).filter(isVisible).slice(0, 60);
  return heads.map((h, i) => {
    const level = Number(h.tagName[1]);
    const parts: string[] = [];
    let n: Element | null = h.nextElementSibling;
    // text until the next heading of the same or higher level
    while (n && parts.join(" ").length < 6000) {
      if (/^H[1-6]$/.test(n.tagName) && Number(n.tagName[1]) <= level) break;
      if (n.querySelector?.("h1,h2,h3,h4") && heads.slice(i + 1).some((x) => n!.contains(x))) break;
      if (isVisible(n)) parts.push(visibleText(n, 6000));
      n = n.nextElementSibling;
    }
    return { heading: clean(h.textContent, 200), text: parts.join("\n").slice(0, 6000) };
  }).filter((s) => s.heading);
}

export function snapshot(doc: Document): Snapshot {
  const root = rootOf(doc);
  const fields = findFields(doc, null);
  const iframes: Snapshot["iframes"] = [];
  for (const f of Array.from(doc.querySelectorAll("iframe"))) {
    if (!isVisible(f)) continue;
    const r = f.getBoundingClientRect();
    // trackers, widgets, captchas (declared size where there's no layout yet)
    const w = r.width || Number(f.getAttribute("width")) || 0, h = r.height || Number(f.getAttribute("height")) || 0;
    if (w < 120 || h < 80) continue;
    if (NOT_FORMS.test(f.src)) continue;
    let origin = "";
    try { origin = new URL(f.src || "about:blank", doc.baseURI).origin; } catch { origin = "unknown"; }
    let inner: Document | null = null;
    try { inner = f.contentDocument; } catch { inner = null; }
    if (inner && inner.body) {
      iframes.push({ origin, readable: true });
      fields.push(...findFields(inner, origin));
    } else if (f.src && !/^about:|^javascript:/i.test(f.src)) {
      // the frame's address, so the founder can open the form in its own tab with one click
      iframes.push({ origin, readable: false, src: /^https?:\/\//i.test(f.src) ? f.src.slice(0, 1000) : undefined });
    }
  }
  const text = visibleText(root);
  return {
    url: doc.location?.href ?? doc.URL,
    title: clean(doc.title, 300),
    main_text: text,
    headings: Array.from(root.querySelectorAll("h1,h2,h3")).filter(isVisible).map((h) => clean(h.textContent, 200)).filter(Boolean).slice(0, 80),
    sections: sectionsOf(root),
    fields: fields.slice(0, 150),
    iframes: iframes.slice(0, 20),
    links_accepted_hint: /\b(share|provide|paste) (a |the )?(link|url)\b|\bgoogle drive (link|folder)\b|\bdata ?room link\b/i.test(text),
  };
}
