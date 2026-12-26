// ── MyGee's one-minute walkthrough, as a small video on the page ──────────────
// Computers: opens beside the cursor and stays put. Phones: sits above the tab bar,
// about half the screen. Never a modal: the page behind keeps working, Escape or ×
// closes it, opening another page closes it. Starts without sound (every word is in
// MyGee's chat boxes); reduced motion, save-data and 2G wait for a tap. Ends on the
// founder's real next step. If the video can't load, onFail runs (the 3-stop walk).
// When and where: lib/walkthrough.ts. The files are drawn by hand-made scenes, see docs/WALKTHROUGH_VIDEO.md.
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Pause, Play, RotateCcw, Volume2, VolumeX, X } from "@/components/icons";
import { loadFounderPath } from "@/lib/founder-path";
import { trackEvent } from "@/lib/funnel";
import { G_WALK } from "@/content/g-copy";
import { BAR_H, VIDEO, shouldAutoplay, spotFor, stopAt, stopFill, transcript, type VideoCut } from "@/lib/walkthrough";
import { cn } from "@/lib/utils";
import computerSrc from "@/assets/walkthrough/computer.mp4";
import phoneSrc from "@/assets/walkthrough/phone.mp4";
import computerPoster from "@/assets/walkthrough/computer.jpg";
import phonePoster from "@/assets/walkthrough/phone.jpg";

export interface WalkthroughVideoProps {
  /** The last place the cursor rested; null when unknown. */
  cursor: { x: number; y: number } | null;
  /** "auto" (first visit) or "replay" (they pressed Tutorials or Show me around). */
  via: "auto" | "replay";
  onClose: () => void;
  onFail: () => void;
}

const BTN = "h-11 w-11 shrink-0 inline-flex items-center justify-center rounded-full text-[#0F1419] hover:bg-[#EEF1F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F661A]";

