// ── Programmes: hub and accelerator cohorts (client) ─────────────────────────
// Founders see "My programme" (/programme); the programme's team works in /portal;
// VenturePrep admins set cohorts up in Admin › Programmes. Everything goes through the
// `accelerator` Edge Function, which decides who may see and do what. This file holds the
// types, the calls, the invite link kept through sign-up, and small pure helpers (tested).
import { useQuery } from "@tanstack/react-query";
import { callFunction } from "@/lib/routes/shared";
import { useAuthStore } from "@/stores/auth-store";
import { csvCell } from "@/lib/data-plan";

export type CohortRole = "admin" | "mentor" | "founder";
export type Scope = "progress" | "tracker" | "numbers";
export type Point = "baseline" | "midpoint" | "final";
export interface MyCohort { id: string; hub: string; name: string; role: CohortRole; status: string; is_test: boolean; startup: string | null; startup_id: string | null; start_date: string; end_date: string; time_zone: string; require_two_step: boolean }
export interface CohortHead { id: string; hub: string; name: string; about: string | null; status: "draft" | "live" | "ended" | "archived"; day: number; days: number; today: string; start_date: string; end_date: string; time_zone: string; mygee_on: boolean; is_test: boolean; allowances: Record<string, number>; max_startups: number; require_two_step: boolean; access_until: string }
export interface Counts { listed: number; contacted: number; met: number; term_sheets: number; closed: number }
export interface Milestone { id: string; title: string; detail: string | null; kind: string; target: number; due_on: string; done_at: string | null; late: boolean; point: Point | null; checkpoint_id: string | null; opens_on: string | null }
export interface CohortSession { id: string; title: string; description: string | null; kind: string; at: string; minutes: number; link: string | null; recording: string | null; status: string; going: number; marked: number; present: number; my_reply: "going" | "not_going" | null; my_attendance: "present" | "late" | "absent" | null }
export interface Note { id: string; kind: "note" | "action" | "comment" | "message" | "help"; body: string; author: string; author_id: string; author_role: string | null; at: string; due_on: string | null; done_at: string | null; share_id: string | null }
export interface DeckPoint { id: string; n: number; at: string; score: number | null; missing: string[] }
export interface PitchPoint { id: string; key: Point; at: string; score: number | null; weak: string[] }
export interface CohortFounder {
  id: string; me: boolean; name: string; stage: string | null; sector: string | null; country: string | null; joined_at: string;
  sharing: Record<Scope, boolean>; tracker: { now: Counts; start: Counts } | null;
  progress: { decks: DeckPoint[]; pitches: PitchPoint[]; practices: number; readiness_now: number | null } | null;
}
export interface Numbers { currency: string; monthly_revenue: number; customers: number; jobs_full: number; jobs_part: number; raised_equity: number; raised_debt: number; raised_grant: number; created_at: string }
export interface SharedReport { id: string; kind: "deck" | "sim"; report_id: string; note: string | null; at: string; by: string; mine: boolean }
export interface Attention { startup_id: string; startup: string; rule: "help" | "baseline" | "late" | "quiet" | "stuck"; reason: string; since: string }
/** One startup's page: the founder's own ("home") and what the team sees ("startup") share a shape. */
export interface StartupView {
  id: string; name: string; own: boolean; can_coach: boolean; cohort: CohortHead; founders: CohortFounder[]; milestones: Milestone[]; notes: Note[]; reports: SharedReport[];
  numbers: Partial<Record<Point, Numbers>> | null; package: { used: Record<string, number>; allowances: Record<string, number>; ends_at: string } | null;
  attendance: { held: number; attended: number }; mentors: { id: string; name: string }[]; attention: Attention[];
  opened: { name: string; what: string; at: string }[] | null; staff?: { name: string; role: string }[]; sessions?: CohortSession[];
}
export interface StartupRow {
  id: string; name: string; founders: string[]; joined: number; invited: number; done: number; total: number; last_work: string | null; mentors: string[]; stage: string | null; sector: string | null; country: string | null;
  shares_progress: boolean; shares_tracker: boolean; shares_numbers: boolean; deck: { first: number | null; now: number | null; versions: number; trail: number[] } | null; pitch: Partial<Record<Point, number>> | null; tracker: Counts | null; missing: string[]; weak: string[];
}
export interface Overview {
  cohort: CohortHead; role: CohortRole; startups: StartupRow[]; attention: Attention[]; sessions: CohortSession[]; milestones: (Omit<Milestone, "late" | "done_at" | "checkpoint_id" | "opens_on"> & { done: number })[];
  teach: { slide: string; n: number }[]; teach_pitch: { subject: string; n: number }[];
  group: { startups: number; joined: number; invited_only: number; sharing_progress: number; sharing_tracker: number; milestones_done: number; milestones_total: number; deck_first: number | null; deck_now: number | null; deck_n: number; pitch_baseline: number | null; pitch_n: number; listed: number | null; contacted: number | null; met: number | null; tracker_n: number };
}
export interface Member { id: string; name: string | null; email: string; role: CohortRole; startup: string | null; startup_id: string | null; startups: string[]; joined_at: string }
export interface Invite { id: string; email: string; name: string | null; role: CohortRole; startup: string | null; sent_at: string | null; send_count: number; expires_at: string; expired: boolean; error: string | null }
export interface People { cohort: CohortHead; can_edit: boolean; members: Member[]; invites: Invite[] }
export interface ReportRow { id: string; name: string; shares: boolean; deck_start: number | null; deck_end: number | null; pitch_start: number | null; pitch_end: number | null; versions: number | null; milestones: number; contacted: number | null; met: number | null; term_sheets: number | null; numbers: Partial<Record<Point, Numbers>> | null }
export interface Report {
  cohort: CohortHead; total: number; sharing: number; startups: ReportRow[]; attendance: { sessions: number; marks: number; present: number }; milestones: { title: string; done: number }[]; checkpoints: Partial<Record<Point, string | null>>;
  group: { deck: { n: number; start?: number; end?: number }; pitch: { n: number; start?: number; end?: number }; jobs: { n: number; full_start?: number; full_end?: number; part_start?: number; part_end?: number }; raised: { currency: string; equity: number; debt: number; grant: number; n: number }[]; investors: { n: number; contacted?: number; met?: number; term_sheets?: number } };
}
export interface OpenedReport { id: string; kind: "deck" | "sim"; note: string | null; startup_id: string; report: { title: string; score: number | null; at: string; verdict: string | null; top_changes?: { slide?: number | null; change: string; why?: string }[]; missing?: string[]; slides?: { n: number; verdict: string | null; doing: string | null; question: string | null }[]; dimensions?: { label: string; score: number | null }[]; next?: string[] } | null }
export interface InvitePreview { state: "open" | "used" | "cancelled" | "over" | "expired"; hub: string; cohort: string; about: string | null; start_date: string; end_date: string; role: CohortRole; startup: string | null; email: string; name: string | null; allowances: Record<string, number>; expires_at: string }
export interface AdminCohort extends CohortHead { admins: number; mentors: number; founders: number; startups: number; sharing: number; active_7d: number; baseline_done: number; invites_open: number; invites_failed: number; staff_opens_7d: number; used: Record<string, number>; model_calls: number; model_cost: number | null; model_priced: number; contact_email: string | null; country: string | null }

