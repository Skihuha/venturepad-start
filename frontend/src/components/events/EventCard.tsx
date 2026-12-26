// ── One event, on the signed-in Events page and the public one ───────────────
import { useState, type ReactNode } from "react";
import { Briefcase, Calendar, CalendarPlus, ChevronRight, Code2, Lightbulb, MapPin, Rocket, Ticket, Users, Wifi } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { safeUrl } from "@/lib/safe-url";
import { nairobiDay } from "@/lib/tz";
import { cn } from "@/lib/utils";

export interface EventRow {
  id: string; title: string; date_time: string; location: string; link: string;
  description: string | null; full_description?: string | null; tips: string | null; key_investors: string | null;
  speakers?: Array<string | { name: string; title?: string }> | null; category: string; audience?: string | null;
  event_date: string | null; event_end_date: string | null; starts_at?: string | null; ends_at?: string | null;
  venue: string | null; is_virtual: boolean; organizer: string | null; price_display: string | null;
  image_url?: string | null; attendee_count?: number | null; source_platform: string | null; country?: string | null;
}

const SOURCE: Record<string, string> = { luma: "Luma", eventbrite: "Eventbrite", meetup: "Meetup", gdg: "GDG Nairobi" };
const CATEGORY_STYLE: Record<string, string> = {
  pitch: "bg-rose-500/10 text-rose-600 border-rose-500/20",
  "demo-day": "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
  hackathon: "bg-violet-500/10 text-violet-600 border-violet-500/20",
  mixer: "bg-sky-500/10 text-sky-600 border-sky-500/20",
  conference: "bg-amber-500/10 text-amber-600 border-amber-500/20",
  summit: "bg-amber-500/10 text-amber-600 border-amber-500/20",
  expo: "bg-teal-500/10 text-teal-600 border-teal-500/20",
  "trade-fair": "bg-teal-500/10 text-teal-600 border-teal-500/20",
  forum: "bg-indigo-500/10 text-indigo-600 border-indigo-500/20",
};

/** A calendar day, `n` days later. */
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

function daysAway(date: string | null): string | null {
  if (!date) return null;
  const n = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${nairobiDay()}T00:00:00Z`)) / 86_400_000);
  return n <= 0 ? "Today" : n === 1 ? "Tomorrow" : n < 7 ? `In ${n} days` : null;
}

/** Google Calendar link from the real start time (or the day, when only the day is known). */
function calendarLink(ev: EventRow): string {
  const fmt = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  let dates = "";
  if (ev.starts_at) {
    const end = ev.ends_at ?? new Date(Date.parse(ev.starts_at) + 2 * 3600_000).toISOString();
    dates = `${fmt(ev.starts_at)}/${fmt(end)}`;
  } else if (ev.event_date) {
    const last = addDays(ev.event_end_date ?? ev.event_date, 1);
    dates = `${ev.event_date.replace(/-/g, "")}/${last.replace(/-/g, "")}`;
  }
  const details = [ev.description, ev.tips && `Tip: ${ev.tips}`, ev.link].filter(Boolean).join("\n\n");
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(ev.title)}${dates ? `&dates=${dates}` : ""}&details=${encodeURIComponent(details)}&location=${encodeURIComponent(ev.is_virtual ? "Online" : ev.location)}`;
}

function people(ev: EventRow): string | null {
  const names = (ev.speakers ?? []).map((s) => (typeof s === "string" ? s : s.title ? `${s.name} (${s.title})` : s.name)).filter(Boolean);
  return names.length ? names.join(", ") : ev.key_investors;
}

