// ── "Ask MyGee about this": point at any part of the app, MyGee explains it ─────
// Three ways in, all on request (MyGee never opens this by itself):
//   • computers: right-click a part → a small menu → "Ask MyGee about this".
//     The browser's own menu stays on links, images, fields, selected text and
//     Shift + right-click (lib/gee-point.ts wantsBrowserMenu).
//   • keyboard: focus a part and press "?".
//   • phones: Ask MyGee → "Point at something", then tap any part of the screen
//     (the "vp:gee-point" window event).
// MyGee moves to the part, outlines it and says what it is (content/gee-anchors.ts,
// static text), with a line for the founder's goal and "Ask a follow-up", which
// opens MyGee chat with the question started ("vp:gee-ask"). Mounted once in AppLayout.
//
// Walk mode ("vp:gee-walk", walkWithGee): MyGee moves from stop to stop
// (lib/gee-walk.ts: "Show me around", or a tool's first visit), one line at
// each, Next / Got it. Any tap outside the card ends it.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, MessageCircle, X } from "@/components/icons";
import { GAvatar } from "./GAvatar";
import { GEE_ANCHORS } from "@/content/gee-anchors";
import { G_POINT as C, G_WALK as W } from "@/content/g-copy";
import type { WalkStop } from "@/lib/gee-walk";
import { resolvePoint, wantsBrowserMenu, isTyping, cardPosition, type PointedAt } from "@/lib/gee-point";
import { useFounderGoal } from "@/lib/goals";
import { cn } from "@/lib/utils";
import { trackEvent } from "@/lib/funnel";
import { useIsMobile } from "@/hooks/use-mobile";
import { useAuthStore } from "@/stores/auth-store";

export const GEE_POINT_EVENT = "vp:gee-point";
export const GEE_ASK_EVENT = "vp:gee-ask";

/** Start "Point at something" mode (phones' way in; works everywhere). */
export function startPointing() { window.dispatchEvent(new CustomEvent(GEE_POINT_EVENT)); }
export const GEE_WALK_EVENT = "vp:gee-walk";
export interface WalkRequest { id: string; stops: WalkStop[]; onResult?: (shown: boolean) => void }
/** MyGee walks to each stop in turn. onResult(false) when none of them is on screen. */
export function walkWithGee(req: WalkRequest) { window.dispatchEvent(new CustomEvent<WalkRequest>(GEE_WALK_EVENT, { detail: req })); }

/** Open MyGee chat with a question started (not sent: the founder finishes it). */
export function askGee(text: string) { window.dispatchEvent(new CustomEvent(GEE_ASK_EVENT, { detail: { text } })); }

// A walk steps aside while a dialog is open (.vp-floating in index.css): on a founder's first
// visit the goal questions open over it, and nothing on top of them could be pressed.
const ASIDE = "vp-floating";
const has = (k: string) => k in GEE_ANCHORS;
const CARD_W = 320;
type Via = "right_click" | "key" | "tap" | "walk";
interface Shown extends PointedAt {
  via: Via; from: { x: number; y: number } | null;
  /** Walk mode: MyGee's line, an optional title, and where this stop is in the walk. */
  walkText?: string; walkTitle?: string; step?: { i: number; n: number; prev: number | null };
}
interface Walk extends WalkRequest { i: number; reported: boolean }

const byName = (k: string) => document.querySelector(`[data-gee="${k}"],[data-testid="${k}"],[data-tour="${k}"]`);
/** The first of a stop's names that is on screen now (rendered and not hidden). */
function findStop(stop: WalkStop): { key: string; el: Element } | null {
  for (const k of stop.keys) {
    const el = byName(k);
    if (el) { const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0) return { key: k, el }; }
  }
  return null;
}

