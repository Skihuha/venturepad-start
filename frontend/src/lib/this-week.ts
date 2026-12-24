// ── "This week" page + WhatsApp channel helpers ──────────────────────────────
import { supabase } from "@/lib/supabase";
import { functionRegionHeaders } from "@/lib/backend-config";
import { callHref } from "@/lib/opportunity-link";
import { nairobiDayOf } from "@/lib/tz";

export const WHATSAPP_CHANNEL = "https://whatsapp.com/channel/0029VbCpU1o7tkj090SXzX40";

export interface WeekOpp {
  id: string; title: string; organization: string | null; type: string | null; amount_display: string | null; countries: string[] | null;
  deadline: string | null; is_rolling: boolean | null; application_url: string | null; source_url: string | null;
}
export interface WeekEvent {
  id: string; title: string; starts_at: string | null; event_date: string | null; venue: string | null; location: string | null;
  is_virtual: boolean | null; price_display: string | null; link: string | null; organizer: string | null;
}

/** Open funding calls (closing soonest first) and events in the next 14 days. Public: no sign-in. */
export async function loadThisWeek(): Promise<{ opps: WeekOpp[]; events: WeekEvent[] }> {
  const today = new Date().toISOString().slice(0, 10);
  const in14 = new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10);
  const [o, e] = await Promise.all([
    supabase.from("opportunities").select("id, title, organization, type, amount_display, countries, deadline, is_rolling, application_url, source_url")
      .eq("status", "open").order("deadline", { ascending: true, nullsFirst: false }).limit(200),
    supabase.from("networking_events").select("id, title, starts_at, event_date, venue, location, is_virtual, price_display, link, organizer")
      .eq("is_active", true).limit(200),
  ]);
  const opps = ((o.data ?? []) as WeekOpp[]).filter((x) => (x.deadline ? x.deadline >= today : x.is_rolling))
    // Only the funder's own page goes further; the list we found it on doesn't.
    .map((x) => ({ ...x, application_url: callHref(x), source_url: null }));
  const events = ((e.data ?? []) as WeekEvent[]).filter((x) => { const d = eventDay(x); return !!d && d >= today && d <= in14; })
    .sort((a, b) => eventDay(a)!.localeCompare(eventDay(b)!));
  return { opps, events };
}

/** Nairobi calendar day of an event (UTC+3). */
export const eventDay = (e: Pick<WeekEvent, "starts_at" | "event_date">) =>
  e.starts_at ? nairobiDayOf(e.starts_at) : e.event_date;

export const fmtDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
export const daysLeft = (d: string, now = Date.now()) =>
  Math.max(0, Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${new Date(now).toISOString().slice(0, 10)}T12:00:00Z`)) / 86400_000));

/** The channel link "/?wa=<code>": count the click (fire and forget). */
export function countWaClick(code: string) {
  if (!/^[0-9a-f]{8}$/.test(code)) return;
  try { if (sessionStorage.getItem(`wa_${code}`)) return; sessionStorage.setItem(`wa_${code}`, "1"); } catch { /* private mode */ }
  // The query only runs once awaited / then-ed.
  supabase.rpc("wa_click" as never, { _code: code } as never).then(() => undefined, () => undefined);
}

// ── Admin ─────────────────────────────────────────────────────────────────
export interface WaPost {
  id: string; slot: string; kind: "weekly" | "single"; items: { kind: string; id: string; title: string }[]; body: string;
  status: "draft" | "sent" | "posted_manually" | "skipped" | "failed"; route: string | null; sent_at: string | null; error: string | null;
  clicks: number; created_at: string;
}
export interface WaState {
  settings: { autosend: boolean; paused: boolean; channel_url: string } | null; gateway_ready: boolean; today: string; today_slot: string | null; posts: WaPost[];
}

export async function waAdmin<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("whatsapp-digest", { headers: functionRegionHeaders(), body });
  if (error) {
    let msg = "Couldn't reach the WhatsApp service.";
    try { const j = await (error as { context?: Response }).context?.clone().json(); if (j?.error) msg = j.error; } catch { /* keep default */ }
    throw new Error(msg);
  }
  return data as T;
}