/** `action` sits beside "Add to calendar" (the public page's Save button). */
export function EventCard({ ev, action, level: H = "h3" }: { ev: EventRow; action?: ReactNode; level?: "h2" | "h3" }) {
  const [open, setOpen] = useState(false);
  const soon = daysAway(ev.event_date);
  const who = people(ev);
  const more = ev.full_description && ev.full_description.length > (ev.description?.length ?? 0) + 40;
  return (
    <Card className="overflow-hidden flex flex-col border border-border/80 hover:border-primary/40 transition-colors">
      {ev.image_url && (
        <div className="aspect-[2/1] bg-muted overflow-hidden">
          <img src={ev.image_url} alt="" loading="lazy" className="h-full w-full object-cover" onError={(e) => { (e.currentTarget.parentElement as HTMLElement).style.display = "none"; }} />
        </div>
      )}
      <div className="p-5 flex flex-col gap-3 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="outline" className={cn("text-xs font-semibold capitalize ", CATEGORY_STYLE[ev.category])}>{ev.category.replace("-", " ")}</Badge>
          {(ev.audience === "founders" || ev.audience === "both") && <Badge variant="secondary" className="text-xs gap-1"><Rocket className="h-3 w-3" /> Founders</Badge>}
          {(ev.audience === "developers" || ev.audience === "both") && <Badge variant="secondary" className="text-xs gap-1"><Code2 className="h-3 w-3" /> Developers</Badge>}
          {ev.audience === "business" && <Badge variant="secondary" className="text-xs gap-1"><Briefcase className="h-3 w-3" /> Business</Badge>}
          {soon && <Badge className="text-xs">{soon}</Badge>}
        </div>

        <div>
          <H className="font-semibold text-base leading-snug">{ev.title}</H>
          <div className="mt-2 space-y-1 text-xs text-muted-foreground">
            <p className="flex items-center gap-1.5 font-medium text-foreground"><Calendar className="h-3.5 w-3.5 text-primary shrink-0" /> {ev.date_time}</p>
            <p className="flex items-center gap-1.5">{ev.is_virtual ? <Wifi className="h-3.5 w-3.5 shrink-0" /> : <MapPin className="h-3.5 w-3.5 shrink-0" />} {ev.is_virtual ? "Online" : ev.location}</p>
            {ev.organizer && <p className="flex items-center gap-1.5"><Users className="h-3.5 w-3.5 shrink-0" /> Hosted by {ev.organizer}</p>}
            {(ev.price_display || ev.attendee_count) && (
              <p className="flex items-center gap-1.5"><Ticket className="h-3.5 w-3.5 shrink-0" />
                {[ev.price_display, ev.attendee_count ? `${ev.attendee_count} going` : null].filter(Boolean).join(" · ")}
              </p>
            )}
          </div>
        </div>

        {ev.description && <p className="text-sm text-muted-foreground leading-relaxed">{ev.description}</p>}
        {open && more && <p className="text-xs text-muted-foreground leading-relaxed whitespace-pre-line border-l-2 border-border pl-3">{ev.full_description}</p>}
        {more && <button onClick={() => setOpen((o) => !o)} className="text-xs text-primary self-start hover:underline">{open ? "Less" : "Full details"}</button>}

        {who && (
          <p className="text-xs"><span className="font-semibold">Speakers & names mentioned: </span><span className="text-muted-foreground">{who}</span></p>
        )}
        {ev.tips && (
          <p className="text-xs rounded-md bg-primary/5 border border-primary/10 p-2.5 flex gap-1.5">
            <Lightbulb className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" /> <span>{ev.tips}</span>
          </p>
        )}

        <div className="mt-auto pt-3 border-t border-border/60 flex items-center gap-2">
          <Button variant="outline" size="sm" className="h-10 sm:h-8 text-xs gap-1" asChild>
            <a href={calendarLink(ev)} target="_blank" rel="noreferrer"><CalendarPlus className="h-3.5 w-3.5" /> Add to calendar</a>
          </Button>
          {action}
          <Button size="sm" className="h-10 sm:h-8 text-xs gap-1 ml-auto" asChild>
            <a href={safeUrl(ev.link)} target="_blank" rel="noreferrer">{ev.source_platform === "sme" ? "Event website" : `Register${ev.source_platform && SOURCE[ev.source_platform] ? ` on ${SOURCE[ev.source_platform]}` : ""}`} <ChevronRight className="h-3.5 w-3.5" /></a>
          </Button>
        </div>
      </div>
    </Card>
  );
}
