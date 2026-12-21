// ── Putting an approved answer into a field ────────────────────────────────
// Sets the value the way a person typing would be seen by React, Vue, Angular and
// plain pages (native value setter + input/change events), then reads it back.
// Never submits, never presses Enter, never clicks a button.

export interface InsertResult { ok: boolean; actual: string; reason?: "not_found" | "not_text" | "too_long" | "reverted" | "mismatch" }

const norm = (s: string) => s.replace(/\r\n/g, "\n").replace(/ /g, " ").trimEnd();

function setNative(el: HTMLInputElement | HTMLTextAreaElement, text: string) {
  const win = el.ownerDocument.defaultView!;
  const proto = el.tagName === "TEXTAREA" ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  // the prototype setter bypasses frameworks' instance-level value tracking, so their onChange fires
  if (setter) setter.call(el, text); else el.value = text;
}

export async function insertText(el: Element | null, text: string): Promise<InsertResult> {
  if (!el || !el.isConnected) return { ok: false, actual: "", reason: "not_found" };
  const win = el.ownerDocument.defaultView!;
  const ce = el.getAttribute("contenteditable");
  const isCE = (el as HTMLElement).isContentEditable === true || (ce !== null && ce !== "false") || el.getAttribute("role") === "textbox";
  const isText = el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && ["text", "url", "email", "tel", "number", ""].includes((el as HTMLInputElement).type));
  if (!isText && !isCE) return { ok: false, actual: "", reason: "not_text" };

  if (isText) {
    const input = el as HTMLInputElement | HTMLTextAreaElement;
    if (input.maxLength > 0 && text.length > input.maxLength) return { ok: false, actual: input.value, reason: "too_long" };
    input.focus();
    input.dispatchEvent(new win.Event("focus", { bubbles: false }));
    setNative(input, text);
    input.dispatchEvent(new win.InputEvent("input", { bubbles: true, cancelable: false, inputType: "insertReplacementText", data: text }));
    input.dispatchEvent(new win.Event("change", { bubbles: true }));
    input.dispatchEvent(new win.Event("blur", { bubbles: false }));
    await settle(win);
    const actual = input.value;
    return norm(actual) === norm(text) ? { ok: true, actual } : { ok: false, actual, reason: actual === "" ? "reverted" : "mismatch" };
  }

  // rich editors: select everything, then insertText so the editor's own handlers run
  const host = el as HTMLElement;
  host.focus();
  const sel = win.getSelection();
  const range = el.ownerDocument.createRange();
  range.selectNodeContents(host);
  sel?.removeAllRanges();
  sel?.addRange(range);
  let done = false;
  try { done = el.ownerDocument.execCommand("insertText", false, text); } catch { done = false; }
  if (!done || norm(host.innerText ?? host.textContent ?? "") !== norm(text)) {
    host.textContent = text;
    host.dispatchEvent(new win.InputEvent("input", { bubbles: true, inputType: "insertReplacementText", data: text }));
  }
  await settle(win);
  const actual = host.innerText ?? host.textContent ?? "";
  return norm(actual) === norm(text) ? { ok: true, actual } : { ok: false, actual, reason: "mismatch" };
}

/** Lets frameworks re-render (two frames, or a short timeout where frames don't run). */
function settle(win: Window): Promise<void> {
  return new Promise((r) => {
    const t = setTimeout(r, 120);
    if (typeof win.requestAnimationFrame === "function") win.requestAnimationFrame(() => win.requestAnimationFrame(() => { clearTimeout(t); r(); }));
  });
}

// ── Choosing options (after the founder taps one in the panel) ──────────────
// Native selects, radio and checkbox groups, and the ARIA widgets forms draw instead
// (Google Forms, Typeform, Airtable…). Clicks an option like a person would; never a
// Next or Submit button.

