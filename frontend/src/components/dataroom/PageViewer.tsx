// ── Page-by-page reader for rendered documents (decks, PDFs) ─────────────────
// Page images come in signed batches of 12 and are fetched just ahead of the
// reader, so a 60-page deck never loads 60 images up front. The page most in
// view is the "active" one for reading-time analytics.
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, Mic } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { dataroom, RoomError, type PageImage, type PageTracker, type RoomFile } from "@/lib/dataroom";

const CHUNK = 12;

export function Watermark({ mark, dense = false }: { mark: string; dense?: boolean }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden select-none">
      <div className="absolute inset-[-50%] flex flex-wrap content-center gap-x-24 gap-y-20 rotate-[-30deg] opacity-[0.07]">
        {Array.from({ length: dense ? 40 : 12 }).map((_, i) => (
          <span key={i} className="text-sm font-semibold whitespace-nowrap">{mark}</span>
        ))}
      </div>
    </div>
  );
}

export function PageViewer({ who, file, tracker, jumpTo, lite, mark, onPageChange }: {
  who: { token: string; vt: string };
  file: RoomFile;
  tracker: PageTracker;
  /** Page to scroll to; `seq` changes on every jump so the same page can be jumped to twice. */
  jumpTo: { page: number; seq: number } | null;
  lite: boolean;
  mark: string;
  onPageChange?: (n: number) => void;
}) {
  const total = Math.max(1, file.page_count);
  const [pages, setPages] = useState<Record<number, PageImage>>({});
  const [active, setActive] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const chunks = useRef(new Map<number, { at: number; ttl: number; busy: boolean }>());
  const scroller = useRef<HTMLDivElement>(null);
  const ratios = useRef(new Map<number, number>());
  const played = useRef(new Set<number>());

  // New document or quality: start over.
  useEffect(() => {
    chunks.current.clear();
    setPages({});
    setError(null);
  }, [file.id, file.version, lite]);

  const ensure = useCallback(async (n: number, force = false) => {
    if (n < 1 || n > total) return;
    const c = Math.floor((n - 1) / CHUNK);
    const rec = chunks.current.get(c);
    if (rec && (rec.busy || (!force && Date.now() - rec.at < (rec.ttl - 60) * 1000))) return;
    chunks.current.set(c, { at: Date.now(), ttl: rec?.ttl ?? 600, busy: true });
    const from = c * CHUNK + 1;
    const to = Math.min(total, from + CHUNK - 1);
    try {
      const r = await dataroom.pages(who, file.id, from, to, lite ? "sm" : "lg");
      chunks.current.set(c, { at: Date.now(), ttl: r.expires_in || 600, busy: false });
      setPages((p) => { const next = { ...p }; for (const pg of r.pages) next[pg.n] = pg; return next; });
    } catch (e) {
      chunks.current.delete(c);
      setError(e instanceof RoomError ? e.message : "Couldn't load these pages.");
    }
  }, [who, file.id, total, lite]);

  // Which page is in view.
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    ratios.current.clear();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) ratios.current.set(Number((e.target as HTMLElement).dataset.n), e.intersectionRatio);
      let best = 0, bestN = 0;
      for (const [n, r] of ratios.current) if (r > best) { best = r; bestN = n; }
      if (bestN) setActive(bestN);
    }, { root, threshold: [0, 0.15, 0.3, 0.5, 0.7, 0.9, 1] });
    root.querySelectorAll("[data-n]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [file.id, total]);

  useEffect(() => {
    tracker.setActive(file.id, file.version, active);
    onPageChange?.(active);
    void ensure(active);
    void ensure(active + 6);
  }, [active, file.id, file.version, tracker, ensure, onPageChange]);

  useEffect(() => () => tracker.clearActive(), [tracker, file.id]);

  const go = useCallback((n: number, smooth = true) => {
    const el = scroller.current?.querySelector<HTMLElement>(`[data-n="${Math.min(total, Math.max(1, n))}"]`);
    el?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
  }, [total]);

  useEffect(() => {
    if (!jumpTo) return;
    void ensure(jumpTo.page);
    // Let the placeholder layout settle before scrolling.
    const t = window.setTimeout(() => go(jumpTo.page, false), 50);
    return () => window.clearTimeout(t);
  }, [jumpTo, go, ensure]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input,textarea,[contenteditable=true]")) return;
      if (["ArrowRight", "ArrowDown", "PageDown", "j"].includes(e.key)) { e.preventDefault(); go(active + 1); }
      if (["ArrowLeft", "ArrowUp", "PageUp", "k"].includes(e.key)) { e.preventDefault(); go(active - 1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, go]);

  return (
    <div className="relative h-full flex flex-col">
      <div ref={scroller} className="flex-1 min-h-0 overflow-y-auto px-2 sm:px-6 py-4 space-y-4" onContextMenu={(e) => e.preventDefault()}>
        {Array.from({ length: total }, (_, i) => i + 1).map((n) => {
          const pg = pages[n];
          return (
            <div key={n} data-n={n} className="relative mx-auto max-w-4xl rounded-lg bg-card shadow-sm border border-border/50 overflow-hidden">
              {pg?.url ? (
                <img
                  src={pg.url}
                  alt={`Page ${n}`}
                  loading="lazy"
                  draggable={false}
                  className="w-full h-auto select-none block"
                  onError={() => void ensure(n, true)}
                />
              ) : (
                <div className="aspect-[16/9] flex items-center justify-center text-muted-foreground/40">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
              )}
              <Watermark mark={mark} />
              <div className="absolute top-2 left-2 rounded bg-background/80 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">{n}</div>
              {pg?.voice && (
                <div className="border-t border-border/50 bg-muted/40 px-3 py-2 flex items-center gap-2">
                  <Mic className="h-3.5 w-3.5 text-primary shrink-0" />
                  <span className="text-xs text-muted-foreground shrink-0">Founder's note</span>
                  <audio
                    src={pg.voice.url}
                    controls
                    preload="none"
                    controlsList="nodownload"
                    className="h-8 flex-1 min-w-0"
                    onPlay={() => { if (!played.current.has(n)) { played.current.add(n); dataroom.event(who, "voice_play", file.id); } }}
                  />
                </div>
              )}
            </div>
          );
        })}
        {error && <p className="text-center text-sm text-destructive py-4">{error}</p>}
      </div>
      <div className="flex items-center justify-center gap-2 border-t border-border/50 bg-card/80 backdrop-blur py-1.5">
        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => go(active - 1)} disabled={active <= 1} aria-label="Previous page">
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <span className="text-xs tabular-nums text-muted-foreground min-w-[64px] text-center">{active} / {total}</span>
        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => go(active + 1)} disabled={active >= total} aria-label="Next page">
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
