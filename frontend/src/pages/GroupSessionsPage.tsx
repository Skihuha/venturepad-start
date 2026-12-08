// ── Events: upcoming founder, developer and business events ──────────────────
// One list, refreshed every morning by the events-feed job (Luma, Eventbrite, Meetup,
// GDG Nairobi, and SME Support Centre's African trade events). Past events never
// show: the query only returns today onwards.
import { useMemo, useState, type ReactNode } from "react";
import {
  Briefcase, Calendar, CalendarPlus, ChevronRight, Code2, Globe2, Lightbulb, MapPin, Rocket, Search, Ticket, Users, Wifi,
} from "@/components/icons";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/lib/utils";

interface EventRow {
  id: string; title: string; date_time: string; location: string; link: string;
  description: string | null; full_description?: string | null; tips: string | null; key_investors: string | null;
  speakers?: Array<string | { name: string; title?: string }> | null; category: string; audience?: string | null;
  event_date: string | null; event_end_date: string | null; starts_at?: string | null; ends_at?: string | null;
  venue: string | null; is_virtual: boolean; organizer: string | null; price_display: string | null;
  image_url?: string | null; attendee_count?: number | null; source_platform: string | null; country?: string | null;
}

type Who = "all" | "founders" | "developers" | "business";
type Where = "all" | "nairobi" | "africa";
type When = "all" | "week" | "month";

const SOURCE: Record<string, string> = { luma: "Luma", eventbrite: "Eventbrite", meetup: "Meetup", gdg: "GDG Nairobi" };
/** In Nairobi (or online), as opposed to elsewhere in Africa. */
const isLocal = (ev: EventRow) => ev.is_virtual || /nairobi/i.test(`${ev.location} ${ev.venue ?? ""}`) || (ev.source_platform !== "sme" && !ev.country);
const CATEGORY_STYLE: Record<string, string> = {
  pitch: "bg-rose-500/10 text-rose-600 border-rose-500/20",
  "demo-day": "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
  hackathon: "bg-violet-500/10 text-violet-600 border-violet-500/20",
  mixer: "bg-sky-500/10 text-sky-600 border-sky-500/20",
  conference: "bg-amber-500/10 text-amber-700 border-amber-500/20",
  summit: "bg-amber-500/10 text-amber-700 border-amber-500/20",
  expo: "bg-teal-500/10 text-teal-700 border-teal-500/20",
  "trade-fair": "bg-teal-500/10 text-teal-700 border-teal-500/20",
  forum: "bg-indigo-500/10 text-indigo-600 border-indigo-500/20",
};

const todayNairobi = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const monthLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

