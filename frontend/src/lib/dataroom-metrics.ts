// ── Engagement maths for the founder's analytics ─────────────────────────────
// Pure functions (no I/O) so they're easy to test and reason about.

export interface VisitRow { visit_id: string | null; event: string; created_at: string; duration_seconds: number | null;
  viewer_name: string | null; viewer_email: string | null; file_id?: string | null }
export interface PageViewRow { visit_id: string; file_id: string; version: number; page_no: number; ms: number; views: number }

export interface PageStat { page_no: number; ms: number; viewers: number; avgMs: number }

/** Per page: total time, how many visits reached it, average time among those who did. */
export function pageStats(rows: PageViewRow[], fileId: string, version: number, pageCount: number): PageStat[] {
  const out: PageStat[] = Array.from({ length: pageCount }, (_, i) => ({ page_no: i + 1, ms: 0, viewers: 0, avgMs: 0 }));
  const seen = new Map<number, Set<string>>();
  for (const r of rows) {
    if (r.file_id !== fileId || r.version !== version || r.page_no < 1 || r.page_no > pageCount) continue;
    const s = out[r.page_no - 1];
    s.ms += r.ms;
    if (!seen.has(r.page_no)) seen.set(r.page_no, new Set());
    seen.get(r.page_no)!.add(r.visit_id);
  }
  for (const s of out) {
    s.viewers = seen.get(s.page_no)?.size ?? 0;
    s.avgMs = s.viewers ? Math.round(s.ms / s.viewers) : 0;
  }
  return out;
}

/** Drop-off: share of visits that reached each page (page 1 = 100% of visits that opened the doc). */
export function funnel(stats: PageStat[]): number[] {
  const start = stats[0]?.viewers || Math.max(0, ...stats.map((s) => s.viewers));
  if (!start) return stats.map(() => 0);
  return stats.map((s) => Math.round((s.viewers / start) * 100));
}

/** The page where the biggest share of readers stopped. */
export function biggestDropoff(stats: PageStat[]): { page_no: number; lost: number } | null {
  const f = funnel(stats);
  let best: { page_no: number; lost: number } | null = null;
  for (let i = 1; i < f.length; i++) {
    const lost = f[i - 1] - f[i];
    if (lost > 0 && (!best || lost > best.lost)) best = { page_no: i, lost };
  }
  return best;
}

export interface HeatInput {
  visits: number;            // counted visits
  lastActivity: string | null;
  totalSeconds: number;
  pagesSeen: number;
  totalPages: number;
  downloads: number;
  questions: number;
  returnVisits: number;      // visits after the first
  teamLinks?: number;        // colleagues the investor shared it with ("share with my team")
  now?: number;
}
export interface Heat { score: number; label: "Hot" | "Warm" | "Cool" | "Cold" | "Not opened"; reasons: string[] }

/**
 * 0–100 heat score: recency (30) + depth of reading (25) + time (15) + coming back (15)
 * + intent signals: downloads and questions (15). Transparent on purpose: the founder
 * sees the reasons, not just a number.
 */
export function heatScore(h: HeatInput): Heat {
  if (!h.visits) return { score: 0, label: "Not opened", reasons: [] };
  const now = h.now ?? Date.now();
  const reasons: string[] = [];
  const hoursAgo = h.lastActivity ? (now - new Date(h.lastActivity).getTime()) / 3_600_000 : 1e9;
  const recency = hoursAgo <= 24 ? 30 : hoursAgo <= 72 ? 22 : hoursAgo <= 168 ? 12 : hoursAgo <= 720 ? 5 : 0;
  if (hoursAgo <= 24) reasons.push("Active in the last 24 hours");
  const coverage = h.totalPages ? Math.min(1, h.pagesSeen / h.totalPages) : 0;
  const depth = Math.round(coverage * 25);
  if (coverage >= 0.8) reasons.push(`Read ${Math.round(coverage * 100)}% of the pages`);
  const minutes = h.totalSeconds / 60;
  const time = minutes >= 15 ? 15 : minutes >= 5 ? 10 : minutes >= 2 ? 6 : minutes >= 0.5 ? 3 : 0;
  if (minutes >= 5) reasons.push(`${Math.round(minutes)} minutes spent`);
  const back = h.returnVisits >= 3 ? 15 : h.returnVisits === 2 ? 11 : h.returnVisits === 1 ? 7 : 0;
  if (h.returnVisits >= 1) reasons.push(`Came back ${h.returnVisits} time${h.returnVisits > 1 ? "s" : ""}`);
  const intent = Math.min(15, h.downloads * 6 + h.questions * 5 + (h.teamLinks ?? 0) * 8);
  if (h.downloads) reasons.push(`Downloaded ${h.downloads} file${h.downloads > 1 ? "s" : ""}`);
  if (h.questions) reasons.push(`Asked ${h.questions} question${h.questions > 1 ? "s" : ""}`);
  if (h.teamLinks) reasons.push(`Shared it with ${h.teamLinks} colleague${h.teamLinks > 1 ? "s" : ""}`);
  const score = Math.min(100, recency + depth + time + back + intent);
  const label = score >= 65 ? "Hot" : score >= 40 ? "Warm" : score >= 20 ? "Cool" : "Cold";
  return { score, label, reasons };
}

export function fmtDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

/** Same as pageStats, from rows already summed in the database (dataroom_page_stats). */
export function pageStatsFromAgg(rows: Array<{ file_id: string; version: number; page_no: number; ms: number; viewers: number }>,
  fileId: string, version: number, pageCount: number): PageStat[] {
  const out: PageStat[] = Array.from({ length: pageCount }, (_, i) => ({ page_no: i + 1, ms: 0, viewers: 0, avgMs: 0 }));
  for (const r of rows) {
    if (r.file_id !== fileId || r.version !== version || r.page_no < 1 || r.page_no > pageCount) continue;
    const s = out[r.page_no - 1];
    s.ms += Number(r.ms);
    s.viewers += r.viewers;
  }
  for (const s of out) s.avgMs = s.viewers ? Math.round(s.ms / s.viewers) : 0;
  return out;
}
