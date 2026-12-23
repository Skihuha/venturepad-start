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
  if ((el as HTMLElement).hidden || el.closest("[hidden],[aria-hidden='true'],template,[inert]")) return false;
  const win = el.ownerDocument.defaultView;
  if (!win) return false;
  for (let e: Element | null = el; e; e = e.parentElement ?? hostOf(e)) {
    if (e.hasAttribute("inert")) return false;
    const s = win.getComputedStyle(e);
    if (s.display === "none" || s.visibility === "hidden" || s.opacity === "0") return false;
  }
  return true;
}

/** The shadow host an element lives under, if any (web components, e.g. Salesforce portals). */
function hostOf(e: Element): Element | null {
  const r = e.getRootNode();
  return r instanceof (e.ownerDocument.defaultView?.ShadowRoot ?? ShadowRoot) ? r.host : null;
}
type Root = Document | ShadowRoot;
const rootOf = (el: Element): Root => el.getRootNode() as Root;
/** The document and every open shadow root inside it. */
export function rootsOf(doc: Document): Root[] {
  const out: Root[] = [doc];
  for (let i = 0; i < out.length && out.length < 500; i++) {
    for (const el of Array.from(out[i].querySelectorAll("*"))) if (el.shadowRoot) out.push(el.shadowRoot);
  }
  return out;
}
const queryAll = (roots: Root[], sel: string) => roots.flatMap((r) => Array.from(r.querySelectorAll(sel)));

const SKIP_TYPES = new Set(["hidden", "submit", "button", "reset", "image", "password", "search", "color", "range"]);
const SEARCHY = /\b(search|query|q|find|newsletter|subscribe|captcha|login|username|otp)\b/i;

function textOf(el: Element | null): string {
  if (!el) return "";
  // label text without the text of any inputs/selects inside it
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll("input,select,textarea,button,script,style,[aria-hidden='true']").forEach((n) => n.remove());
  return clean(copy.textContent);
}

function byIds(root: Root, ids: string | null): string {
  if (!ids) return "";
  return ids.split(/\s+/).map((id) => textOf(root.getElementById(id))).filter(Boolean).join(" ");
}

/** The question a field answers: explicit labels first, then nearby text. */
const CONTROL = "input,select,textarea,[role='radio'],[role='checkbox'],[role='listbox'],[role='combobox'],[contenteditable='true']";
let inEditorLabel = false;
const EDITOR_BOX = ".tox-tinymce,.mce-tinymce,.ck-editor,.cke,.ql-container,.fr-box,.note-editor";
const CONTROL_ITEM = "[role='radio'],[role='checkbox'],[role='option']";
const EDITOR_LABEL = /rich text|editor editing area|press alt|editable area|^editor\b|^body$/i;

/** Rich text editors (TinyMCE, CKEditor, Quill…) label themselves; the question belongs
 *  to the textarea they replaced or the box around them. */
function editorLabel(el: Element): string {
  const host = el.tagName === "BODY" ? (el.ownerDocument.defaultView?.frameElement ?? null) : el;
  if (!host) return "";
  // the editor's outer box, never the editing element itself (its class often says "editor")
  const box = host.closest(EDITOR_BOX)
    ?? host.parentElement?.closest("[class*='editor'],[class*='Editor']") ?? host.parentElement;
  if (!box) return "";
  for (let sib = box.previousElementSibling; sib; sib = sib.previousElementSibling) {
    const ta = sib.matches("textarea") ? sib : null;
    if (ta) { const t = labelFor(ta); if (t && !EDITOR_LABEL.test(t)) return t; }
    if (sib.matches(".ql-toolbar,[role='toolbar']")) continue;
    if (textOf(sib)) break;
  }
  if (box.contains(el) && box !== host && box.matches("[contenteditable]")) return "";
  const t = labelFor(box);
  return EDITOR_LABEL.test(t) ? "" : t;
}

