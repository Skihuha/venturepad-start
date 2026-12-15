// ── Share a Deck Doctor or Simulator report with an advisor ──────────────────
// Server rules in supabase/migrations/20261230092000_report_shares.sql: only the
// founder's own finished reports, only advisors they have worked with, one comment
// from the advisor, in-app notices both ways.
import { supabase } from "@/lib/supabase";

export type ShareKind = "deck" | "sim";
export interface MyAdvisor { advisor_id: string; full_name: string }
export interface ReportShare {
  id: string; advisor_id: string; kind: ShareKind; report_id: string; note: string | null;
  comment: string | null; commented_at: string | null; created_at: string; revoked_at: string | null;
}
export interface SharedWithMe {
  id: string; founder_name: string; startup: string | null; kind: ShareKind; title: string | null; note: string | null;
  comment: string | null; commented_at: string | null; created_at: string; score: number | null;
  report: Record<string, unknown> | null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (fn: string, args?: Record<string, unknown>) => (supabase.rpc as any)(fn, args);

function fail(error: { message?: string } | null): never {
  const m = String(error?.message ?? "");
  throw new Error(
    /worked with/.test(m) ? "You can share with advisors you have worked with."
      : /not found/.test(m) ? "We couldn't find that report."
      : /too many/.test(m) ? "You've shared a lot today. Try again tomorrow."
      : /write a comment/.test(m) ? "Write a comment first."
      : "Couldn't do that just now. Try again.",
  );
}

export async function myAdvisors(): Promise<MyAdvisor[]> {
  const { data, error } = await rpc("my_advisors");
  if (error) fail(error);
  return (data ?? []) as MyAdvisor[];
}

export async function sharesFor(kind: ShareKind, reportId: string): Promise<ReportShare[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.from("report_shares" as any) as any)
    .select("id, advisor_id, kind, report_id, note, comment, commented_at, created_at, revoked_at")
    .eq("kind", kind).eq("report_id", reportId).is("revoked_at", null).order("created_at", { ascending: false });
  if (error) return [];
  return (data ?? []) as ReportShare[];
}

export async function shareReport(advisorId: string, kind: ShareKind, reportId: string, note: string): Promise<string> {
  const { data, error } = await rpc("share_report_with_advisor", { _advisor: advisorId, _kind: kind, _report: reportId, _note: note.trim() || null });
  if (error) fail(error);
  return data as string;
}

export async function revokeShare(id: string): Promise<void> {
  const { error } = await rpc("revoke_report_share", { _share: id });
  if (error) fail(error);
}

export async function sharedWithMe(): Promise<SharedWithMe[]> {
  const { data, error } = await rpc("advisor_shared_reports");
  if (error) fail(error);
  return (data ?? []) as SharedWithMe[];
}

export async function commentOnShare(id: string, comment: string): Promise<void> {
  const { error } = await rpc("comment_on_shared_report", { _share: id, _comment: comment });
  if (error) fail(error);
}

/** The few lines an advisor needs first, from a stored report (deck result or sim debrief). */
export function reportSummary(kind: ShareKind, report: Record<string, unknown> | null): { headline: string | null; points: string[] } {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = (report ?? {}) as Record<string, any>;
  const str = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim() : null);
  if (kind === "deck") {
    const deck = r.deck ?? {};
    const changes = (Array.isArray(deck.top_changes) ? deck.top_changes : []).map((t: { change?: unknown }) => str(t?.change)).filter(Boolean) as string[];
    return { headline: str(deck.verdict), points: changes.slice(0, 5) };
  }
  const memo = r.ic_memo ?? {};
  const concerns = (Array.isArray(memo.concerns) ? memo.concerns : []).map(str).filter(Boolean) as string[];
  const prep = (Array.isArray(r.next_meeting_prep) ? r.next_meeting_prep : []).map(str).filter(Boolean) as string[];
  return { headline: str(r.headline) ?? str(memo.summary), points: [...concerns, ...prep].slice(0, 5) };
}
