// ── This week: public page behind the WhatsApp channel's "see more" link ─────
// No sign-in needed: open funding calls (closing soonest first) and events in the next
// two weeks, each linking to the official page, plus a nudge to get investor-ready.
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowRight, CalendarDays, ExternalLink, Loader2, MapPin, MessageCircle, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { supabase } from "@/lib/supabase";
import { WHATSAPP_CHANNEL, daysLeft, eventDay, fmtDate, type WeekEvent, type WeekOpp } from "@/lib/this-week";

const TYPE_LABEL: Record<string, string> = { grant: "Grant", competition: "Competition", accelerator: "Accelerator", investor_call: "Investor call", loan: "Loan", other: "Opportunity" };

async function load() {
  const today = new Date().toISOString().slice(0, 10);
  const in14 = new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10);
  const [o, e] = await Promise.all([
    supabase.from("opportunities").select("id, title, organization, type, amount_display, countries, deadline, is_rolling, application_url, source_url")
      .eq("status", "open").order("deadline", { ascending: true, nullsFirst: false }).limit(60),
    supabase.from("networking_events").select("id, title, starts_at, event_date, venue, location, is_virtual, price_display, link, organizer")
      .eq("is_active", true).limit(200),
  ]);
  const opps = ((o.data ?? []) as WeekOpp[]).filter((x) => (x.deadline ? x.deadline >= today : x.is_rolling));
  const events = ((e.data ?? []) as WeekEvent[]).filter((x) => { const d = eventDay(x); return !!d && d >= today && d <= in14; })
    .sort((a, b) => eventDay(a)!.localeCompare(eventDay(b)!));
  return { opps, events };
}

export default function ThisWeekPage() {
  const { data, isLoading } = useQuery({ queryKey: ["this-week"], queryFn: load, staleTime: 5 * 60_000 });

  return (
    <div className="max-w-4xl mx-auto w-full px-4 py-8 space-y-8" data-testid="this-week">
      <header className="space-y-2">
        <Badge variant="outline" className="gap-1"><CalendarDays className="h-3.5 w-3.5" /> This week</Badge>
        <h1 className="text-3xl md:text-4xl font-bold">Funding and events for African founders</h1>
        <p className="text-muted-foreground max-w-2xl">Open grants, competitions, accelerators and investor calls — and the events worth going to in the next two weeks. Every link goes to the official page.</p>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button asChild variant="outline" size="sm" className="gap-1"><a href={WHATSAPP_CHANNEL} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" /> Follow on WhatsApp</a></Button>
        </div>
      </header>

      {isLoading ? (
        <div className="text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin inline mr-2" />Loading…</div>
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="text-xl font-semibold flex items-center gap-2"><Wallet className="h-5 w-5" /> Funding calls open now <span className="text-muted-foreground text-base font-normal">({data?.opps.length ?? 0})</span></h2>
            {!data?.opps.length && <p className="text-sm text-muted-foreground">No open calls right now — check back on Monday.</p>}
            {data?.opps.map((o) => {
              const d = o.deadline ? daysLeft(o.deadline) : null;
              const href = o.application_url || o.source_url;
              return (
                <Card key={o.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3" data-testid="week-opp">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary" className="text-xs">{TYPE_LABEL[o.type ?? "other"] ?? "Opportunity"}</Badge>
                      {d != null && <Badge variant="outline" className={d <= 14 ? "text-xs border-amber-500/50 text-amber-600 dark:text-amber-300" : "text-xs"}>{d === 0 ? "Closes today" : `Closes ${fmtDate(o.deadline!)} · ${d} day${d === 1 ? "" : "s"}`}</Badge>}
                      {d == null && <Badge variant="outline" className="text-xs">Open until filled</Badge>}
                    </div>
                    <div className="font-semibold leading-snug">{o.title}</div>
                    <div className="text-sm text-muted-foreground">{[o.organization, o.amount_display].filter(Boolean).join(" · ")}</div>
                  </div>
                  {href && <Button asChild size="sm" className="gap-1 shrink-0"><a href={href} target="_blank" rel="noreferrer">Apply <ExternalLink className="h-3.5 w-3.5" /></a></Button>}
                </Card>
              );
            })}
          </section>

          <section className="space-y-3">
            <h2 className="text-xl font-semibold flex items-center gap-2"><CalendarDays className="h-5 w-5" /> Events in the next 2 weeks <span className="text-muted-foreground text-base font-normal">({data?.events.length ?? 0})</span></h2>
            {!data?.events.length && <p className="text-sm text-muted-foreground">No events listed for the next two weeks yet.</p>}
            {data?.events.map((e) => (
              <Card key={e.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3" data-testid="week-event">
                <div className="min-w-0 space-y-1">
                  <div className="font-semibold leading-snug">{e.title}</div>
                  <div className="text-sm text-muted-foreground flex flex-wrap items-center gap-x-2">
                    <span>{fmtDate(eventDay(e)!)}</span>
                    <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{e.is_virtual ? "Online" : e.venue || e.location || "Nairobi"}</span>
                    {e.price_display && <span>{e.price_display}</span>}
                  </div>
                </div>
                {e.link && <Button asChild size="sm" variant="outline" className="gap-1 shrink-0"><a href={e.link} target="_blank" rel="noreferrer">Details <ExternalLink className="h-3.5 w-3.5" /></a></Button>}
              </Card>
            ))}
          </section>
        </>
      )}

      <Card className="p-6 bg-primary/5 border-primary/20 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Applying? Get investor-ready first.</h2>
          <p className="text-sm text-muted-foreground">Have your pitch deck reviewed slide by slide, practise with an AI investor, and find the investors who fit you.</p>
        </div>
        <Button asChild className="gap-1 shrink-0"><Link to="/auth">Start free <ArrowRight className="h-4 w-4" /></Link></Button>
      </Card>
    </div>
  );
}
