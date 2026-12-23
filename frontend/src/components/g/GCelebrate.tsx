// ── GCelebrate: a short burst of confetti for a real achievement ─────────────
// Only for things that really happened (sign-up, a finished Founder DNA, a first
// deck review, a strong Pitch Simulator score, saying hello on /welcome). Plays
// once per `id` on this device, then never again. CSS only, about 1.8 seconds,
// decorative (the page's own text says what happened). Nothing for reduced motion.
// Put it inside a `relative` box: the confetti bursts from that box's top centre.
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import "@/styles/g.css";

const SEEN = "vp-celebrated:";
// Brand green, MyGee's coat and patches, navy and a soft sky blue.
const COLOURS = ["hsl(var(--accent))", "#f0cd8c", "#af5f27", "#97491c", "#0F1419", "#7cb4e0", "#e4a674"];

function seen(id: string) { try { return localStorage.getItem(SEEN + id) === "1"; } catch { return false; } }
function markSeen(id: string) { try { localStorage.setItem(SEEN + id, "1"); } catch { /* storage blocked */ } }

export function GCelebrate({ id, delayMs = 0, pieces = 34, className }: {
  /** One id per achievement, e.g. "dna:<report id>". Plays once per device. */
  id: string;
  delayMs?: number;
  pieces?: number;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const [play] = useState(() => !seen(id));
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!play) return;
    markSeen(id);
    const t = window.setTimeout(() => setDone(true), delayMs + 2200);
    return () => window.clearTimeout(t);
  }, [play, id, delayMs]);

  // Fixed per mount, so a re-render doesn't reshuffle the pieces mid-flight.
  const bits = useMemo(() => Array.from({ length: pieces }, (_, i) => {
    const a = (Math.PI * 2 * i) / pieces + (Math.random() - 0.5) * 0.5;
    const d = 70 + Math.random() * 110;
    return {
      dx: Math.cos(a) * d, dy: Math.sin(a) * d * 0.8 - 60, fall: 120 + Math.random() * 120,
      r: Math.round(Math.random() * 720 - 360), c: COLOURS[i % COLOURS.length],
      w: 5 + Math.round(Math.random() * 5), h: 7 + Math.round(Math.random() * 7), delay: Math.round(Math.random() * 120),
    };
  }), [pieces]);

  if (!play || done || reduced) return null;
  return (
    <span aria-hidden className={`g-confetti ${className ?? ""}`} data-testid="g-celebrate">
      {bits.map((b, i) => (
        <i key={i} style={{
          "--dx": `${b.dx}px`, "--dy": `${b.dy}px`, "--fall": `${b.fall}px`, "--r": `${b.r}deg`,
          background: b.c, width: b.w, height: b.h, animationDelay: `${delayMs + b.delay}ms`,
        } as CSSProperties} />
      ))}
    </span>
  );
}
