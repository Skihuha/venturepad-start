// ── WhatsApp channel teasers: what to post and how it reads ─────────────────
// Pure functions (tested in wa-digest_test.ts). The text is built only from fields we
// already store and verified (no AI wording), so a post can never state an amount or
// date that isn't in our data.
//   Monday    "weekly": 1 funding call + 1 event (or 2 funding calls), and counts
//   Wed / Fri "single": one item (Wed funding first, Fri event first)
// Every post ends with a link to the public "This week" page.

export interface Opp {
  id: string; title: string; organization: string | null; type: string | null; amount_display: string | null;
  countries: string[] | null; deadline: string | null; is_rolling: boolean | null; application_url: string | null;
  last_link_status: number | null; created_at: string;
}
export interface Ev {
  id: string; title: string; starts_at: string | null; event_date: string | null; venue: string | null; location: string | null;
  is_virtual: boolean | null; country: string | null; price_display: string | null; link: string | null; organizer: string | null;
}
export type SlotKind = "weekly" | "single";
export interface Pick { opps: Opp[]; events: Ev[] }

const DAY = 86400_000;
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** Nairobi's calendar day for a moment (UTC+3, no DST). */
export const nairobiDay = (now = new Date()) => isoDay(new Date(now.getTime() + 3 * 3600_000));

/** Slot for a Nairobi day: Monday weekly, Wednesday/Friday single, others none. */
export function slotFor(day: string): { slot: string; kind: SlotKind; prefer: "opp" | "event" } | null {
  const dow = new Date(`${day}T12:00:00Z`).getUTCDay();
  if (dow === 1) return { slot: `${day}-mon`, kind: "weekly", prefer: "opp" };
  if (dow === 3) return { slot: `${day}-wed`, kind: "single", prefer: "opp" };
  if (dow === 5) return { slot: `${day}-fri`, kind: "single", prefer: "event" };
  return null;
}

const KE_FIRST = (cs: string[] | null) => !cs?.length ? 1 : cs.includes("KE") ? 3 : cs.some((c) => /AFRICA|EAST/i.test(c)) ? 2 : 0;
const linkOk = (s: number | null) => s == null || s < 400 || [401, 403, 405, 429, 503].includes(s);

/** Funding calls fit to post: open link, at least `minDays` to the deadline (or rolling), not posted before. */
export function eligibleOpps(opps: Opp[], today: string, posted: Set<string>, minDays = 5): Opp[] {
  return opps.filter((o) => !posted.has(o.id) && !!o.application_url && linkOk(o.last_link_status)
    && (o.deadline ? daysBetween(today, o.deadline) >= minDays : !!o.is_rolling));
}

/** Best first: Kenya/Africa, a real deadline 1–6 weeks out (more urgent than rolling calls), an amount, newest. */
export function rankOpps(opps: Opp[], today: string): Opp[] {
  const score = (o: Opp) => {
    const d = o.deadline ? daysBetween(today, o.deadline) : 60;
    return KE_FIRST(o.countries) * 10 + (o.amount_display ? 6 : 0) + (!o.deadline ? 0 : d <= 42 ? 12 : d <= 90 ? 7 : 3)
      + Math.max(0, 5 - daysBetween(o.created_at.slice(0, 10), today) / 7);
  };
  return [...opps].sort((a, b) => score(b) - score(a));
}

export const eventDay = (e: Ev) => (e.starts_at ? nairobiDay(new Date(e.starts_at)) : e.event_date);

/** Events 2–21 days away, with a link, not posted before; soonest first, Kenya first. */
export function eligibleEvents(evs: Ev[], today: string, posted: Set<string>): Ev[] {
  return evs.filter((e) => {
    const d = eventDay(e);
    if (!d || !e.link || posted.has(e.id)) return false;
    const n = daysBetween(today, d);
    return n >= 2 && n <= 21;
  }).sort((a, b) => Number(b.country === "KE" || !!b.is_virtual) - Number(a.country === "KE" || !!a.is_virtual) || eventDay(a)!.localeCompare(eventDay(b)!));
}

export function pick(kind: SlotKind, prefer: "opp" | "event", opps: Opp[], evs: Ev[]): Pick {
  if (kind === "weekly") {
    if (opps.length && evs.length) return { opps: [opps[0]], events: [evs[0]] };
    return { opps: opps.slice(0, 2), events: opps.length ? [] : evs.slice(0, 2) };
  }
  if (prefer === "event" && evs.length) return { opps: [], events: [evs[0]] };
  if (opps.length) return { opps: [opps[0]], events: [] };
  return { opps: [], events: evs.slice(0, 1) };
}

// ── Text ───────────────────────────────────────────────────────────────────
const clean = (s: string | null | undefined, max = 90) => {
  const t = String(s ?? "").replace(/[*_~`]/g, "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:(–-]+$/, "")}…`;
};
export const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const TYPE_ICON: Record<string, string> = { grant: "💰", competition: "🏆", accelerator: "🚀", investor_call: "🤝", loan: "🏦" };

export function oppLines(o: Opp): string[] {
  const head = `${TYPE_ICON[o.type ?? ""] ?? "💰"} *${clean(o.title)}*`;
  const by = o.organization && !o.title.toLowerCase().includes(o.organization.toLowerCase()) ? ` by ${clean(o.organization, 50)}` : "";
  const lines = [head + by];
  if (o.amount_display && /\d/.test(o.amount_display)) {   // no number = not an amount ("Pitch to investors")
    const a = clean(o.amount_display, 70);
    // Only "Up to" a bare amount ("€100,000"); free text ("Pre-seed investment…") is shown as written.
    lines.push(/^(?:[$€£]|USD|KES|EUR|GBP|ZAR|NGN)?\s?\d[\d,.]*\s?(?:k|m|million|bn)?$/i.test(a) ? `💵 Up to ${a}` : `💵 ${a}`);
  }
  lines.push(o.deadline ? `⏳ Closes ${fmtDay(o.deadline)}` : "⏳ Open until filled");
  return lines;
}

export function eventLines(e: Ev): string[] {
  const d = eventDay(e)!;
  const where = e.is_virtual ? "Online" : clean(e.venue || e.location || (e.country === "KE" ? "Nairobi" : ""), 50);
  const lines = [`📅 *${clean(e.title)}*`, `${fmtDay(d)}${where ? ` · ${where}` : ""}${e.price_display ? ` · ${clean(e.price_display, 25)}` : ""}`];
  return lines;
}

export function postText(p: Pick, link: string, more: { opps: number; events: number }, kind: SlotKind): string {
  const L: string[] = [kind === "weekly" ? "🗓️ *This week for African founders*" : "⚡ *Don't miss this*", ""];
  for (const o of p.opps) L.push(...oppLines(o), "");
  for (const e of p.events) L.push(...eventLines(e), "");
  const bits = [more.opps > 0 ? `${more.opps} more open funding call${more.opps === 1 ? "" : "s"}` : "", more.events > 0 ? `${more.events} more event${more.events === 1 ? "" : "s"} in the next 2 weeks` : ""].filter(Boolean);
  L.push(`👉 ${bits.length ? `See ${bits.join(" and ")}` : "Details and how to apply"}:`, link, "", "_VenturePrep: get investor-ready — deck reviews, pitch practice and investor matching._");
  return L.join("\n");
}

/** Public link that counts the click and opens the "This week" page (the host only serves "/"). */
export const weekLink = (site: string, postId: string) => `${site.replace(/\/+$/, "")}/?wa=${postId.slice(0, 8)}`;