const key = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
function matches(text: string, want: string) {
  const a = key(text), b = key(want);
  return a === b || (b.length >= 3 && (a.startsWith(b) || a.replace(/[^\p{L}\p{N} ]/gu, "") === b.replace(/[^\p{L}\p{N} ]/gu, "")));
}
const label = (el: Element) => (el.getAttribute("aria-label") || (el.closest("label")?.textContent) || el.getAttribute("data-value") || (el as HTMLInputElement).value || el.textContent || "").replace(/\s+/g, " ").trim();
const isOn = (el: Element) => (el as HTMLInputElement).checked === true || el.getAttribute("aria-checked") === "true" || el.getAttribute("aria-selected") === "true";
function press(el: Element) {
  const win = el.ownerDocument.defaultView!;
  (el as HTMLElement).scrollIntoView?.({ block: "center" });
  for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup"]) el.dispatchEvent(new win.MouseEvent(t, { bubbles: true, cancelable: true, view: win }));
  (el as HTMLElement).click();
}
const visible = (el: Element) => { const r = (el as HTMLElement).getBoundingClientRect?.(); return !!r && r.width > 0 && r.height > 0; };

export async function chooseOptions(el: Element | null, wanted: string[]): Promise<InsertResult> {
  if (!el || !el.isConnected) return { ok: false, actual: "", reason: "not_found" };
  const win = el.ownerDocument.defaultView!;
  const root = el.getRootNode() as Document | ShadowRoot;
  const done = (picked: string[]): InsertResult => ({ ok: wanted.every((w) => picked.some((p) => matches(p, w))), actual: picked.join("; "), reason: undefined });

  if (el.tagName === "SELECT") {
    const sel = el as HTMLSelectElement;
    const opts = Array.from(sel.options);
    for (const o of opts) o.selected = sel.multiple ? wanted.some((w) => matches(o.textContent ?? "", w)) : false;
    if (!sel.multiple) { const o = opts.find((x) => matches(x.textContent ?? "", wanted[0] ?? "")); if (o) { const setter = Object.getOwnPropertyDescriptor(win.HTMLSelectElement.prototype, "value")?.set; setter ? setter.call(sel, o.value) : (sel.value = o.value); } }
    sel.dispatchEvent(new win.Event("input", { bubbles: true }));
    sel.dispatchEvent(new win.Event("change", { bubbles: true }));
    await settle(win);
    return done(Array.from(sel.selectedOptions).map((o) => o.textContent ?? ""));
  }

  // native radio / checkbox group: `el` is one member
  if (el.tagName === "INPUT" && ["radio", "checkbox"].includes((el as HTMLInputElement).type)) {
    const name = (el as HTMLInputElement).name;
    const members = name ? Array.from(root.querySelectorAll<HTMLInputElement>(`input[name="${name.replace(/["\\]/g, "\\$&")}"]`)) : [el as HTMLInputElement];
    for (const m of members) {
      const want = wanted.some((w) => matches(label(m), w));
      if (want !== m.checked && (want || m.type === "checkbox")) press(m);
    }
    await settle(win);
    return done(members.filter((m) => m.checked).map(label));
  }

  // ARIA radiogroup / checkbox list
  const role = el.getAttribute("role");
  if (role !== "listbox" && role !== "combobox" && el.querySelector("[role='radio'],[role='checkbox']")) {
    const items = Array.from(el.querySelectorAll("[role='radio'],[role='checkbox']"));
    for (const it of items) {
      const want = wanted.some((w) => matches(label(it), w));
      if (want !== isOn(it) && (want || it.getAttribute("role") === "checkbox")) { press(it); await settle(win); }
    }
    await settle(win);
    return done(items.filter(isOn).map(label));
  }

  // ARIA listbox / combobox (Google Forms dropdowns, custom selects): open, pick, check
  const optionsNow = () => {
    const ids = `${el.getAttribute("aria-controls") ?? ""} ${el.getAttribute("aria-owns") ?? ""}`.trim().split(/\s+/).filter(Boolean);
    const lists = ids.map((id) => root.getElementById(id)).filter(Boolean) as Element[];
    const scoped = [el, ...lists].flatMap((r) => Array.from(r.querySelectorAll("[role='option']")));
    const anywhere = Array.from(el.ownerDocument.querySelectorAll("[role='option']")).filter(visible);
    return [...scoped.filter(visible), ...anywhere, ...scoped];
  };
  let opt = optionsNow().find((o) => visible(o) && matches(label(o), wanted[0] ?? ""));
  if (!opt) { press(el); await settle(win); await new Promise((r) => setTimeout(r, 250)); opt = optionsNow().find((o) => matches(label(o), wanted[0] ?? "")); }
  if (!opt) return { ok: false, actual: "", reason: "not_found" };
  press(opt);
  await settle(win);
  await new Promise((r) => setTimeout(r, 200));
  const chosen = Array.from(el.querySelectorAll("[role='option'][aria-selected='true']")).map(label);
  const shown = (el.textContent ?? "").replace(/\s+/g, " ");
  const ok = chosen.some((c) => matches(c, wanted[0] ?? "")) || shown.toLowerCase().includes(key(wanted[0] ?? ""));
  return { ok, actual: chosen[0] ?? (ok ? wanted[0] : shown.slice(0, 200)), reason: ok ? undefined : "mismatch" };
}