export function WalkthroughVideo({ cursor, via, onClose, onFail }: WalkthroughVideoProps) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [cut] = useState<VideoCut>(() => (window.matchMedia("(max-width: 767px)").matches ? "phone" : "computer"));
  const phone = cut === "phone";
  const [auto] = useState(shouldAutoplay);
  const [view, setView] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(auto);
  const [muted, setMuted] = useState(true);
  const video = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  const time = useRef(0);
  const { data: path } = useQuery({ queryKey: ["founder-path"], queryFn: loadFounderPath, staleTime: 60_000 });
  const next = path?.next ?? null;
  const showButton = t >= VIDEO.buttonAt;

  const close = (how: "x" | "escape" | "page" | "button") => {
    trackEvent("gee_tour_video", { action: how === "button" ? "next_step" : "close", how, via, cut, stop: stopAt(time.current), seconds: Math.round(time.current) });
    const back = opener.current;
    if ((how === "x" || how === "escape") && box.current?.contains(document.activeElement) && back instanceof HTMLElement && back.isConnected) back.focus();
    onClose();
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    trackEvent("gee_tour_video", { action: "open", via, cut, autoplay: auto });
    // Pressed on purpose: put the keyboard here. On a first visit, leave the focus alone.
    if (via === "replay") { opener.current = document.activeElement; box.current?.focus({ preventScroll: true }); }
    if (auto) void video.current?.play().catch(() => setStarted(false));
    const onSize = () => setView({ w: window.innerWidth, h: window.innerHeight });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector('[role="dialog"][data-state="open"]')) closeRef.current("escape");
    };
    window.addEventListener("resize", onSize);
    document.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("resize", onSize); document.removeEventListener("keydown", onKey); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // They went somewhere else: the tour did its job.
  const from = useRef(pathname);
  useEffect(() => { if (pathname !== from.current) closeRef.current("page"); }, [pathname]);

  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) { setStarted(true); void v.play().catch(() => setStarted(false)); } else v.pause();
  };
  const replay = () => {
    const v = video.current;
    if (!v) return;
    v.currentTime = 0;
    void v.play().catch(() => undefined);
  };
  const goNext = () => { const href = next?.href; close("button"); if (href) navigate(href); };

  const spot = phone ? null : spotFor(cursor, view);
  return (
    <div ref={box} tabIndex={-1} role="region" aria-label={G_WALK.videoLabel} data-testid="gee-walkthrough" data-gee-quiet data-gee-video
      className={cn("vp-floating g-video-in fixed z-[99] overflow-hidden rounded-[20px] bg-white text-[#0F1419] shadow-2xl ring-1 ring-black/10 focus:outline-none",
        phone && "left-1/2 -translate-x-1/2 w-[min(calc(100vw-16px),calc(50dvh-60px))] min-w-[240px] bottom-[calc(66px+env(safe-area-inset-bottom,0px))]")}
      style={spot ? { left: spot.left, top: spot.top, width: spot.width, transformOrigin: `${spot.originX}px ${spot.originY}px` } : { transformOrigin: "50% 100%" }}>
      <div className="relative aspect-square bg-white">
        <video ref={video} src={phone ? phoneSrc : computerSrc} poster={auto ? undefined : phone ? phonePoster : computerPoster}
          muted={muted} playsInline preload={auto ? "auto" : "none"} aria-hidden="true" tabIndex={-1} className="block h-full w-full"
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
          onTimeUpdate={(e) => { time.current = e.currentTarget.currentTime; setT(time.current); }}
          onEnded={() => trackEvent("gee_tour_video", { action: "finish", via, cut })}
          onError={() => { trackEvent("gee_tour_video", { action: "error", via, cut }); onFail(); }} />
        {!started && (
          <button type="button" onClick={toggle} data-testid="walkthrough-start"
            className="absolute inset-0 flex items-end justify-center pb-6 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[#2F661A]">
            <span className="inline-flex items-center gap-2 rounded-full bg-[#0F1419] px-5 min-h-[48px] text-base font-semibold text-white shadow-lg"><Play className="h-4 w-4" /> {G_WALK.videoStart}</span>
          </button>
        )}
      </div>
      <ol className="sr-only">{transcript(cut).map((line) => <li key={line}>{line}</li>)}</ol>
      <div className="flex items-center gap-0.5 border-t border-[#E6EAEC] px-2" style={{ height: BAR_H }}>
        {showButton ? (
          <>
            <button type="button" onClick={goNext} data-testid="walkthrough-next"
              className="flex-1 min-w-0 min-h-[44px] rounded-full bg-[#7ED957] px-3 text-sm font-semibold text-[#0F1419] inline-flex items-center justify-center gap-2 hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#2F661A]">
              <span className="truncate">{next?.cta ?? G_WALK.videoDone}</span> {next && <ArrowRight className="h-4 w-4 shrink-0" />}
            </button>
            <button type="button" className={BTN} onClick={replay} aria-label={G_WALK.videoAgain}><RotateCcw className="h-[18px] w-[18px]" /></button>
          </>
        ) : (
          <>
            <div className="flex flex-1 gap-[3px] px-2" aria-hidden="true">
              {Array.from({ length: VIDEO.stops }, (_, i) => (
                <span key={i} className="h-[5px] flex-1 overflow-hidden rounded-full bg-[#DFE5E2]"><span className="block h-full bg-[#4FAE2B]" style={{ width: `${stopFill(t, i) * 100}%` }} /></span>
              ))}
            </div>
            <button type="button" className={BTN} onClick={() => { setMuted((m) => !m); if (muted) trackEvent("gee_tour_video", { action: "sound", via, cut }); }}
              aria-label={muted ? G_WALK.videoSoundOn : G_WALK.videoSoundOff}>
              {muted ? <VolumeX className="h-[18px] w-[18px]" /> : <Volume2 className="h-[18px] w-[18px]" />}
            </button>
            <button type="button" className={BTN} onClick={toggle} aria-label={playing ? G_WALK.videoPause : G_WALK.videoPlay}>
              {playing ? <Pause className="h-[18px] w-[18px]" /> : <Play className="h-[18px] w-[18px]" />}
            </button>
          </>
        )}
        <button type="button" className={BTN} onClick={() => close("x")} aria-label={G_WALK.videoClose} data-testid="walkthrough-close"><X className="h-6 w-6" /></button>
      </div>
    </div>
  );
}

export default WalkthroughVideo;