export function GeePointer() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const user = useAuthStore((s) => s.user);
  const { data: goal } = useFounderGoal(user?.role === "founder");
  const [menu, setMenu] = useState<{ x: number; y: number; at: PointedAt } | null>(null);
  const [pointing, setPointing] = useState(false);
  const [shown, setShown] = useState<Shown | null>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [cardH, setCardH] = useState(180);
  const [geeAt, setGeeAt] = useState<{ x: number; y: number } | null>(null);
  const [walk, setWalk] = useState<Walk | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const geeAtRef = useRef<{ x: number; y: number } | null>(null);
  geeAtRef.current = geeAt;

  const show = useCallback((at: PointedAt, via: Via, from: { x: number; y: number } | null) => {
    setMenu(null);
    setPointing(false);
    setShown({ ...at, via, from });
    if (via !== "walk") trackEvent("gee_point", { key: at.key, via });
    if (at.el) {
      const r = at.el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) {
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        at.el.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
      }
    }
  }, []);
  const close = useCallback(() => { setShown(null); setMenu(null); setPointing(false); setWalk(null); }, []);

  // ── Ways in ──────────────────────────────────────────────────────────────
  useEffect(() => {
    const ours = (t: EventTarget | null) => t instanceof Element && !!t.closest("[data-gee-pointer]");
    const onContext = (e: MouseEvent) => {
      const t = e.target instanceof Element ? e.target : null;
      if (ours(t)) return;
      // A long-press on a phone also fires this: leave phones their own menu and text selection.
      if ((e as PointerEvent).pointerType === "touch" || window.matchMedia("(hover: none)").matches) return;
      if (wantsBrowserMenu(t, { shiftKey: e.shiftKey, selectedText: String(window.getSelection() ?? "") })) { setMenu(null); return; }
      e.preventDefault();
      setShown(null);
      setMenu({ x: e.clientX, y: e.clientY, at: resolvePoint(t, window.location.pathname, has) });
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { close(); return; }
      if (e.key !== "?" || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      const focused = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
      if (ours(focused)) return;
      e.preventDefault();
      const r = focused?.getBoundingClientRect();
      show(resolvePoint(focused, window.location.pathname, has), "key", r ? { x: r.left, y: r.top } : null);
    };
    const onPoint = () => { setShown(null); setMenu(null); setWalk(null); setPointing(true); };
    const onWalk = (e: Event) => {
      const req = (e as CustomEvent<WalkRequest>).detail;
      if (!req?.stops?.length) return;
      setMenu(null); setPointing(false); setShown(null);
      setWalk({ ...req, i: 0, reported: false });
      trackEvent("gee_walk", { id: req.id });
    };
    document.addEventListener("contextmenu", onContext);
    document.addEventListener("keydown", onKey);
    window.addEventListener(GEE_POINT_EVENT, onPoint);
    window.addEventListener(GEE_WALK_EVENT, onWalk);
    return () => {
      window.removeEventListener(GEE_WALK_EVENT, onWalk);
      document.removeEventListener("contextmenu", onContext);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener(GEE_POINT_EVENT, onPoint);
    };
  }, [close, show]);

  // Point mode: the next tap anywhere (but our banner) is the question, not a click.
  useEffect(() => {
    if (!pointing) return;
    document.documentElement.classList.add("gee-pointing");
    const onClick = (e: MouseEvent) => {
      const t = e.target instanceof Element ? e.target : null;
      if (t?.closest("[data-gee-pointer]")) return;
      e.preventDefault();
      e.stopPropagation();
      show(resolvePoint(t, window.location.pathname, has), "tap", { x: e.clientX, y: e.clientY });
    };
    document.addEventListener("click", onClick, true);
    return () => { document.documentElement.classList.remove("gee-pointing"); document.removeEventListener("click", onClick, true); };
  }, [pointing, show]);

  // A small menu closes on any outside click or scroll.
  useEffect(() => {
    if (!menu) return;
    const off = (e: Event) => { if (!(e.target instanceof Element && e.target.closest("[data-gee-pointer]"))) setMenu(null); };
    const offScroll = () => setMenu(null);
    document.addEventListener("pointerdown", off);
    window.addEventListener("scroll", offScroll, { passive: true });
    return () => { document.removeEventListener("pointerdown", off); window.removeEventListener("scroll", offScroll); };
  }, [menu]);

  // Walk mode: find this stop (pages render late, so look for up to 2.5 s), else move on.
  useEffect(() => {
    if (!walk) return;
    const stop = walk.stops[walk.i];
    if (!stop) { if (!walk.reported) walk.onResult?.(false); close(); return; }
    let tries = 0;
    const t = setInterval(() => {
      const found = findStop(stop);
      if (!found && ++tries < 25) return;
      clearInterval(t);
      if (!found) { setWalk((w) => (w ? { ...w, i: w.i + 1 } : w)); return; }
      const present = walk.stops.map((s, idx) => ({ idx, ok: idx === walk.i || !!findStop(s) })).filter((x) => x.ok);
      if (!walk.reported) { walk.onResult?.(true); setWalk((w) => (w ? { ...w, reported: true } : w)); }
      show({ key: found.key, el: found.el }, "walk", geeAtRef.current);
      const at = present.findIndex((x) => x.idx === walk.i);
      setShown((sh) => sh && ({ ...sh, walkText: stop.text, walkTitle: stop.title,
        step: { i: at + 1, n: present.length, prev: at > 0 ? present[at - 1].idx : null } }));
    }, 100);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walk?.i, walk?.id]);

  // During a walk, a tap anywhere but the card ends it (the tap still does its job).
  useEffect(() => {
    if (!walk) return;
    const off = (e: Event) => { if (!(e.target instanceof Element && e.target.closest("[data-gee-pointer]"))) close(); };
    document.addEventListener("pointerdown", off);
    return () => document.removeEventListener("pointerdown", off);
  }, [walk, close]);

  // A new page closes everything.
  useEffect(() => { close(); }, [pathname, close]);

  // Follow the pointed-at element while the page scrolls or resizes.
  useEffect(() => {
    if (!shown?.el) { setRect(null); return; }
    let raf = 0;
    const tick = () => {
      const el = shown.el;
      setRect(el && el.isConnected ? el.getBoundingClientRect() : null);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [shown]);

  // MyGee starts where the founder pointed, then moves to the part's corner (CSS transition).
  useEffect(() => {
    if (!shown) { setGeeAt(null); return; }
    setGeeAt(shown.from);
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => {
      const r = shown.el?.getBoundingClientRect();
      if (r) setGeeAt({ x: Math.min(r.right - 18, window.innerWidth - 40), y: Math.max(4, r.top - 18) });
    }));
    return () => cancelAnimationFrame(raf);
  }, [shown]);

  useLayoutEffect(() => { if (cardRef.current) setCardH(cardRef.current.offsetHeight); }, [shown, rect?.height]);

  const note = shown ? GEE_ANCHORS[shown.key] ?? null : null;
  const walking = shown?.via === "walk" && !!walk;
  const title = shown?.walkTitle ?? note?.title ?? "";
  const body = walking ? shown?.walkText : note?.what;
  const last = !!shown?.step && shown.step.i >= shown.step.n;
  const nextStop = () => { if (last) close(); else setWalk((w) => (w ? { ...w, i: w.i + 1 } : w)); };
  const prevStop = () => { const p = shown?.step?.prev; if (p != null) setWalk((w) => (w ? { ...w, i: p } : w)); };
  // Phones: the card sits at the bottom, or at the top when the part is in the lower half.
  const phoneTop = isMobile && !!rect && rect.top > window.innerHeight / 2;
  const goalLine = note && goal ? note.goal?.[goal.goal] : undefined;
  const canOpen = !!note?.href && !pathname.startsWith(note.href);
  const pos = !isMobile && shown ? cardPosition(rect, { width: window.innerWidth, height: window.innerHeight }, { width: CARD_W, height: cardH }) : null;

  return (
    <>
      {menu && (
        <div data-gee-pointer role="menu" className="fixed z-[90] min-w-[220px] rounded-[10px] border border-border bg-popover text-popover-foreground shadow-lg p-1"
          style={{ top: Math.min(menu.y, window.innerHeight - 96), left: Math.min(menu.x, window.innerWidth - 236) }}>
          <button type="button" role="menuitem" autoFocus onClick={() => show(menu.at, "right_click", { x: menu.x, y: menu.y })}
            className="w-full flex items-center gap-2 rounded-md px-2 min-h-[40px] text-sm font-semibold hover:bg-accent/15 focus:bg-accent/15 focus:outline-none" data-testid="gee-menu-ask">
            <GAvatar size="sm" /> {C.menuAsk}
          </button>
          <p className="px-2 pb-1 pt-0.5 text-xs text-muted-foreground">{C.menuHint}</p>
        </div>
      )}

      {pointing && (
        <div data-gee-pointer role="status" className="fixed z-[90] left-3 right-3 top-3 mx-auto max-w-md rounded-full border border-accent/50 bg-card shadow-lg flex items-center gap-2 pl-1 pr-1 py-1" data-testid="gee-pointing">
          <GAvatar size="sm" />
          <p className="flex-1 text-sm font-semibold">{C.banner}</p>
          <button type="button" onClick={() => setPointing(false)} className="min-h-[40px] px-3 rounded-full text-sm font-semibold hover:bg-muted">{C.cancel}</button>
        </div>
      )}

      {shown && rect && (
        <div aria-hidden className={cn("pointer-events-none fixed z-[85] rounded-[10px] g-outline transition-[top,left,width,height] duration-200 motion-reduce:transition-none", walking && ASIDE)}
          style={{ top: rect.top - 2, left: rect.left - 2, width: rect.width + 4, height: rect.height + 4 }} data-testid="gee-outline" />
      )}
      {shown && geeAt && !isMobile && (
        <span aria-hidden className={cn("pointer-events-none fixed z-[86] transition-[top,left] duration-500 ease-out motion-reduce:transition-none", walking && ASIDE)} style={{ top: geeAt.y, left: geeAt.x }}>
          <GAvatar size="sm" facing />
        </span>
      )}

      {shown && body && (
        <div data-gee-pointer ref={cardRef} role="dialog" aria-label={title} data-testid={walking ? "gee-walk" : "gee-explain"}
          className={cn("fixed z-[90] border border-border bg-card shadow-xl p-4 g-rise", walking && ASIDE,
            isMobile ? "left-3 right-3 rounded-2xl" : "rounded-[12px]")}
          style={isMobile
            ? (phoneTop ? { top: "calc(12px + env(safe-area-inset-top, 0px))" } : { bottom: "calc(80px + env(safe-area-inset-bottom, 0px))" })
            : { top: pos!.top, left: pos!.left, width: CARD_W }}>
          <div className="flex items-start gap-2.5">
            <GAvatar size="md" facing />
            <div className="flex-1 min-w-0">
              {walking && shown.step && shown.step.n > 1 && <p className="text-xs font-semibold text-muted-foreground tabular-nums">{W.count(shown.step.i, shown.step.n)}</p>}
              <p className="font-semibold leading-snug">{title}</p>
              <p className="text-sm text-muted-foreground mt-0.5">{body}</p>
            </div>
            <button type="button" onClick={close} aria-label={C.close} className="-mr-2 -mt-2 h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          </div>
          {goalLine && <p className="mt-2 text-sm rounded-md bg-accent/10 border border-accent/30 px-2.5 py-1.5"><span className="font-semibold">{C.forYourGoal}</span> {goalLine}</p>}
          {walking ? (
            <div className="mt-3 flex items-center gap-2">
              {shown.step?.prev != null && (
                <button type="button" onClick={prevStop} data-testid="gee-walk-back"
                  className="inline-flex items-center min-h-[40px] px-3 rounded-full border border-border text-sm font-semibold hover:border-accent/60">
                  {W.back}
                </button>
              )}
              <button type="button" onClick={nextStop} autoFocus data-testid="gee-walk-next"
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-full bg-primary text-primary-foreground text-sm font-semibold">
                {last ? W.done : W.next} {!last && <ArrowRight className="h-4 w-4" />}
              </button>
              {canOpen && note && (
                <button type="button" onClick={() => { close(); navigate(note.href!); }}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-full border border-border text-sm font-semibold hover:border-accent/60">
                  {C.open(note.tool ?? note.title)}
                </button>
              )}
              {!last && <button type="button" onClick={close} className="ml-auto min-h-[40px] min-w-[40px] shrink-0 px-2 text-sm text-muted-foreground hover:text-foreground">{W.skip}</button>}
            </div>
          ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            {canOpen && note && (
              <button type="button" onClick={() => { close(); navigate(note.href!); }}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-full bg-primary text-primary-foreground text-sm font-semibold">
                {C.open(note.tool ?? note.title)} <ArrowRight className="h-4 w-4" />
              </button>
            )}
            <button type="button" onClick={() => { askGee(C.followUpText(title)); close(); }} data-testid="gee-follow-up"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-full border border-border text-sm font-semibold hover:border-accent/60">
              <MessageCircle className="h-4 w-4" /> {C.followUp}
            </button>
          </div>
          )}
        </div>
      )}
    </>
  );
}
