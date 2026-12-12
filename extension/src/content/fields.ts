// ── Finding application questions on a page ────────────────────────────────
// Works on any Document (top page or a same-origin frame). Each field gets an id
// kept in an in-memory registry (the page's DOM is not modified), so the side
// panel can later ask for an answer to be inserted into exactly that field.

export interface FieldInfo {
  field_id: string; label: string; help: string; tag: string; type: string; name: string;
  required: boolean; maxlength: number | null; options: string[]; accepts_file: boolean; frame: string | null;
  value_length: number;
}

const registry = new Map<string, Element>();
let counter = 0;
const idOf = new WeakMap<Element, string>();

export function fieldElement(id: string): Element | null {
  const el = registry.get(id);
  return el && el.isConnected ? el : null;
}
export function registerElement(el: Element): string {
  let id = idOf.get(el);
  if (!id) { id = `g${++counter}`; idOf.set(el, id); }
  registry.set(id, el);
  return id;
}

export const clean = (s: string | null | undefined, max = 1000) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export function isVisible(el: Element): boolean {
  if (!el.isConnected) return false;
  if ((el as HTMLElement).hidden || el.closest("[hidden],[aria-hidden='true'],template")) return false;
  const win = el.ownerDocument.defaultView;
  if (!win) return false;
  for (let e: Element | null = el; e; e = e.parentElement) {
    const s = win.getComputedStyle(e);
    if (s.display === "none" || s.visibility === "hidden") return false;
  }
  return true;
}

const SKIP_TYPES = new Set(["hidden", "submit", "button", "reset", "image", "password", "search", "color", "range"]);
const SEARCHY = /\b(search|query|q|find|newsletter|subscribe|captcha|login|username|otp)\b/i;

function textOf(el: Element | null): string {
  if (!el) return "";
  // label text without the text of any inputs/selects inside it
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll("input,select,textarea,button,script,style,[aria-hidden='true']").forEach((n) => n.remove());
  return clean(copy.textContent);
}

function byIds(doc: Document, ids: string | null): string {
  if (!ids) return "";
  return ids.split(/\s+/).map((id) => textOf(doc.getElementById(id))).filter(Boolean).join(" ");
}

/** The question a field answers: explicit labels first, then nearby text. */
export function labelFor(el: Element): string {
  const doc = el.ownerDocument;
  const id = el.getAttribute("id");
  const explicit = id ? textOf(Array.from(doc.getElementsByTagName("label")).find((l) => l.htmlFor === id) ?? null) : "";
  if (explicit) return explicit;
  const wrap = el.closest("label");
  if (wrap && textOf(wrap)) return textOf(wrap);
  const aria = byIds(doc, el.getAttribute("aria-labelledby")) || clean(el.getAttribute("aria-label"));
  if (aria) return aria;
  const legend = el.closest("fieldset")?.querySelector("legend");
  if ((el as HTMLInputElement).type === "radio" || (el as HTMLInputElement).type === "checkbox") {
    if (legend && textOf(legend)) return textOf(legend);
  }
  // nearest text before the field inside its group (up to 4 levels up)
  let node: Element | null = el;
  for (let depth = 0; depth < 4 && node?.parentElement; depth++) {
    const parent: Element = node.parentElement;
    const before: string[] = [];
    for (const sib of Array.from(parent.children)) {
      if (sib === node || sib.contains(el)) break;
      if (sib.matches("input,select,textarea") || sib.querySelector("input,select,textarea")) { before.length = 0; continue; }
      const t = textOf(sib);
      if (t) before.push(t);
    }
    if (before.length) return clean(before.slice(-2).join(" "), 1000);
    node = parent;
  }
  if (legend && textOf(legend)) return textOf(legend);
  return clean(el.getAttribute("placeholder") || el.getAttribute("title") || el.getAttribute("name")?.replace(/[_-]+/g, " "));
}

/** Help text: described-by, hints and character counters near the field. */
export function helpFor(el: Element, label: string): string {
  const doc = el.ownerDocument;
  const parts: string[] = [byIds(doc, el.getAttribute("aria-describedby"))];
  const box = el.closest("[class*='field'],[class*='question'],[class*='form-group'],fieldset,li,.row,p,div");
  if (box) {
    box.querySelectorAll("small,[class*='hint'],[class*='help'],[class*='description'],[class*='counter'],[class*='limit'],[id*='hint'],[id*='help']").forEach((n) => {
      if (n.contains(el)) return;
      const t = textOf(n);
      if (t && t !== label && !parts.includes(t)) parts.push(t);
    });
    // "0 / 500" style counters
    const counter = /\b\d{1,6}\s*\/\s*(\d{2,6})\b/.exec(textOf(box).replace(label, ""));
    if (counter && !parts.some((p) => /max \d+ characters/.test(p))) parts.push(`max ${counter[1]} characters`);
  }
  const ph = el.getAttribute("placeholder");
  if (ph && /\b(characters?|words?|max)\b/i.test(ph)) parts.push(clean(ph));
  return clean(parts.filter(Boolean).join(" · "), 1000);
}

