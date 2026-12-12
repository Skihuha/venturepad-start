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
