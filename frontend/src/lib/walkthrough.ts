// ── MyGee's one-minute walkthrough video: when it opens, where, for how long ────
// Pure helpers for components/walkthrough/WalkthroughVideo.tsx. A new founder answers MyGee's
// goal questions, lands on Home, and the video opens beside the cursor, once
// (Pending → seen, kept per person on this device). Replay: Tutorials, "Show me
// around" and Ask MyGee. Founders only: investors and advisors have other menus.

export type VideoCut = "computer" | "phone";

/** Seconds: each stop of the video starts here (the cut is on the music, every 4 bars). */
const STOP_S = (60 / 134) * 16;
export const VIDEO = { stops: 8, seconds: 59.6, buttonAt: 7 * STOP_S + 4.6 };

/** How full each progress segment is (0 to 1) at time t. The last one runs to the end. */
export function stopFill(t: number, i: number): number {
  const start = i * STOP_S;
  const len = i === VIDEO.stops - 1 ? VIDEO.seconds - start : STOP_S;
  return Math.max(0, Math.min(1, (t - start) / len));
}
/** Which stop (1 to 8) is playing at time t. */
export const stopAt = (t: number): number => Math.max(1, Math.min(VIDEO.stops, Math.floor(t / STOP_S) + 1));

/** What MyGee says in the video, for screen readers. */
export function transcript(cut: VideoCut): string[] {
  const phone = cut === "phone";
  return [
    "Hi! I'm MyGee, your co-founder. One minute, and you'll know your way around.",
    "Start each visit on Home. It shows our next step.",
    phone ? "In Tools we get ready: know yourself, fix the deck, practise the pitch." : "Every tool is in the menu on the left. First we get ready: know yourself, fix the deck, practise.",
    "Then we find investors who fit, and see what you'd keep.",
    "Funding calls, closest deadline first. Save one and I'll keep the date.",
    "In the Founder Vault, upload your deck once. Every tool reads it, and you share it from here.",
    phone ? "Stuck? Open Ask MyGee, tap Point at something, then tap it." : "Stuck? Right-click anything and I'll explain it.",
    "That's the tour. Let's take our first step together. Press the button below when you're ready.",
  ];
}

// ── Where it opens on a computer ─────────────────────────────────────────────
export const BAR_H = 60;
const GAP = 18, EDGE = 12, MAX_W = 380, MIN_W = 240;
export interface Spot { left: number; top: number; width: number; originX: number; originY: number }
/** Beside the cursor (right and below, else the other side), always whole on screen. */
export function spotFor(cursor: { x: number; y: number } | null, view: { w: number; h: number }): Spot {
  const width = Math.max(MIN_W, Math.min(MAX_W, view.w - EDGE * 2, view.h - BAR_H - EDGE * 2));
  const height = width + BAR_H;
  const c = cursor ?? { x: view.w * 0.55, y: view.h * 0.25 };
  let left = c.x + GAP;
  if (left + width > view.w - EDGE) left = c.x - width - GAP;
  left = Math.max(EDGE, Math.min(left, view.w - width - EDGE));
  const top = Math.max(EDGE, Math.min(c.y + GAP, view.h - height - EDGE));
  return { left, top, width, originX: Math.max(0, Math.min(width, c.x - left)), originY: Math.max(0, Math.min(height, c.y - top)) };
}

// ── Once per person ──────────────────────────────────────────────────────────
const KEY = "vp-walkthrough:";
const get = (id: string) => { try { return localStorage.getItem(KEY + id); } catch { return null; } };
const set = (id: string, v: string) => { try { localStorage.setItem(KEY + id, v); } catch { /* storage blocked */ } };
/** The goal questions opened, so this is a new founder: play it when they reach Home. */
export function walkthroughDue(userId: string) { if (!get(userId)) set(userId, "due"); }
export const isWalkthroughDue = (userId: string) => get(userId) === "due";
export const walkthroughSeen = (userId: string) => set(userId, "seen");

/** Save-data or a very slow connection: wait for a tap instead of downloading. */
export function shouldAutoplay(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !c?.saveData && !/2g/.test(c?.effectiveType ?? "");
}