export function labelFor(el: Element): string {
  const doc = rootOf(el);
  const id = el.getAttribute("id");
  const explicit = id ? textOf(Array.from(doc.querySelectorAll("label")).find((l) => l.htmlFor === id) ?? null) : "";
  if (explicit) return explicit;
  const wrap = el.closest("label");
  if (wrap && textOf(wrap)) return textOf(wrap);
  const aria = byIds(doc, el.getAttribute("aria-labelledby")) || clean(el.getAttribute("aria-label"));
  if (aria && !EDITOR_LABEL.test(aria)) return aria;
  if ((el.tagName === "BODY" || (aria && EDITOR_LABEL.test(aria))) && !inEditorLabel) {
    inEditorLabel = true;
    try { const t = editorLabel(el); if (t) return t; } finally { inEditorLabel = false; }
  }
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
      if (sib.matches(CONTROL) || sib.querySelector(CONTROL)) { before.length = 0; continue; }
      const t = textOf(sib);
      if (t) before.push(t);
    }
    if (before.length) return clean(before.slice(-2).join(" "), 1000);
    node = parent;
  }
  if (legend && textOf(legend)) return textOf(legend);
  return clean(el.getAttribute("placeholder") || el.getAttribute("title") || el.getAttribute("name")?.replace(/[_-]+/g, " "));
}

/** The element that shows the field's question, when it is a separate element
 *  (a <label>, the aria-labelledby element or the text just before the field), so
 *  MyGee's card can stay off it. */
export function labelElementFor(el: Element): Element | null {
  const doc = rootOf(el);
  if (el.tagName === "BODY" && el.ownerDocument.defaultView?.frameElement) return null;
  const id = el.getAttribute("id");
  const explicit = id ? Array.from(doc.querySelectorAll("label")).find((l) => l.htmlFor === id) : undefined;
  if (explicit && textOf(explicit)) return explicit;
  const wrap = el.closest("label");
  if (wrap && textOf(wrap)) return wrap;
  const ids = (el.getAttribute("aria-labelledby") ?? "").split(/\s+/).filter(Boolean);
  const byId = ids.length ? doc.querySelector(`#${CSS.escape(ids[0])}`) : null;
  if (byId && textOf(byId)) return byId;
  let node: Element | null = el;
  for (let depth = 0; depth < 4 && node?.parentElement; depth++) {
    const parent: Element = node.parentElement;
    let last: Element | null = null;
    for (const sib of Array.from(parent.children)) {
      if (sib === node || sib.contains(el)) break;
      if (sib.matches(CONTROL) || sib.querySelector(CONTROL)) { last = null; continue; }
      if (textOf(sib)) last = sib;
    }
    if (last) return last;
    node = parent;
  }
  return null;
}

/** Help text: described-by, hints and character counters near the field. */
export function helpFor(el: Element, label: string): string {
  // an editor's body inside a frame: its hints and counters sit around the frame
  if (el.tagName === "BODY" && el.ownerDocument.defaultView?.frameElement) el = el.ownerDocument.defaultView.frameElement;
  const doc = rootOf(el);
  const parts: string[] = [byIds(doc, el.getAttribute("aria-describedby"))];
  // start outside a rich text editor's own wrapper, where counters and hints live
  const editor = el.closest(EDITOR_BOX);
  const box = (editor?.parentElement ?? el).closest("[class*='field'],[class*='question'],[class*='form-group'],fieldset,li,.row,p,div");
  if (box) {
    box.querySelectorAll("small,[class*='hint'],[class*='help'],[class*='description'],[class*='counter'],[class*='limit'],[id*='hint'],[id*='help']").forEach((n) => {
      if (n.contains(el)) return;
      const t = textOf(n);
      if (t && t !== label && !parts.includes(t)) parts.push(t);
    });
    // "0 / 500" style counters
    const counter = /\b\d{1,6}\s*\/\s*(\d{2,6})\b\s*(words?|characters?|chars?)?/i.exec(textOf(box).replace(label, ""));
    if (counter && !parts.some((p) => /max \d+ (characters|words)/.test(p))) parts.push(`max ${counter[1]} ${/^w/i.test(counter[2] ?? "") ? "words" : "characters"}`);
  }
  const ph = el.getAttribute("placeholder");
  if (ph && /\b(characters?|words?|max)\b/i.test(ph)) parts.push(clean(ph));
  return clean(parts.filter(Boolean).join(" · "), 1000);
}

function isRequired(el: Element, label: string): boolean {
  return (el as HTMLInputElement).required || el.getAttribute("aria-required") === "true" || /\*\s*$|\(required\)|required question/i.test(label);
}
/** "Why us? *" → "Why us?" (the star becomes `required`). */
const tidyLabel = (l: string) => clean(l.replace(/^\s*\d{1,3}\s*(→|->|\.|\))\s*/, "").replace(/\s*(\*|\(required\)|required question)\s*$/i, "").replace(/\s*\*\s*(required question)?\s*$/i, ""), 1000);