export class CohortError extends Error { constructor(message: string, public status: number, public code?: string) { super(message); } }
export async function cohortCall<T = { ok: true }>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  try { return await callFunction<T>("accelerator", { ...body, action }, "We couldn't reach your programme. Check your connection and try again."); }
  catch (e) { const x = e as { detail?: string; status_code?: number; code?: string }; throw new CohortError(x.detail ?? "Something went wrong. Try again.", x.status_code ?? 500, x.code); }
}
export const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");

/** The cohorts this person is in. Asked once per sign-in: menus, Home and both programme pages read it. */
export function useMyCohorts() {
  const user = useAuthStore((s) => s.user);
  return useQuery({ queryKey: ["cohorts", user?.id], queryFn: () => cohortCall<{ cohorts: MyCohort[] }>("mine").then((r) => r.cohorts), enabled: !!user && user.role !== "admin", staleTime: 5 * 60_000 });
}
export const isStaff = (c: Pick<MyCohort, "role">) => c.role !== "founder";
/** The one a founder is working in now: running first, then about to start, then the last one that ended. */
export function currentCohort(list: MyCohort[] | undefined, staff = false): MyCohort | null {
  const rank = { live: 0, draft: 1, ended: 2 } as Record<string, number>;
  return [...(list ?? [])].filter((c) => isStaff(c) === staff && c.status !== "archived").sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || b.start_date.localeCompare(a.start_date))[0] ?? null;
}

// ── The invite link, kept through sign-up ────────────────────────────────────
// The token sits after the # in /join#<token>, so it never reaches a server log. Someone new
// signs up and confirms by email first, which can open in a new tab: it waits on this device.
const JOIN_KEY = "vp-join";
const WEEK = 7 * 86_400_000;
export const tokenIn = (hash: string): string | null => /^#?([0-9a-f]{64})$/i.exec(hash)?.[1]?.toLowerCase() ?? null;
export function rememberJoin(token: string) { try { localStorage.setItem(JOIN_KEY, JSON.stringify({ token, at: Date.now() })); } catch { /* storage blocked: the link still works again */ } }
function readJoin(): string | null {
  try { const v = JSON.parse(localStorage.getItem(JOIN_KEY) ?? "null") as { token?: string; at?: number } | null; return v?.token && v.at && Date.now() - v.at < WEEK && tokenIn(v.token) ? v.token : null; } catch { return null; }
}
export function forgetJoin() { try { localStorage.removeItem(JOIN_KEY); } catch { /* same */ } }
/** Where to go after signing in when an invite is waiting. It is dropped once it's answered (/join does that). */
export function joinPath(): string | null { const t = readJoin(); return t ? `/join#${t}` : null; }

