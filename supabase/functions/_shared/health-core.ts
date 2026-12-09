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
export function digestWorthSending(s: Snapshot): boolean {
  return s.failed_jobs.length > 0 || s.errors_24h > 0 || s.emails_failed_24h > 0;
}
