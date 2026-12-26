// ── Events: upcoming founder, developer and business events ──────────────────
// One list, refreshed every morning by the events-feed job (Luma, Eventbrite, Meetup,
// GDG Nairobi, and a curated list of African trade events). Past events never
// show: the query only returns today onwards.
import { useSearchParams } from "react-router-dom";
import { useUrlSearch } from "@/hooks/use-url-search";
import { useUrlState } from "@/hooks/use-url-state";
import { PageHeader } from "@/components/layout/PageHeader";
import { useMemo, useState } from "react";
import { Search } from "@/components/icons";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EventCard, addDays, type EventRow } from "@/components/events/EventCard";
import { apiClient } from "@/lib/api-client";
import { nairobiDay } from "@/lib/tz";

type Who = "all" | "founders" | "developers" | "business";
type Where = "all" | "nairobi" | "africa";
type When = "all" | "week" | "month";

/** In Nairobi (or online), as opposed to elsewhere in Africa. */
const isLocal = (ev: EventRow) => ev.is_virtual || /nairobi/i.test(`${ev.location} ${ev.venue ?? ""}`) || (ev.source_platform !== "sme" && !ev.country);

const todayNairobi = () => nairobiDay();
const monthLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

const SELECT = "h-10 max-w-full rounded-md border border-input bg-background px-3 text-sm";

export default function GroupSessionsPage() {
  const [who, setWho] = useUrlState<Who>("for", "all", ["all", "founders", "developers", "business"]);
  const [when, setWhen] = useUrlState<When>("when", "all", ["all", "week", "month"]);
  const [where, setWhere] = useUrlState<Where>("where", "all", ["all", "nairobi", "africa"]);
  const [search, setSearch] = useUrlSearch();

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

  const [, setParams] = useSearchParams();
  const clearFilters = () => { setSearch(""); setParams({}, { replace: true }); };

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

  return (
    <div className="space-y-6">
      <PageHeader tool="events" description="Pitch nights, investor meetups, hackathons and trade fairs across Africa. Updated every morning." />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search events" aria-label="Search events" className="h-10 pl-9" />
        </div>
        <select aria-label="Who it's for" value={who} onChange={(e) => setWho(e.target.value as Who)} className={SELECT}>
          <option value="all">For everyone</option>
          <option value="founders">Founders</option>
          <option value="developers">Developers</option>
          <option value="business">Business and expos</option>
        </select>
        <select aria-label="Where" value={where} onChange={(e) => setWhere(e.target.value as Where)} className={SELECT}>
          <option value="all">Anywhere</option>
          <option value="nairobi">Nairobi and online</option>
          <option value="africa">Across Africa</option>
        </select>
        <select aria-label="When" value={when} onChange={(e) => setWhen(e.target.value as When)} className={SELECT}>
          <option value="all">Any time</option>
          <option value="week">Next 7 days</option>
          <option value="month">Next 30 days</option>
        </select>
        {(who !== "all" || where !== "all" || when !== "all" || search) && (
          <Button variant="ghost" className="h-10" onClick={clearFilters}>Clear</Button>
        )}
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 4 }).map((_, i) => <Card key={i} className="h-72 animate-pulse" />)}</div>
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
              <h2 className="text-sm font-semibold text-muted-foreground">{month}</h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">{list.map((ev) => <EventCard key={ev.id} ev={ev} />)}</div>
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