function looksLikeSearch(el: Element): boolean {
  if (el.closest("[role='search'],form[action*='search']")) return true;
  const hints = [el.getAttribute("name"), el.getAttribute("id"), el.getAttribute("placeholder"), el.getAttribute("autocomplete")].filter(Boolean).join(" ");
  return SEARCHY.test(hints) && !(el instanceof (el.ownerDocument.defaultView?.HTMLTextAreaElement ?? HTMLTextAreaElement));
}

/** All application-like fields in a document (and its open shadow roots). Radio and
 *  checkbox groups become one field; so do ARIA widgets that stand in for them
 *  (Google Forms, Typeform, Microsoft Forms…: role=radiogroup / checkbox / listbox). */
export function findFields(doc: Document, frame: string | null = null): FieldInfo[] {
  const out: FieldInfo[] = [];
  const groups = new Set<string>();
  const roots = rootsOf(doc);
  const push = (f: Omit<FieldInfo, "frame">) => { if (out.length < 150) out.push({ ...f, frame }); };

  const nodes = queryAll(roots, "input,textarea,select,[contenteditable=''],[contenteditable='true'],[role='textbox']");
  for (const el of nodes) {
    const tag = el.tagName.toLowerCase();
    const isCE = el.getAttribute("contenteditable") != null || (el.getAttribute("role") === "textbox" && tag !== "input" && tag !== "textarea");
    if (isCE && el.parentElement?.closest("[contenteditable=''],[contenteditable='true']")) continue; // inner nodes of an editor
    const type = tag === "input" ? ((el as HTMLInputElement).type || "text").toLowerCase() : isCE ? "" : tag === "select" ? "select" : "";
    if (SKIP_TYPES.has(type)) continue;
    if ((el as HTMLInputElement).disabled || ((el as HTMLInputElement).readOnly && !isCE)) continue;
    // file inputs and choice inputs are often visually hidden behind styled controls
    if (type !== "file" && !((type === "radio" || type === "checkbox") && isVisible(el.closest("label") ?? el.parentElement ?? el)) && !isVisible(el)) continue;
    if (looksLikeSearch(el)) continue;
    let label = labelFor(el);
    let options: string[] = [];
    if (type === "radio" || type === "checkbox") {
      const name = (el as HTMLInputElement).name;
      const key = `${frame}|${name}`;
      if (name) {
        if (groups.has(key)) continue;
        groups.add(key);
        const members = Array.from(rootOf(el).querySelectorAll(`input[name="${name.replace(/["\\]/g, "\\$&")}"]`));
        options = members.map((m) => optionText(m)).filter(Boolean).slice(0, 50);
        const legend = el.closest("fieldset")?.querySelector("legend");
        const group = el.closest("[role='radiogroup'],[role='group']");
        label = textOf(legend ?? null) || byIds(rootOf(el), group?.getAttribute("aria-labelledby") ?? null) || clean(group?.getAttribute("aria-label")) || groupQuestion(group ?? el.closest("fieldset") ?? el.parentElement!, label);
      }
    }
    if (tag === "select") options = Array.from((el as HTMLSelectElement).options).map((o) => clean(o.textContent, 200)).filter((t) => t && !PLACEHOLDER.test(t)).slice(0, 50);
    const ml = (el as HTMLInputElement).maxLength;
    const dataMax = Number(el.getAttribute("data-maxlength") || el.getAttribute("data-max-length") || el.getAttribute("data-max") || 0);
    const value = isCE ? (el as HTMLElement).innerText ?? el.textContent ?? "" : (el as HTMLInputElement).value ?? "";
    push({
      field_id: registerElement(el), label: tidyLabel(label), help: helpFor(el, label), tag: isCE ? "contenteditable" : tag, type,
      name: clean(el.getAttribute("name"), 200), required: isRequired(el, label),
      maxlength: ml && ml > 0 ? ml : dataMax > 0 ? dataMax : null, options, accepts_file: type === "file",
      value_length: Array.from(value).length,
    });
  }

  // ARIA choice widgets (no native input behind them)
  const seen = new Set<Element>();
  const aria = queryAll(roots, "[role='radiogroup'],[role='listbox'],[role='combobox'],[role='radio'],[role='checkbox']")
    .filter((e) => !e.matches("input,select,textarea") && !e.closest("select"));
  for (const el of aria) {
    const role = el.getAttribute("role")!;
    // the element that stands for the whole question
    const group = role === "radio" ? (el.closest("[role='radiogroup']") ?? choiceBox(el, "radio"))
      : role === "checkbox" ? choiceBox(el, "checkbox")
      : role === "listbox" ? (el.closest("[role='combobox']") ?? el)
      : el;
    if (seen.has(group)) continue;
    seen.add(group);
    if (role === "listbox" && group !== el) continue; // a combobox's popup: the combobox is the field
    if (group.getAttribute("aria-disabled") === "true" || !isVisible(group)) continue;
    if (group.closest("[role='search'],nav,header,[role='menu'],[role='menubar'],[role='tablist']")) continue;
    if (group.querySelector("input[type='radio'],input[type='checkbox'],select")) continue; // native inputs inside: counted above
    const kind = role === "checkbox" ? "checkbox" : role === "radio" || role === "radiogroup" ? "radio" : "select";
    const options = ariaOptions(group, kind);
    if (kind !== "select" && options.length < 1) continue;
    const label = byIds(rootOf(group), group.getAttribute("aria-labelledby")) || clean(group.getAttribute("aria-label")) || groupQuestion(group, "");
    if (!label) continue;
    push({
      field_id: registerElement(group), label: tidyLabel(label), help: helpFor(group, label), tag: kind === "select" ? "select" : "div", type: kind,
      name: "", required: isRequired(group, label) || !!group.closest("[aria-required='true']"), maxlength: null, options,
      accepts_file: false, value_length: 0,
    });
  }
  return out;
}

