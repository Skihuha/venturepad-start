// ── Is this element on screen? (IntersectionObserver, no scroll listeners) ───
// Used to pause G's animations off screen and to change G's pose per landing
// section. `once` keeps the first "visible" (for entrances).
import { useEffect, useRef, useState } from "react";

export function useGVisibility<T extends Element>(opts: { threshold?: number; rootMargin?: string; once?: boolean } = {}) {
  const ref = useRef<T | null>(null);
  const [visible, setVisible] = useState(false);
  const { threshold = 0.25, rootMargin = "0px", once = false } = opts;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") { setVisible(true); return; }
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setVisible(true); if (once) io.disconnect(); }
      else if (!once) setVisible(false);
    }, { threshold, rootMargin });
    io.observe(el);
    return () => io.disconnect();
  }, [threshold, rootMargin, once]);
  return { ref, visible };
}
