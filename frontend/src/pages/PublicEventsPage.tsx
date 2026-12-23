import { openUrl } from "@/lib/safe-url";
import { useState } from "react";
import { Calendar, Globe, ChevronRight, Loader2, CheckCircle, MapPin, Users, Wifi, Handshake, Database, Lightbulb, Star } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { CountdownBadge } from "@/components/market-intel/CountdownBadge";

interface Speaker { name: string; title?: string; }
interface NetworkingEventData {
  id: string;
  title: string;
  date_time: string;
  location: string;
  key_investors?: string | null;
  link: string;
  tips?: string | null;
  category: string;
  confirmed_attendees?: string | null;
  event_date?: string | null;
  event_end_date?: string | null;
  registration_deadline?: string | null;
  description?: string | null;
  venue?: string | null;
  is_virtual?: boolean;
  organizer?: string | null;
  speakers?: Speaker[];
  price_display?: string | null;
  source_platform?: string | null;
}

// Real ICS calendar link built from the actual event_date -- replaces the previous
// hardcoded string-matching against a handful of fabricated fake dates.
function getCalendarLink(ev: NetworkingEventData) {
  if (!ev.event_date) return null;
  const start = new Date(`${ev.event_date}T09:00:00Z`);
  const end = ev.event_end_date
    ? new Date(`${ev.event_end_date}T17:00:00Z`)
    : new Date(start.getTime() + 2 * 60 * 60 * 1000); // default 2-hour window when no explicit end
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const details = [ev.description, ev.tips].filter(Boolean).join("\n\n");
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(ev.title)}&dates=${fmt(start)}/${fmt(end)}&details=${encodeURIComponent(details)}&location=${encodeURIComponent(ev.venue || ev.location)}`;
}

export default function PublicEventsPage() {
  const { data: networkingEvents = [], isLoading: eventsLoading } = useQuery({
    queryKey: ["publicNetworkingEvents"],
    queryFn: () => apiClient.get<NetworkingEventData[]>("/networking-events"),
    staleTime: 30_000,
  });

  const [rsvpEvents, setRsvpEvents] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem("vp-rsvps") || "{}");
    } catch {
      return {};
    }
  });

  const [activeTab, setActiveTab] = useState<"all" | "mine">("all");

  const toggleRsvp = (id: string) => {
    setRsvpEvents(prev => {
      const next = { ...prev, [id]: !prev[id] };
      localStorage.setItem("vp-rsvps", JSON.stringify(next));
      return next;
    });
  };

  const allDisplayed = networkingEvents.filter((ev) => activeTab === "all" || rsvpEvents[ev.id]);
  const [limit, setLimit] = useState(20);
  const displayedEvents = allDisplayed.slice(0, limit);

  return (
    <div className="space-y-8 pb-16 animate-fade-in">
      {/* Visual Header */}
      <div className="space-y-4 text-center py-6">
        <Badge variant="outline" className="px-3 py-1 bg-brand-500/10 text-brand-500 border-brand-500/20 text-xs font-black uppercase tracking-widest">
          <Database className="h-3.5 w-3.5" /> Public Access Database
        </Badge>
        <h1 className="font-sans font-black text-4xl md:text-5xl tracking-tight leading-none text-foreground">
          Silicon Savannah <span className="text-brand-500">VC Events</span> & Networking
        </h1>
        <p className="text-muted-foreground text-sm max-w-2xl mx-auto leading-relaxed">
          Meet active African investors, angels, and program managers live. Ranked by days to event — closest first.
        </p>
      </div>

      {/* Conversion Banner */}
      <div className="p-4 sm:p-6 rounded-[20px] bg-gradient-to-r from-brand-500/10 via-brand-500/5 to-transparent border border-brand-500/20 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 sm:gap-6 relative overflow-hidden mb-8">
        <div className="absolute top-0 right-0 p-8 text-brand-500/5 pointer-events-none">
          <Handshake className="h-28 w-28 translate-x-8 -translate-y-8" />
        </div>
        <div className="space-y-1 relative z-10">
          <h2 className="font-sans font-black text-base sm:text-lg text-foreground flex items-center gap-2">
            <Handshake className="h-4 w-4 sm:h-5 sm:w-5 text-brand-500" /> Going to meet investors?
          </h2>
          <p className="text-xs text-muted-foreground max-w-xl">
            Practise your pitch with a tough practice investor, get your deck reviewed slide by slide, and see which of the 5,000+ investors we track back companies like yours.
          </p>
        </div>
        <Button asChild className="w-full sm:w-auto rounded-[12px] font-black text-xs px-6 py-4 sm:py-5 gap-1.5 shrink-0 bg-brand-500 hover:bg-brand-600 text-black active:scale-95 transition-transform" style={{ boxShadow: "0 0 20px rgba(245, 158, 11, 0.2)" }}>
          <Link to="/login?signup=1">
            Start Preparing Free <ChevronRight className="h-4 w-4" />
          </Link>
        </Button>
      </div>

      {/* Tabs */}
      {!eventsLoading && networkingEvents.length > 0 && (
        <div className="flex justify-center mb-6 px-2">
          <div className="flex bg-muted/60 p-1 rounded-xl border border-border/40 w-full max-w-[300px]">
            <button
              onClick={() => setActiveTab("all")}
              className={cn("flex-1 py-2 text-xs sm:text-sm font-bold rounded-lg transition-all", activeTab === "all" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
            >
              All Events
            </button>
            <button
              onClick={() => setActiveTab("mine")}
              className={cn("flex-1 py-2 text-xs sm:text-sm font-bold rounded-lg transition-all flex items-center justify-center gap-1.5", activeTab === "mine" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
            >
              My RSVP'd
              {Object.values(rsvpEvents).filter(Boolean).length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-brand-500/20 text-brand-600 text-xs">
                  {Object.values(rsvpEvents).filter(Boolean).length}
                </span>
              )}
            </button>
          </div>
        </div>
      )}

      {eventsLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="p-6 animate-pulse h-60 border" />
          ))}
        </div>
      ) : displayedEvents.length === 0 ? (
        <Card className="p-12 text-center border">
          <Loader2 className="h-10 w-10 text-muted-foreground mx-auto mb-3 animate-spin opacity-30" />
          <h2 className="font-semibold text-base mb-1">No events found.</h2>
          <p className="text-muted-foreground text-sm">No events match your current filter.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {displayedEvents.map((ev) => {
            const isPitch = ev.category === "pitch";
            const isMixer = ev.category === "mixer";
            const isDemo = ev.category === "demo-day";
            const isPanel = ev.category === "panel";
            const calendarLink = getCalendarLink(ev);

            return (
              <Card key={ev.id} className="p-6 flex flex-col justify-between hover:border-brand-500/40 transition-all duration-300 border border-border/80 relative overflow-hidden group">
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <Badge variant="outline" className={cn("text-xs font-bold uppercase tracking-wider",
                      isPitch && "bg-rose-500/10 text-rose-600 border-rose-500/20",
                      isMixer && "bg-sky-500/10 text-sky-600 border-sky-500/20",
                      isDemo && "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
                      isPanel && "bg-brand-500/10 text-brand-600 border-brand-500/20"
                    )}>
                      {ev.category}
                    </Badge>
                  </div>

                  <div>
                    <h2 className="font-sans font-bold text-lg mb-1 leading-tight group-hover:text-brand-500 transition-colors">{ev.title}</h2>
                    <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-1 font-medium">
                      {ev.is_virtual ? <Wifi className="h-3.5 w-3.5" /> : <MapPin className="h-3.5 w-3.5" />}
                      {ev.venue ? `${ev.venue}, ` : ""}{ev.location}
                    </p>
                    {ev.organizer && (
                      <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-1">
                        <Users className="h-3.5 w-3.5" /> Hosted by {ev.organizer}
                      </p>
                    )}
                  </div>

                  {ev.description && (
                    <p className="text-xs text-muted-foreground leading-relaxed line-clamp-4">{ev.description}</p>
                  )}

                  <div className="space-y-2 pt-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                      <Calendar className="h-4 w-4 text-brand-500 shrink-0" />
                      <span>{ev.event_date || ev.date_time}</span>
                      {ev.event_date && <CountdownBadge deadline={ev.event_date} mode="event" />}
                      {ev.price_display && <span className="text-muted-foreground">· {ev.price_display}</span>}
                    </div>

                    {ev.speakers && ev.speakers.length > 0 && (
                      <div className="p-2.5 rounded-lg bg-secondary/30 border border-border/50 text-xs">
                        <span className="font-black uppercase text-xs tracking-wider text-muted-foreground block mb-0.5">Speakers</span>
                        <span className="font-bold text-foreground/80 leading-normal">
                          {ev.speakers.map((s) => s.title ? `${s.name} (${s.title})` : s.name).join(", ")}
                        </span>
                      </div>
                    )}

                    {ev.key_investors && (
                      <div className="p-2.5 rounded-lg bg-secondary/30 border border-border/50 text-xs">
                        <span className="font-black uppercase text-xs tracking-wider text-muted-foreground block mb-0.5">Key VCs Attending</span>
                        <span className="font-bold text-foreground/80 leading-normal">{ev.key_investors}</span>
                      </div>
                    )}

                    {ev.confirmed_attendees && (
                      <div className="p-2.5 rounded-lg bg-emerald-500/5 border border-emerald-500/10 text-xs">
                        <span className="font-black uppercase text-xs tracking-wider text-emerald-600 dark:text-emerald-400 block mb-0.5"><Star className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle h-3 w-3" />Confirmed High-Value Attendees</span>
                        <span className="font-bold text-foreground/80 leading-normal">{ev.confirmed_attendees}</span>
                      </div>
                    )}

                    {ev.tips && (
                      <div className="p-3 rounded-lg bg-brand-500/5 border border-brand-500/10 text-xs">
                        <span className="font-black uppercase text-xs tracking-wider text-brand-500 block mb-0.5"><Lightbulb className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle h-3 w-3" />Strategy Tip</span>
                        <p className="text-muted-foreground leading-relaxed italic">"{ev.tips}"</p>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-border/60 flex items-center justify-between">
                  <div className="flex gap-2">
                    <Button
                      variant={rsvpEvents[ev.id] ? "secondary" : "outline"}
                      size="sm"
                      className={cn("rounded-lg h-9 text-xs font-bold gap-1 border-2", rsvpEvents[ev.id] && "bg-emerald-500/10 text-emerald-600 border-emerald-500/30 hover:bg-emerald-500/20")}
                      onClick={() => toggleRsvp(ev.id)}
                    >
                      {rsvpEvents[ev.id] ? <CheckCircle className="h-4 w-4" /> : <Calendar className="h-4 w-4" />}
                      {rsvpEvents[ev.id] ? "RSVP'd" : "Track RSVP"}
                    </Button>
                    {calendarLink && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="rounded-lg h-9 text-xs font-bold gap-1 border-2 text-muted-foreground"
                        onClick={() => window.open(calendarLink, "_blank")}
                      >
                        Add
                      </Button>
                    )}
                  </div>
                  <Button
                    size="sm"
                    className="rounded-lg h-9 text-xs font-black px-5 gap-1.5 bg-foreground text-background hover:bg-foreground/90"
                    onClick={() => openUrl(ev.link)}
                  >
                    Get Tickets <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {!eventsLoading && allDisplayed.length > limit && (
        <div className="flex justify-center mt-6">
          <Button variant="outline" className="h-11 px-6" onClick={() => setLimit((n) => n + 20)}>
            Show more <span className="text-muted-foreground ml-1">({allDisplayed.length - limit} left)</span>
          </Button>
        </div>
      )}
    </div>
  );
}
