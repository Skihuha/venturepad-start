// ── MyGee follows the cursor (computers only) ─────────────────────────────────
// A small MyGee head trails the mouse pointer, down and to the right so it never
// covers what the founder is pointing at. It never speaks on its own: it's a
// reminder that right-click → "Ask MyGee about this" is there. Hidden while
// typing, over fields, videos and frames, when the pointer leaves the window,
// while MyGee's own card, menu or video is open, on touch screens and with reduced
// motion. Switched off from the Ask MyGee panel (setGeeFollow), remembered per
// device. CSS transform only, one element, no re-render per mouse move.
import { useEffect, useRef, useState } from "react";
import { GAvatar } from "./GAvatar";
import { trackEvent } from "@/lib/funnel";

const KEY = "vp-gee-follow";
const EVENT = "vp:gee-follow";

export function geeFollowOn(): boolean {
  try { return localStorage.getItem(KEY) !== "off"; } catch { return true; }
}
export function setGeeFollow(on: boolean) {
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* storage blocked */ }
  trackEvent("gee_follow", { on });
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { on } }));
}
/** A computer with a mouse, motion allowed. */
export function canFollow(): boolean {
  return typeof window !== "undefined"
    && window.matchMedia("(hover: hover) and (pointer: fine)").matches
    && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const QUIET = "input, textarea, select, [contenteditable=''], [contenteditable='true'], video, iframe, [data-gee-pointer], [data-gee-quiet]";

export function GeeFollower() {
  const [on, setOn] = useState(() => canFollow() && geeFollowOn());
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const onToggle = (e: Event) => setOn(canFollow() && !!(e as CustomEvent<{ on: boolean }>).detail?.on);
    window.addEventListener(EVENT, onToggle);
    return () => window.removeEventListener(EVENT, onToggle);
  }, []);

  useEffect(() => {
    if (!on) return;
    const el = ref.current;
    if (!el) return;
    let raf = 0, x = -100, y = -100, hidden = true;
    const typing = () => { const a = document.activeElement; return !!a && a !== document.body && !!a.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']"); };
    const paint = () => {
      raf = 0;
      el.style.transform = `translate3d(${x + 16}px, ${y + 20}px, 0)`;
      el.style.opacity = hidden ? "0" : "1";
    };
    const queue = () => { if (!raf) raf = requestAnimationFrame(paint); };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      x = e.clientX; y = e.clientY;
      const t = e.target instanceof Element ? e.target : null;
      // MyGee's own card or menu open anywhere: step back.
      hidden = !!t?.closest(QUIET) || typing() || !!document.querySelector("[data-gee-pointer], [data-gee-video]");
      queue();
    };
    const onLeave = (e: MouseEvent) => { if (!e.relatedTarget) { hidden = true; queue(); } };
    const onKey = () => { if (typing()) { hidden = true; queue(); } };
    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("mouseout", onLeave);
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("mouseout", onLeave);
      document.removeEventListener("keydown", onKey);
    };
  }, [on]);

  if (!on) return null;
  return (
    <span ref={ref} aria-hidden data-testid="gee-follower"
      className="pointer-events-none fixed left-0 top-0 z-[80] opacity-0 transition-[transform,opacity] duration-150 ease-out will-change-transform">
      <GAvatar size="sm" facing className="drop-shadow-md" />
    </span>
  );
}