function daysAway(date: string | null): string | null {
  if (!date) return null;
  const n = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${todayNairobi()}T00:00:00Z`)) / 86_400_000);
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

function EventCard({ ev }: { ev: EventRow }) {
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
          <Badge variant="outline" className={cn("text-[10px] font-bold uppercase tracking-wider", CATEGORY_STYLE[ev.category])}>{ev.category.replace("-", " ")}</Badge>
          {(ev.audience === "founders" || ev.audience === "both") && <Badge variant="secondary" className="text-[10px] gap-1"><Rocket className="h-3 w-3" /> Founders</Badge>}
          {(ev.audience === "developers" || ev.audience === "both") && <Badge variant="secondary" className="text-[10px] gap-1"><Code2 className="h-3 w-3" /> Developers</Badge>}
          {ev.audience === "business" && <Badge variant="secondary" className="text-[10px] gap-1"><Briefcase className="h-3 w-3" /> Business</Badge>}
          {soon && <Badge className="text-[10px]">{soon}</Badge>}
        </div>

        <div>
          <h3 className="font-bold text-base leading-snug">{ev.title}</h3>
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
        {ev.source_platform === "sme" && (
          <p className="text-[11px] text-muted-foreground">Listed by <a href="https://sme-supportcentre.com/trade-events/" target="_blank" rel="noreferrer" className="underline">SME Support Centre</a></p>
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
          <Button size="sm" className="h-10 sm:h-8 text-xs gap-1 ml-auto" asChild>
            <a href={ev.link} target="_blank" rel="noreferrer">{ev.source_platform === "sme" ? "Event website" : `Register${ev.source_platform && SOURCE[ev.source_platform] ? ` on ${SOURCE[ev.source_platform]}` : ""}`} <ChevronRight className="h-3.5 w-3.5" /></a>
          </Button>
        </div>
      </div>
    </Card>
  );
}

export default function GroupSessionsPage() {
  const [who, setWho] = useState<Who>("all");
  const [when, setWhen] = useState<When>("all");
  const [where, setWhere] = useState<Where>("all");
  const [search, setSearch] = useState("");

  const { data: events = [], isLoading, isError } = useQuery({
    queryKey: ["networkingEvents"],
    queryFn: () => apiClient.get<EventRow[]>("/networking-events"),
    staleTime: 5 * 60_000,
  });

  const shown = useMemo(() => {
    const today = todayNairobi();
    const until = when === "week" ? addDays(today, 7) : when === "month" ? addDays(today, 31) : "9999-12-31";
    const q = search.trim().toLowerCase();
    return events.filter((ev) => {
      if (!ev.event_date || (ev.event_end_date ?? ev.event_date) < today || ev.event_date > until) return false;
      if (who === "business" ? ev.audience !== "business" : who !== "all" && ev.audience && ev.audience !== who && ev.audience !== "both") return false;
      if (where !== "all" && isLocal(ev) !== (where === "nairobi")) return false;
      if (q && ![ev.title, ev.organizer, ev.description, ev.location].some((x) => x?.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [events, who, when, where, search]);

  // 20 at a time; reset when the filters change.
  const [limit, setLimit] = useState(20);
  const filterKey = `${who}|${when}|${where}|${search}`;
  const [lastKey, setLastKey] = useState(filterKey);
  if (lastKey !== filterKey) { setLastKey(filterKey); setLimit(20); }
  const byMonth = useMemo(() => {
    const groups = new Map<string, EventRow[]>();
    for (const ev of shown.slice(0, limit)) {
      const k = monthLabel(ev.event_date!);
      groups.set(k, [...(groups.get(k) ?? []), ev]);
    }
    return [...groups.entries()];
  }, [shown, limit]);

  const Pill = ({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) => (
    <button onClick={onClick} className={cn("px-3.5 min-h-[40px] md:min-h-0 md:py-1.5 rounded-full text-xs font-medium border transition-colors flex items-center gap-1 shrink-0 whitespace-nowrap",
      active ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:text-foreground")}>{children}</button>
  );

  return (
    <div className="max-w-5xl mx-auto w-full space-y-6 py-4 pb-12">
      <div>
        <div className="flex items-center gap-3 mb-1">
          <div className="h-10 w-10 rounded-[8px] bg-primary/10 flex items-center justify-center"><Calendar className="h-5 w-5 text-primary" /></div>
          <h1 className="font-sans text-3xl font-bold">Events</h1>
        </div>
        <p className="text-muted-foreground text-sm">Upcoming events for founders, developers and the business community: pitch nights, investor meetups, hackathons and tech meetups in Nairobi, plus trade fairs, expos and business forums across Africa. Updated every morning from Luma, Eventbrite, Meetup, GDG and SME Support Centre.</p>
      </div>

      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="flex md:flex-wrap gap-1.5 overflow-x-auto md:overflow-visible scrollbar-none scroll-fade-x -mx-3 px-3 md:mx-0 md:px-0 pb-1 md:pb-0">
          <Pill active={who === "all"} onClick={() => setWho("all")}>Everyone</Pill>
          <Pill active={who === "founders"} onClick={() => setWho("founders")}><Rocket className="h-3 w-3" /> Founders</Pill>
          <Pill active={who === "developers"} onClick={() => setWho("developers")}><Code2 className="h-3 w-3" /> Developers</Pill>
          <Pill active={who === "business"} onClick={() => setWho("business")}><Briefcase className="h-3 w-3" /> Business & expos</Pill>
          <span className="w-px bg-border mx-1" />
          <Pill active={where === "all"} onClick={() => setWhere("all")}>Anywhere</Pill>
          <Pill active={where === "nairobi"} onClick={() => setWhere("nairobi")}><MapPin className="h-3 w-3" /> Nairobi & online</Pill>
          <Pill active={where === "africa"} onClick={() => setWhere("africa")}><Globe2 className="h-3 w-3" /> Across Africa</Pill>
          <span className="w-px bg-border mx-1" />
          <Pill active={when === "all"} onClick={() => setWhen("all")}>Any time</Pill>
          <Pill active={when === "week"} onClick={() => setWhen("week")}>Next 7 days</Pill>
          <Pill active={when === "month"} onClick={() => setWhen("month")}>Next 30 days</Pill>
        </div>
        <div className="relative md:ml-auto md:w-64">
          <Search className="h-4 w-4 absolute left-2.5 top-2.5 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search events" className="pl-8 h-11 md:h-9" />
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">{Array.from({ length: 4 }).map((_, i) => <Card key={i} className="h-72 animate-pulse" />)}</div>
      ) : isError ? (
        <Card className="p-10 text-center"><p className="font-semibold">Couldn't load events</p><p className="text-sm text-muted-foreground">Try refreshing the page.</p></Card>
      ) : shown.length === 0 ? (
        <Card className="p-10 text-center">
          <p className="font-semibold">{events.length ? "No events match these filters" : "No upcoming events yet"}</p>
          <p className="text-sm text-muted-foreground">{events.length ? "Try another filter or search." : "New events are added every morning."}</p>
        </Card>
      ) : (
        <>
          {byMonth.map(([month, list]) => (
            <section key={month} className="space-y-3">
              <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">{month}</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">{list.map((ev) => <EventCard key={ev.id} ev={ev} />)}</div>
            </section>
          ))}
          {shown.length > limit && (
            <div className="flex justify-center">
              <Button variant="outline" className="h-11 px-6" onClick={() => setLimit((n) => n + 20)} data-testid="events-more">
                Show more <span className="text-muted-foreground ml-1">({shown.length - limit} left)</span>
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