// ── Words and dates (pure) ───────────────────────────────────────────────────
export const fmtDay = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: iso.length === 10 ? "UTC" : "Africa/Nairobi" });
export const fmtWhen = (iso: string, tz: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: tz });
export const zoneName = (tz: string) => `${tz.split("/").pop()!.replace(/_/g, " ")} time`;
/** ISO instant → "YYYY-MM-DDTHH:mm" in the programme's zone, for a datetime-local field. */
export function localInput(iso: string, tz: string): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
export const daysApart = (a: string, b: string) => Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86_400_000);
export function agoWords(iso: string | null, today: string): string {
  if (!iso) return "No work yet";
  const n = daysApart(iso, today);
  return n <= 0 ? "Today" : n === 1 ? "Yesterday" : `${n} days ago`;
}
/** Where a milestone is done; manual ones and the numbers form are done on the programme page. */
export function milestoneLink(m: Pick<Milestone, "kind" | "checkpoint_id">): string | null {
  if (m.kind === "dna") return "/agent0";
  if (m.kind === "deck") return "/deck/review";
  if (m.kind === "checkpoint") return m.checkpoint_id ? `/simulation?checkpoint=${m.checkpoint_id}` : null;
  if (m.kind.startsWith("tracker_")) return "/crm";
  return m.kind === "numbers" ? "/programme#numbers" : null;
}
export const POINT_NAME: Record<Point, string> = { baseline: "Start", midpoint: "Halfway", final: "End" };
export const ROLE_NAME: Record<CohortRole, string> = { admin: "Programme admin", mentor: "Mentor", founder: "Founder" };
export const SESSION_KIND: Record<string, string> = { workshop: "Workshop", office_hours: "Office hours", demo_day: "Demo day", review: "Review" };
/** What each switch shares, in words. The programme always sees the "always" line. */
export const SHARING: Record<Scope, { title: string; body: string }> = {
  progress: { title: "My deck and pitch progress", body: "Scores and dates of your deck reviews and programme pitches, slides that were missing, and your weak subjects. Never the deck itself or what you said." },
  tracker: { title: "My investor tracker, as counts", body: "How many investors you listed, contacted and met. Never their names, emails or your notes." },
  numbers: { title: "My business numbers", body: "The revenue, customers, jobs and money raised that you type in for the programme." },
};
export const ALWAYS_SEEN = "Your programme always sees your name, startup, sector, country, which milestones are done, the sessions you came to, and what you write to them.";

/** "email, startup, name" per line, pasted from a sheet (commas, semicolons or tabs), in any order around the email. */
export function parseInvites(text: string): { email: string; startup: string; name: string }[] {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const cells = l.split(/[\t,;]/).map((c) => c.trim().replace(/^"|"$/g, ""));
    const at = cells.findIndex((c) => c.includes("@"));
    if (at < 0) return { email: cells[0] ?? "", startup: cells[1] ?? "", name: cells[2] ?? "" };
    const rest = cells.filter((_, i) => i !== at);
    return { email: cells[at], startup: rest[0] ?? "", name: rest[1] ?? "" };
  }).filter((r) => !/^e-?mail$/i.test(r.email) && !/^(startup|name)$/i.test(r.email)).slice(0, 100);
}

export function reportCsv(r: Report): string {
  const head = ["Startup", "Shares progress", "Deck score at start", "Deck score at end", "Deck versions", "Pitch score at start", "Pitch score at end", "Milestones done", "Investors contacted", "Investors met", "Term sheets", "Currency", "Monthly revenue at start", "Monthly revenue at end", "Jobs at start", "Jobs at end", "Equity raised", "Debt raised", "Grants raised"];
  const rows = r.startups.map((s) => {
    const a = s.numbers?.baseline, b = s.numbers?.final;
    const jobs = (n?: Numbers) => (n ? n.jobs_full + n.jobs_part : null);
    return [s.name, s.shares ? "Yes" : "No", s.deck_start, s.deck_end, s.versions, s.pitch_start, s.pitch_end, s.milestones, s.contacted, s.met, s.term_sheets, (b ?? a)?.currency, a?.monthly_revenue, b?.monthly_revenue, jobs(a), jobs(b), b?.raised_equity, b?.raised_debt, b?.raised_grant];
  });
  return [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
}