/** Options of a dropdown that only lists them once opened: open, read, close. */
export async function readOptions(el: Element | null): Promise<string[]> {
  if (!el || !el.isConnected) return [];
  const win = el.ownerDocument.defaultView!;
  press(el);
  await settle(win);
  await new Promise((r) => setTimeout(r, 250));
  const seen = new Set<string>();
  const out = Array.from(el.ownerDocument.querySelectorAll("[role='option']")).filter(visible).map(label)
    .filter((t) => t && !/^(select|choose|--)/i.test(t) && !seen.has(t) && !!seen.add(t)).slice(0, 50);
  el.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  el.ownerDocument.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await settle(win);
  return out;
}

// ── "//" shortcuts: replace what was typed with a value, where the caret is ──
/** The text before the caret in a box (input, textarea or rich editor). */
export function textBeforeCaret(el: Element): string {
  if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
    const i = el as HTMLInputElement;
    return i.value.slice(0, i.selectionStart ?? i.value.length);
  }
  const sel = el.ownerDocument.defaultView?.getSelection();
  if (!sel || !sel.rangeCount || !el.contains(sel.anchorNode)) return "";
  const r = el.ownerDocument.createRange();
  r.selectNodeContents(el);
  r.setEnd(sel.anchorNode!, sel.anchorOffset);
  return r.toString();
}

/** Replaces the `count` characters before the caret with `text` (an empty text deletes them). */
export async function replaceBeforeCaret(el: Element, count: number, text: string): Promise<boolean> {
  const win = el.ownerDocument.defaultView!;
  if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
    const i = el as HTMLInputElement;
    const end = i.selectionStart ?? i.value.length;
    const start = Math.max(0, end - count);
    const next = i.value.slice(0, start) + text + i.value.slice(end);
    if (i.maxLength > 0 && next.length > i.maxLength) return false;
    i.focus();
    setNative(i, next);
    i.dispatchEvent(new win.InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    i.dispatchEvent(new win.Event("change", { bubbles: true }));
    try { i.setSelectionRange(start + text.length, start + text.length); } catch { /* number inputs */ }
    await settle(win);
    return i.value === next;
  }
  (el as HTMLElement).focus();
  const sel = win.getSelection();
  if (!sel) return false;
  for (let n = 0; n < count; n++) sel.modify("extend", "backward", "character");
  let ok = false;
  try { ok = el.ownerDocument.execCommand(text ? "insertText" : "delete", false, text); } catch { ok = false; }
  await settle(win);
  return ok;
}
