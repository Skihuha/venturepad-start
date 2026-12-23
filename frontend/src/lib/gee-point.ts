// ── "Ask MyGee about this": which part of the page was pointed at ─────────────
// Used by components/g/GeePointer.tsx. Walks up from the element the founder
// right-clicked, tapped or focused to the nearest one MyGee has notes on
// (content/gee-anchors.ts), by its data-gee, data-testid or data-tour name, and
// falls back to the page's own notes. Also decides when the browser's own
// right-click menu must stay: text selected, links, images, fields, Shift.
import { toolForPath } from "@/lib/tools";

const NAME_ATTRS = ["data-gee", "data-testid", "data-tour"] as const;

export interface PointedAt { key: string; el: Element | null }

/** The nearest element (itself or a parent) whose name has notes, or null. */
export function anchorFor(start: Element | null, has: (key: string) => boolean): PointedAt | null {
  for (let el: Element | null = start; el && el !== document.body; el = el.parentElement) {
    for (const a of NAME_ATTRS) {
      const v = el.getAttribute(a);
      if (v && has(v)) return { key: v, el };
    }
  }
  return null;
}

/** The page's own notes key for a path ("page:home", "page:deck-doctor"…). */
export function pageKey(pathname: string): string {
  if (pathname.startsWith("/dashboard")) return "page:home";
  const tool = toolForPath(pathname);
  return tool ? `page:${tool.slug}` : "page:general";
}

/** Pointed-at part, else the page. */
export function resolvePoint(start: Element | null, pathname: string, has: (key: string) => boolean): PointedAt {
  return anchorFor(start, has) ?? { key: has(pageKey(pathname)) ? pageKey(pathname) : "page:general", el: null };
}

const BROWSER_MENU = "a[href], img, video, audio, canvas, input, textarea, select, [contenteditable=''], [contenteditable='true'], [data-browser-menu]";

/** True when the right-click should open the browser's own menu, not MyGee's. */
export function wantsBrowserMenu(target: Element | null, opts: { shiftKey: boolean; selectedText: string }): boolean {
  if (opts.shiftKey) return true;
  if (opts.selectedText.trim()) return true; // copying text
  if (!target) return true;
  return !!target.closest(BROWSER_MENU);
}

/** True while the founder is typing (the "?" key must type a question mark there). */
export function isTyping(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']");
}

/**
 * Where to put the explanation card on a computer: under the element when it
 * fits, else above, kept inside the window. Phones use a bottom sheet instead.
 */
export function cardPosition(rect: { top: number; bottom: number; left: number; width: number } | null,
  view: { width: number; height: number }, card: { width: number; height: number }, gap = 10): { top: number; left: number } {
  if (!rect) return { top: Math.max(gap, (view.height - card.height) / 2), left: Math.max(gap, (view.width - card.width) / 2) };
  const below = rect.bottom + gap;
  const above = rect.top - gap - card.height;
  const top = below + card.height <= view.height - gap ? below : above >= gap ? above : Math.max(gap, view.height - card.height - gap);
  const left = Math.min(Math.max(gap, rect.left + rect.width / 2 - card.width / 2), view.width - card.width - gap);
  return { top, left: Math.max(gap, left) };
}
