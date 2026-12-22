// ── Health rules (shared by the health function and its tests) ───────────────
export interface Snapshot {
  at: string;
  active_jobs: number;
  failed_jobs: Array<{ job: string; at?: string; message?: string }>;
  emails_sent_24h: number;
  emails_failed_24h: number;
  errors_24h: number;
  errors_by_feature: Array<{ feature: string; count: number; last?: string }>;
  ai_calls_24h: number;
}

/** infra_snapshot(): what the database reports about its own load. */
export interface Infra {
  db_bytes: number;
  storage_bytes: number | null;
  connections: number;
  max_connections: number;
  longest_query_s: number;
  queue_depth: number | null;
  background_calls: number | null;
  background_failed: number | null;
  ai_calls_24h: number;
  ai_failed_24h: number;
  ai_p95_ms: number | null;
}

/** What the current plan allows. Defaults are Supabase's free plan; set the *_LIMIT_MB secrets after an upgrade. */
export interface Limits { dbMb: number; storageMb: number }
export function limitsFromEnv(get: (k: string) => string | undefined): Limits {
  const n = (k: string, d: number) => { const v = Number(get(k)); return v > 0 ? v : d; };
  return { dbMb: n("DB_LIMIT_MB", 500), storageMb: n("STORAGE_LIMIT_MB", 1024) };
}

const MB = 1024 * 1024;
const WARN = 0.75;
const FAIL = 0.9;

/** Share of each limit in use, 0 to 1. The database turns read-only when its size limit is passed. */
export function capacityUse(i: Infra, l: Limits): Array<{ what: string; use: number; detail: string }> {
  const mb = (b: number) => `${Math.round(b / MB)} MB`;
  return [
    { what: "database size", use: i.db_bytes / (l.dbMb * MB), detail: `${mb(i.db_bytes)} of ${l.dbMb} MB` },
    { what: "file storage", use: (i.storage_bytes ?? 0) / (l.storageMb * MB), detail: `${mb(i.storage_bytes ?? 0)} of ${l.storageMb} MB` },
    { what: "database connections", use: i.connections / Math.max(1, i.max_connections), detail: `${i.connections} of ${i.max_connections}` },
  ];
}

/** capacity: nothing at 90% of its limit. background_calls: the queue moves, and under a quarter of calls fail. */
export function infraChecks(i: Infra | null, l: Limits): Record<string, boolean> {
  if (!i) return {}; // no reading (e.g. the function is newer than the database): say nothing rather than guess
  const calls = i.background_calls ?? 0;
  const failed = i.background_failed ?? 0;
  return {
    capacity: capacityUse(i, l).every((c) => c.use < FAIL),
    background_calls: (i.queue_depth ?? 0) < 500 && !(calls >= 20 && failed > calls * 0.25),
  };
}

/** Plain lines for the daily email, from 75% of a limit. */
export function infraWarnings(i: Infra | null, l: Limits): string[] {
  if (!i) return [];
  const out = capacityUse(i, l).filter((c) => c.use >= WARN).map((c) => `${c.what} is ${Math.round(c.use * 100)}% full (${c.detail})`);
  const calls = i.background_calls ?? 0;
  const failed = i.background_failed ?? 0;
  if (calls >= 20 && failed > calls * 0.1) out.push(`${failed} of the last ${calls} background calls failed`);
  if ((i.queue_depth ?? 0) >= 100) out.push(`${i.queue_depth} background calls are waiting`);
  if (i.longest_query_s >= 120) out.push(`a database query has been running for ${i.longest_query_s} seconds`);
  if (i.ai_calls_24h >= 20 && i.ai_failed_24h > i.ai_calls_24h * 0.1) out.push(`${i.ai_failed_24h} of ${i.ai_calls_24h} AI calls failed in 24 hours`);
  return out;
}

/** Pass/fail per area. Email fails when more than 3 sends, and over 20%, failed today. */
export function healthChecks(s: Snapshot | null, o: { aiLimit: number; aiKey: boolean }) {
  if (!s) return { database: false, scheduled_jobs: false, email: false, ai: false };
  const total = s.emails_sent_24h + s.emails_failed_24h;
  return {
    database: true,
    scheduled_jobs: s.failed_jobs.length === 0,
    email: !(s.emails_failed_24h > 3 && s.emails_failed_24h > total * 0.2),
    ai: o.aiKey && s.ai_calls_24h < o.aiLimit,
  };
}

/** Send the admin digest only when something actually went wrong. */
export function digestWorthSending(s: Snapshot, warnings: string[] = []): boolean {
  return warnings.length > 0 || s.failed_jobs.length > 0 || s.errors_24h > 0 || s.emails_failed_24h > 0;
}
