// ── MyGee's 45-second tour, on the welcome tab ────────────────────────────────
// Opens once after install, beside the steps (above them on a narrow window), so it
// never covers the sign-in. Starts without sound: every word is in MyGee's chat boxes.
// Reduced motion waits for a click. "Watch the tour" at the top plays it again. The
// file ships inside the extension; if it can't play, the tour goes and the steps stay.
import { useEffect, useRef, useState } from "react";

const SEEN = "gee.tour_seen";
/** Seconds: a stop every 4 bars of the music; the button shows once MyGee points at it. */
export const STOP_S = (60 / 134) * 16;
export const TOUR = { stops: 6, seconds: 45.3, buttonAt: 5 * STOP_S + 4 };
export function tourFill(t: number, i: number): number {
  const start = i * STOP_S;
  return Math.max(0, Math.min(1, (t - start) / (i === TOUR.stops - 1 ? TOUR.seconds - start : STOP_S)));
}

export async function tourSeen(): Promise<boolean> {
  try { return !!(await chrome.storage.local.get(SEEN))[SEEN]; } catch { return true; }
}
export function markTourSeen() { chrome.storage.local.set({ [SEEN]: Date.now() }).catch(() => undefined); }

const LINES = [
  "Hi! I'm MyGee. I'm in your browser now. Here's how we write applications together.",
  "First, pin me. Click the puzzle piece, then the pin.",
  "Click into a box. I'll offer three answers from your files.",
  "Press Tab to put it in. Type // for quick facts.",
  "Or fill the whole form at once. You read it, then you send it.",
  "I stay out of your email, chats and documents. Press the button below and try me on a practice form.",
];

export function TourVideo({ signedIn, onTry, onSignIn, onClose, onEnd }: {
  signedIn: boolean; onTry: () => void; onSignIn: () => void; onClose: () => void; onEnd: () => void;
}) {
  const [auto] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const video = useRef<HTMLVideoElement>(null);
  const play = () => { void video.current?.play().catch(() => undefined); };
  useEffect(() => { markTourSeen(); if (auto) play(); }, [auto]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  const atEnd = t >= TOUR.buttonAt;
  return (
    <aside className="tour" aria-label="MyGee shows you how it works: a 45-second video" data-gee="welcome-tour">
      <video ref={video} src="tour/walkthrough.mp4" poster={auto ? undefined : "tour/walkthrough.jpg"} muted={muted} playsInline preload="auto" aria-hidden="true" tabIndex={-1}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} onEnded={onEnd} onError={onClose} />
      <ol className="sr">{LINES.map((l) => <li key={l}>{l}</li>)}</ol>
      <div className="tour-bar">
        {atEnd ? (
          <>
            <button className="btn primary grow" onClick={signedIn ? onTry : onSignIn} data-gee="tour-next">{signedIn ? "Open the practice form" : "Sign in to start"}</button>
            <button className="icon" onClick={() => { if (video.current) { video.current.currentTime = 0; play(); } }} aria-label="Watch again"><Glyph d="M4 5v5h5M4.6 10a8 8 0 1 1-.6 4" /></button>
          </>
        ) : (
          <>
            <div className="tour-dots" aria-hidden="true">{Array.from({ length: TOUR.stops }, (_, i) => <progress key={i} max={1} value={tourFill(t, i)} />)}</div>
            <button className="icon" onClick={() => setMuted((m) => !m)} aria-label={muted ? "Turn sound on" : "Turn sound off"}><Glyph d={muted ? "M4 9v6h4l5 4V5L8 9zM17 10l4 4M21 10l-4 4" : "M4 9v6h4l5 4V5L8 9zM17 9q2 3 0 6M20 7q3.5 5 0 10"} /></button>
            <button className="icon" onClick={() => (playing ? video.current?.pause() : play())} aria-label={playing ? "Pause" : "Play"} data-gee="tour-play"><Glyph d={playing ? "M9 6v12M15 6v12" : "M8 5l11 7-11 7z"} /></button>
          </>
        )}
        <button className="icon" onClick={onClose} aria-label="Close the video" data-gee="tour-close"><Glyph d="M6 6l12 12M18 6L6 18" /></button>
      </div>
    </aside>
  );
}

function Glyph({ d }: { d: string }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}
