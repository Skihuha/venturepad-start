import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Bookmark, BookmarkCheck } from "@/components/icons";
import { EventCard, type EventRow } from "@/components/events/EventCard";
import { LoadError } from "@/components/layout/LoadError";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useUrlState } from "@/hooks/use-url-state";
import { apiClient } from "@/lib/api-client";

const PAGE = 20;
/** Saved on this device only: visitors have no account yet. */
const SAVED_KEY = "vp-rsvps";
const readSaved = (): Record<string, boolean> => {
  try { return JSON.parse(localStorage.getItem(SAVED_KEY) || "{}"); } catch { return {}; }
};

export default function PublicEventsPage() {
  const { data: events = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["publicNetworkingEvents"],
    queryFn: () => apiClient.get<EventRow[]>("/networking-events"),
    staleTime: 30_000,
  });
  const [saved, setSaved] = useState(readSaved);
  const [tab, setTab] = useUrlState<"all" | "saved">("show", "all", ["all", "saved"]);
  const [limit, setLimit] = useState(PAGE);

  const toggle = (id: string) => setSaved((prev) => {
    const next = { ...prev, [id]: !prev[id] };
    try { localStorage.setItem(SAVED_KEY, JSON.stringify(next)); } catch { /* private window: saved until it closes */ }
    return next;
  });

  const listed = events.filter((ev) => tab === "all" || saved[ev.id]);
  const savedCount = events.filter((ev) => saved[ev.id]).length;

  return (
    <div className="space-y-6 pb-16">
      <div className="space-y-2 pt-4">
        <h1 className="font-semibold text-3xl md:text-4xl tracking-tight">Where to meet investors in person</h1>
        <p className="text-muted-foreground max-w-2xl">Investor events, demo days and meetups for African founders, soonest first.</p>
      </div>

      {isError ? <LoadError what="the events" saved={false} onRetry={() => void refetch()} /> : (
        <Tabs value={tab} onValueChange={(v) => setTab(v as "all" | "saved")}>
          <TabsList>
            <TabsTrigger value="all">All events</TabsTrigger>
            <TabsTrigger value="saved">Saved{savedCount > 0 && ` (${savedCount})`}</TabsTrigger>
          </TabsList>
          <TabsContent value={tab} className="mt-6">
            {isLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6" aria-busy="true">
                {Array.from({ length: 4 }).map((_, i) => <Card key={i} className="animate-pulse h-60 bg-muted/40" />)}
              </div>
            ) : listed.length === 0 ? (
              <p className="py-12 text-center text-muted-foreground">
                {tab === "saved" ? "Press Save on an event to keep it here." : "No upcoming events right now. We look for new ones every morning."}
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {listed.slice(0, limit).map((ev) => (
                  <EventCard key={ev.id} ev={ev} level="h2" action={
                    <Button variant="ghost" size="sm" className="h-10 sm:h-8 text-xs gap-1" aria-pressed={!!saved[ev.id]} aria-label={`Save ${ev.title}`} onClick={() => toggle(ev.id)}>
                      {saved[ev.id] ? <BookmarkCheck className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />} {saved[ev.id] ? "Saved" : "Save"}
                    </Button>
                  } />
                ))}
              </div>
            )}
            {listed.length > limit && (
              <div className="flex justify-center mt-6">
                <Button variant="outline" className="h-11 px-6" onClick={() => setLimit((n) => n + PAGE)}>Show more ({listed.length - limit} left)</Button>
              </div>
            )}
          </TabsContent>
        </Tabs>
      )}

      <div className="border-t pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-semibold">Going to meet investors?</h2>
          <p className="text-sm text-muted-foreground max-w-xl">Practise your pitch, get your deck reviewed slide by slide, and see which investors back companies like yours.</p>
        </div>
        <Button asChild className="shrink-0"><Link to="/login?signup=1">Sign up free</Link></Button>
      </div>
    </div>
  );
}