function isRequired(el: Element, label: string): boolean {
  return (el as HTMLInputElement).required || el.getAttribute("aria-required") === "true" || /\*\s*$|\(required\)/i.test(label);
}

function looksLikeSearch(el: Element): boolean {
  if (el.closest("[role='search'],form[action*='search']")) return true;
  const hints = [el.getAttribute("name"), el.getAttribute("id"), el.getAttribute("placeholder"), el.getAttribute("autocomplete")].filter(Boolean).join(" ");
  return SEARCHY.test(hints) && !(el instanceof (el.ownerDocument.defaultView?.HTMLTextAreaElement ?? HTMLTextAreaElement));
}

/** All application-like fields in a document. Radio/checkbox groups become one field. */
export function findFields(doc: Document, frame: string | null = null): FieldInfo[] {
  const out: FieldInfo[] = [];
  const groups = new Set<string>();
  const nodes = Array.from(doc.querySelectorAll("input,textarea,select,[contenteditable=''],[contenteditable='true'],[role='textbox']"));
  for (const el of nodes) {
    const tag = el.tagName.toLowerCase();
    const isCE = el.getAttribute("contenteditable") != null || el.getAttribute("role") === "textbox";
    if (isCE && el.parentElement?.closest("[contenteditable=''],[contenteditable='true']")) continue; // inner nodes of an editor
    const type = tag === "input" ? ((el as HTMLInputElement).type || "text").toLowerCase() : isCE ? "" : tag === "select" ? "select" : "";
    if (SKIP_TYPES.has(type)) continue;
    if ((el as HTMLInputElement).disabled || ((el as HTMLInputElement).readOnly && !isCE)) continue;
    if (type !== "file" && !isVisible(el)) continue; // file inputs are often visually hidden behind a button
    if (looksLikeSearch(el)) continue;
    let label = labelFor(el);
    let options: string[] = [];
    if (type === "radio" || type === "checkbox") {
      const name = (el as HTMLInputElement).name;
      const key = `${frame}|${name}`;
      if (name) {
        if (groups.has(key)) continue;
        groups.add(key);
        const members = Array.from(doc.getElementsByName(name)).filter((m) => m.tagName === "INPUT");
        options = members.map((m) => clean(textOf(m.closest("label")) || m.getAttribute("aria-label") || (m as HTMLInputElement).value, 200)).filter(Boolean).slice(0, 50);
        const legend = el.closest("fieldset")?.querySelector("legend");
        const group = el.closest("[role='radiogroup'],[role='group']");
        label = textOf(legend ?? null) || byIds(doc, group?.getAttribute("aria-labelledby") ?? null) || label;
      }
    }
    if (tag === "select") options = Array.from((el as HTMLSelectElement).options).map((o) => clean(o.textContent, 200)).filter((t) => t && !/^(select|choose|--)/i.test(t)).slice(0, 50);
    const ml = (el as HTMLInputElement).maxLength;
    const dataMax = Number(el.getAttribute("data-maxlength") || el.getAttribute("data-max-length") || el.getAttribute("data-max") || 0);
    const value = isCE ? (el as HTMLElement).innerText ?? el.textContent ?? "" : (el as HTMLInputElement).value ?? "";
    out.push({
      field_id: registerElement(el), label: clean(label, 1000), help: helpFor(el, label), tag: isCE ? "contenteditable" : tag, type,
      name: clean(el.getAttribute("name"), 200), required: isRequired(el, label),
      maxlength: ml && ml > 0 ? ml : dataMax > 0 ? dataMax : null, options, accepts_file: type === "file", frame,
      value_length: Array.from(value).length,
    });
    if (out.length >= 150) break;
  }
  return out;
}

/** A single element as a field (manual activation: right-click or "pick a field"). */
export function describe(el: Element): FieldInfo | null {
  const target = el.closest("textarea,input,select,[contenteditable=''],[contenteditable='true'],[role='textbox']");
  if (!target) return null;
  const fields = findFields(target.ownerDocument).filter((f) => fieldElement(f.field_id) === target);
  if (fields[0]) return fields[0];
  // detection skipped it (e.g. looked like search): the founder chose it, so describe it anyway
  const label = labelFor(target);
  return { field_id: registerElement(target), label, help: helpFor(target, label), tag: target.tagName.toLowerCase(), type: (target as HTMLInputElement).type ?? "",
    name: clean(target.getAttribute("name")), required: isRequired(target, label), maxlength: (target as HTMLInputElement).maxLength > 0 ? (target as HTMLInputElement).maxLength : null,
    options: [], accepts_file: false, frame: null, value_length: 0 };
}