const PLACEHOLDER = /^(select|choose|pick|--|please select|none selected)/i;

function optionText(m: Element): string {
  return clean(m.getAttribute("aria-label") || textOf(m.closest("label")) || byIds(rootOf(m), m.getAttribute("aria-labelledby")) || m.getAttribute("data-value") || m.getAttribute("data-answer-value") || (m as HTMLInputElement).value || textOf(m), 200);
}

/** Checkboxes or radios without a group element: the nearest box that holds all of them. */
function choiceBox(el: Element, role: string): Element {
  let box: Element = el.closest("[role='list'],[role='group']") ?? el.parentElement ?? el;
  for (let i = 0; i < 4 && box.parentElement; i++) {
    const up = box.parentElement;
    const mine = up.querySelectorAll(`[role='${role}']`).length;
    if (mine === box.querySelectorAll(`[role='${role}']`).length && !hasOtherQuestion(up, box)) { box = up; continue; }
    break;
  }
  return box;
}
function hasOtherQuestion(container: Element, inside: Element): boolean {
  return Array.from(container.querySelectorAll(CONTROL)).some((c) => !inside.contains(c));
}

function ariaOptions(group: Element, kind: string): string[] {
  const sel = kind === "checkbox" ? "[role='checkbox']" : kind === "radio" ? "[role='radio']" : "[role='option']";
  let items = Array.from(group.querySelectorAll(sel));
  if (!items.length && kind === "select") {
    const ids = `${group.getAttribute("aria-controls") ?? ""} ${group.getAttribute("aria-owns") ?? ""}`.trim();
    for (const id of ids.split(/\s+/).filter(Boolean)) {
      const list = rootOf(group).getElementById(id);
      if (list) items.push(...Array.from(list.querySelectorAll("[role='option']")));
    }
  }
  const seen = new Set<string>();
  return items.map((i) => optionText(i)).filter((t) => t && !PLACEHOLDER.test(t) && !seen.has(t) && !!seen.add(t)).slice(0, 50);
}

/** The question for a group of choices: its heading inside the question's box. */
function groupQuestion(group: Element, fallback: string): string {
  // a heading inside the question's own box (the box may hold the heading and the choices)
  const own = Array.from(group.querySelectorAll("[role='heading'],legend,h1,h2,h3,h4,h5,label")).find((h) => !h.querySelector(CONTROL) && !h.closest(CONTROL_ITEM));
  if (own && textOf(own)) return textOf(own);
  let node: Element = group;
  for (let depth = 0; depth < 6 && node.parentElement; depth++) {
    const parent: Element = node.parentElement;
    const before: string[] = [];
    for (const sib of Array.from(parent.children)) {
      if (sib === node) break;
      if (sib.matches(CONTROL) || sib.querySelector(CONTROL)) { before.length = 0; continue; }
      const h = sib.matches("[role='heading'],legend,label,h1,h2,h3,h4,h5") ? sib : sib.querySelector("[role='heading'],legend,h1,h2,h3,h4,h5");
      const t = textOf(h ?? sib);
      if (t) before.push(t);
    }
    if (before.length) return clean(before.slice(-2).join(" "), 1000);
    node = parent;
  }
  return fallback;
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
