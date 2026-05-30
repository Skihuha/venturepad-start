import { useState } from "react";
import { Calendar, Globe, ChevronRight, Loader2, Zap, CheckCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

function getGoogleCalendarLink(ev: any) {
  let startStr = "20260612T150000Z"; 
  let endStr = "20260612T170000Z";

  try {
    const rawDateStr = ev.date_time || "";
    if (rawDateStr.includes("June 12")) {
      startStr = "20260612T150000Z";
      endStr = "20260612T170000Z";
    } else if (rawDateStr.includes("June 28")) {
      startStr = "20260628T143000Z";
      endStr = "20260628T163000Z";
    } else if (rawDateStr.includes("July 10")) {
      startStr = "20260710T150000Z";
      endStr = "20260710T170000Z";
    } else if (rawDateStr.includes("July 05")) {
      startStr = "20260705T120000Z";
      endStr = "20260705T140000Z";
    } else if (rawDateStr.includes("June 15")) {
      startStr = "20260615T160000Z";
      endStr = "20260615T180000Z";
    } else if (rawDateStr.includes("August 02")) {
      startStr = "20260802T143000Z";
      endStr = "20260802T163000Z";
    }
  } catch (err) {
    console.error(err);
  }

  const details = `${ev.tips || ""}\n\nConfirmed High-Value Attendees:\n${ev.confirmed_attendees || ""}`;
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(ev.title)}&dates=${startStr}/${endStr}&details=${encodeURIComponent(details)}&location=${encodeURIComponent(ev.location)}`;
}

export default function PublicEventsPage() {
  const { data: networkingEvents = [], isLoading: eventsLoading } = useQuery({
    queryKey: ["publicNetworkingEvents"],
    queryFn: () => apiClient.get<any[]>("/networking-events"),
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

  const displayedEvents = networkingEvents.filter((ev: any) => activeTab === "all" || rsvpEvents[ev.id]);

  return (
    <div className="space-y-8 pb-16 animate-fade-in">
      {/* Visual Header */}
      <div className="space-y-4 text-center py-6">
        <Badge variant="outline" className="px-3 py-1 bg-amber-500/10 text-amber-500 border-amber-500/20 text-xs font-black uppercase tracking-widest">
          💡 Public Access Database
        </Badge>
        <h1 className="font-sans font-black text-4xl md:text-5xl tracking-tight leading-none text-foreground">
          Silicon Savannah <span className="text-amber-500">VC Events</span> & Networking
        </h1>
        <p className="text-muted-foreground text-sm max-w-2xl mx-auto leading-relaxed">
          Meet active African investors, angels, and program managers live. We actively scrape upcoming startup mixers, pitch nights, and casual socials across the tech hubs.
        </p>
      </div>

      {/* Conversion Banner */}
      <div className="p-6 rounded-[20px] bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent border border-amber-500/20 flex flex-col md:flex-row items-center justify-between gap-6 relative overflow-hidden mb-8">
        <div className="absolute top-0 right-0 p-8 text-amber-500/5 pointer-events-none">
          <Zap className="h-28 w-28 translate-x-8 -translate-y-8" />
        </div>
        <div className="space-y-1 relative z-10">
          <h3 className="font-sans font-black text-lg text-foreground flex items-center gap-2">
            <Zap className="h-5 w-5 text-amber-500" /> Unlock Custom Warm Intros
          </h3>
          <p className="text-xs text-muted-foreground max-w-xl">
            Register to unlock our complete database of 400+ African investors, run personalized AI pitch simulations, and map out strategic warm introduction paths through our network.
          </p>
        </div>
        <Button asChild className="rounded-[12px] font-black text-xs px-6 py-5 gap-1.5 shrink-0 bg-amber-500 hover:bg-amber-600 text-black active:scale-95 transition-transform" style={{ boxShadow: "0 0 20px rgba(245, 158, 11, 0.2)" }}>
          <Link to="/login?signup=1">
            Start Preparing Free <ChevronRight className="h-4 w-4" />
          </Link>
        </Button>
      </div>

      {/* Tabs */}
      {!eventsLoading && networkingEvents.length > 0 && (
        <div className="flex justify-center mb-6">
          <div className="flex bg-muted/60 p-1 rounded-xl border border-border/40 w-[300px]">
            <button
              onClick={() => setActiveTab("all")}
              className={cn("flex-1 py-2 text-sm font-bold rounded-lg transition-all", activeTab === "all" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
            >
              All Events
            </button>
            <button
              onClick={() => setActiveTab("mine")}
              className={cn("flex-1 py-2 text-sm font-bold rounded-lg transition-all flex items-center justify-center gap-1.5", activeTab === "mine" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
            >
              My RSVP'd
              {Object.values(rsvpEvents).filter(Boolean).length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-600 text-[10px]">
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
          <h3 className="font-semibold text-base mb-1">No events found.</h3>
          <p className="text-muted-foreground text-sm">No events match your current filter.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {displayedEvents.map((ev: any) => {
            const isPitch = ev.category === "pitch";
            const isMixer = ev.category === "mixer";
            const isDemo = ev.category === "demo-day";
            const isPanel = ev.category === "panel";

            return (
              <Card key={ev.id} className="p-6 flex flex-col justify-between hover:border-amber-500/40 transition-all duration-300 border border-border/80 relative overflow-hidden group">
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <Badge variant="outline" className={cn("text-[10px] font-bold uppercase tracking-wider", 
                      isPitch && "bg-rose-500/10 text-rose-600 border-rose-500/20",
                      isMixer && "bg-sky-500/10 text-sky-600 border-sky-500/20",
                      isDemo && "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
                      isPanel && "bg-amber-500/10 text-amber-600 border-amber-500/20"
                    )}>
                      {ev.category}
                    </Badge>
                    <span className="text-[10px] text-muted-foreground font-black uppercase tracking-widest bg-secondary/80 px-2 py-0.5 rounded">
                      Luma Scraped
                    </span>
                  </div>

                  <div>
                    <h3 className="font-sans font-bold text-lg mb-1 leading-tight group-hover:text-amber-500 transition-colors">{ev.title}</h3>
                    <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-1 font-medium">
                      <Globe className="h-3.5 w-3.5" /> {ev.location}
                    </p>
                  </div>

                  <div className="space-y-2 pt-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                      <Calendar className="h-4 w-4 text-amber-500 shrink-0" />
                      <span>{ev.date_time}</span>
                    </div>

                    {ev.key_investors && (
                      <div className="p-2.5 rounded-lg bg-secondary/30 border border-border/50 text-xs">
                        <span className="font-black uppercase text-[9px] tracking-wider text-muted-foreground block mb-0.5">Key VCs Attending</span>
                        <span className="font-bold text-foreground/80 leading-normal">{ev.key_investors}</span>
                      </div>
                    )}

                    {ev.confirmed_attendees && (
                      <div className="p-2.5 rounded-lg bg-emerald-500/5 border border-emerald-500/10 text-xs">
                        <span className="font-black uppercase text-[9px] tracking-wider text-emerald-600 dark:text-emerald-400 block mb-0.5">⭐ Confirmed High-Value Attendees</span>
                        <span className="font-bold text-foreground/80 leading-normal">{ev.confirmed_attendees}</span>
                      </div>
                    )}

                    {ev.tips && (
                      <div className="p-3 rounded-lg bg-amber-500/5 border border-amber-500/10 text-xs">
                        <span className="font-black uppercase text-[9px] tracking-wider text-amber-500 block mb-0.5">💡 Strategy Tip</span>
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
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-lg h-9 text-xs font-bold gap-1 border-2 text-muted-foreground"
                      onClick={() => {
                        window.open(getGoogleCalendarLink(ev), "_blank");
                      }}
                    >
                      Add
                    </Button>
                  </div>
                  <Button
                    size="sm"
                    className="rounded-lg h-9 text-xs font-black px-5 gap-1.5 bg-foreground text-background hover:bg-foreground/90"
                    onClick={() => window.open(ev.link, "_blank")}
                  >
                    Get Tickets <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
