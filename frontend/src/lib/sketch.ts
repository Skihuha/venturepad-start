// ── Sketch cards: hand-drawn shapes and the founder's tracker funnel ─────────
// Pure helpers for components/g/GSketchCard.tsx. Shapes wobble a little, the
// same way every time (seeded), so the card looks drawn by hand without a
// drawing library. funnelFrom() turns the founder's own tracker rows into the
// "Where do investors drop off?" numbers; with no rows there are no numbers.
// Tested in src/test/sketch.test.ts.

/** Seeded random numbers (mulberry32): the same seed draws the same wobble. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** A slightly wobbly line from (x1,y1) to (x2,y2), as an SVG path. */
export function roughLine(x1: number, y1: number, x2: number, y2: number, seed: number, wobble = 1.6): string {
  const rnd = seeded(seed);
  const j = () => (rnd() - 0.5) * 2 * wobble;
  const mx = (x1 + x2) / 2 + j(), my = (y1 + y2) / 2 + j();
  return `M${r1(x1 + j() / 2)},${r1(y1 + j() / 2)} Q${r1(mx)},${r1(my)} ${r1(x2 + j() / 2)},${r1(y2 + j() / 2)}`;
}

/** A wobbly rectangle: four rough sides, ends overshooting a little like a pen. */
export function roughRect(x: number, y: number, w: number, h: number, seed: number): string {
  return [
    roughLine(x - 1, y, x + w + 1, y, seed),
    roughLine(x + w, y - 1, x + w, y + h + 1, seed + 1),
    roughLine(x + w + 1, y + h, x - 1, y + h, seed + 2),
    roughLine(x, y + h + 1, x, y - 1, seed + 3),
  ].join(" ");
}

/** A wobbly closed shape through the given points (funnel bands). */
export function roughPoly(points: [number, number][], seed: number): string {
  return points.map((p, i) => {
    const q = points[(i + 1) % points.length];
    return roughLine(p[0], p[1], q[0], q[1], seed + i);
  }).join(" ");
}

/** A wobbly circle as a path (two arcs with a small gap, like a pen circle). */
export function roughCircle(cx: number, cy: number, r: number, seed: number): string {
  const rnd = seeded(seed);
  const rr = () => r + (rnd() - 0.5) * 2;
  return `M${r1(cx - rr())},${r1(cy)} A${r1(rr())},${r1(rr())} 0 1 1 ${r1(cx + rr())},${r1(cy + 1)} A${r1(rr())},${r1(rr())} 0 1 1 ${r1(cx - r + 1.5)},${r1(cy - 2)}`;
}

// ── SECTION: The founder's tracker as a funnel ──────────────────────────────
// Default tracker stages (lib/routes/crm.ts DEFAULT_STAGES). A founder's own
// custom stages count as "contacted": we know they moved past "lead", not more.
const MEETING_STAGES = new Set(["first-call", "due-diligence", "term-sheet", "closed"]);

export interface Funnel { listed: number; contacted: number; meetings: number; termSheets: number }

/** Pure: counts from tracker rows. null when the tracker is empty (draw no numbers). */
export function funnelFrom(rows: { stage_id: string | null }[]): Funnel | null {
  if (!rows.length) return null;
  let contacted = 0, meetings = 0, termSheets = 0;
  for (const r of rows) {
    const s = r.stage_id ?? "lead";
    if (s !== "lead") contacted++;
    if (MEETING_STAGES.has(s)) meetings++;
    if (s === "term-sheet" || s === "closed") termSheets++;
  }
  return { listed: rows.length, contacted, meetings, termSheets };
}

/** Pure: band widths for the funnel drawing (the top band is always full width). */
export function funnelWidths(f: Pick<Funnel, "listed" | "contacted" | "meetings"> | null, full: number, min: number): [number, number, number] {
  if (!f || f.listed === 0) return [full, full * 0.7, full * 0.45];
  const w = (n: number) => Math.max(min, Math.round((n / f.listed) * full));
  return [full, w(f.contacted), w(f.meetings)];
}
