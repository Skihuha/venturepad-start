import { safeUrl } from "@/lib/safe-url";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Award, GraduationCap, Megaphone, HeartHandshake, Users2, RefreshCw, ShieldCheck, ExternalLink, Flag, CalendarClock, MapPin, Mail, Bookmark, BookmarkCheck, Target, CalendarPlus, PenLine } from "@/components/icons";
import { deadlineIcs, downloadIcs } from "@/lib/ics";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import { loadCountries } from "@/lib/market-intel-cloud";
import type { Opportunity } from "@/lib/opportunities-cloud";
import { CountdownBadge } from "@/components/market-intel/CountdownBadge";
import { OpportunityFilters, EMPTY_FILTERS, type OpportunityFilterState } from "@/components/market-intel/OpportunityFilters";
import { cn } from "@/lib/utils";
import { useSavedOpportunities } from "@/lib/saved-opportunities";
import { RaisingLikeYouPanel } from "@/components/market-intel/RaisingLikeYou";
import { callHref, officialPage } from "@/lib/opportunity-link";

// ── Opportunities: time-bound, actionable programmes ─────────────────────────
// Served by the `opportunities_live` view (see supabase/migrations/
// 20261201090300_opportunities.sql): every item has an official source page,
// an application path, and a future deadline or a re-confirmed rolling intake.
// Closed or broken items drop out automatically.
const PAGE = 20;

const VIEWS = [
  { value: "grants", label: "Grants & Funding", icon: Award },
  { value: "accelerators", label: "Accelerators", icon: GraduationCap },
  { value: "investor-calls", label: "Investor Calls & Pitches", icon: Megaphone },
  { value: "impact", label: "Impact", icon: HeartHandshake },
];
// Not an opportunities feed: companies like yours that raised, and who backed them.
const RAISING = { value: "raising", label: "Raising like you", icon: Users2 };

const TYPE_LABEL: Record<Opportunity["type"], string> = {
  grant: "Grant", accelerator: "Accelerator", investor_call: "Open investor call", competition: "Pitch competition",
  fellowship: "Fellowship", debt_facility: "Debt / loan", other: "Programme",
};

const emptyCopy: Record<string, string> = {
  grants: "No open grants match these filters right now.",
  accelerators: "No accelerator cohorts are open for these filters right now.",
  "investor-calls": "No open investor calls or pitch competitions match these filters right now.",
  impact: "No impact opportunities match these filters right now.",
};

interface OpportunitiesResponse {
  items: Opportunity[];
  total: number;
  facets: { countries: { value: string; label: string }[]; sectors: string[] };
}

function daysAgo(iso: string | null): string {
  if (!iso) return "";
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
}

function formatDate(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function hostOf(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
}

// ── Card ─────────────────────────────────────────────────────────────────────
function OpportunityCard({ o, onReport, saved, onToggleSave }: {
  o: Opportunity; onReport: (o: Opportunity) => void; saved: boolean; onToggleSave: (o: Opportunity) => void;
}) {
  const checked = o.last_link_check_at || o.last_verified_at;
  const [open, setOpen] = useState(false);
  const long = (o.description?.length ?? 0) > 220;
  const official = officialPage(o);
  return (
    <Card className={cn("p-5 flex flex-col gap-3 h-full", o.matches_profile && "ring-1 ring-emerald-500/40")}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          <Badge variant="secondary" className="text-xs">{TYPE_LABEL[o.type]}</Badge>
          {o.is_equity_free && <Badge className="text-xs bg-teal-500/10 text-teal-700 dark:text-teal-300 border-none">Equity-free</Badge>}
          {o.matches_profile && (
            <Badge className="text-xs bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-none gap-1">
              <Target className="h-3 w-3" /> Fits your profile
            </Badge>
          )}
        </div>
        {o.feed_group === "deadline" && o.deadline && <CountdownBadge deadline={o.deadline} />}
        {o.feed_group === "rolling" && <Badge variant="outline" className="text-xs gap-1 shrink-0"><RefreshCw className="h-3 w-3" /> Rolling</Badge>}
        {o.feed_group === "upcoming" && <Badge variant="outline" className="text-xs gap-1 shrink-0"><CalendarClock className="h-3 w-3" /> Opens soon</Badge>}
      </div>

      <div>
        <h3 className="font-bold leading-snug">{o.title}</h3>
        <p className="text-xs text-muted-foreground mt-0.5">{o.organization}</p>
      </div>

      {o.amount_display && <p className="text-sm font-semibold text-primary">{o.amount_display}</p>}
      {o.description && (
        <div>
          <p className={cn("text-sm text-muted-foreground leading-relaxed whitespace-pre-line break-words", !open && "line-clamp-4")}>{o.description}</p>
          {long && (
            <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
              className="mt-1 min-h-10 text-xs font-semibold text-primary hover:underline">
              {open ? "Show less" : "More details"}
            </button>
          )}
        </div>
      )}

      <dl className="text-xs space-y-1.5">
        {o.deadline && (
          <div className="flex gap-1.5">
            <dt className="text-muted-foreground shrink-0">{o.feed_group === "upcoming" ? "Expected window:" : "Deadline:"}</dt>
            <dd className="font-medium">
              {o.feed_group === "upcoming" && o.opens_at ? `${formatDate(o.opens_at)} – ` : ""}{formatDate(o.deadline)}
            </dd>
          </div>
        )}
        {o.country_labels?.length > 0 && (
          <div className="flex gap-1.5">
            <dt className="text-muted-foreground shrink-0"><MapPin className="h-3.5 w-3.5" aria-label="Where" /></dt>
            <dd>{o.country_labels.join(", ")}</dd>
          </div>
        )}
        {o.eligibility && (
          <div className="flex gap-1.5">
            <dt className="text-muted-foreground shrink-0">Who:</dt>
            <dd className="line-clamp-3">{o.eligibility}</dd>
          </div>
        )}
      </dl>
      {o.deadline_note && <p className="text-xs text-muted-foreground italic">{o.deadline_note}</p>}

      <div className="mt-auto pt-2 space-y-2">
        <div className="flex gap-2">
          {o.apply_via === "email" && o.apply_email ? (
            <Button asChild size="sm" className="flex-1 gap-1.5">
              <a href={`mailto:${o.apply_email}`}><Mail className="h-3.5 w-3.5" /> Apply by email</a>
            </Button>
          ) : o.application_url ? (
            <Button asChild size="sm" className="flex-1 gap-1.5">
              <a href={safeUrl(o.application_url)} target="_blank" rel="noopener noreferrer">
                {o.feed_group === "upcoming" ? "Get ready" : "Apply"} <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </Button>
          ) : null}
          <Button size="sm" variant={saved ? "secondary" : "outline"} className="h-10 sm:h-9 gap-1 shrink-0" onClick={() => onToggleSave(o)}
            aria-pressed={saved} aria-label={saved ? `Remove ${o.title} from saved` : `Save ${o.title} and get deadline reminders`}
            title={saved ? "Saved: we'll remind you before it closes" : "Save and get deadline reminders"}>
            {saved ? <BookmarkCheck className="h-4 w-4 text-primary" /> : <Bookmark className="h-4 w-4" />}
            <span className="hidden sm:inline">{saved ? "Saved" : "Save"}</span>
          </Button>
          {o.deadline && (
            <Button size="sm" variant="outline" className="h-10 sm:h-9 gap-1 shrink-0" aria-label={`Add the ${o.title} deadline to your calendar`} title="Add the deadline to your calendar"
              onClick={() => downloadIcs(`deadline-${o.title.replace(/\W+/g, "-").toLowerCase().slice(0, 40)}`,
                deadlineIcs({ uid: o.id, title: o.title, date: o.deadline!, url: callHref(o) ?? undefined, details: "Saved on VenturePrep." }))}>
              <CalendarPlus className="h-4 w-4" />
            </Button>
          )}
          <Button size="sm" variant="ghost" className="gap-1 text-muted-foreground" onClick={() => onReport(o)} aria-label={`Report a problem with ${o.title}`}>
            <Flag className="h-3.5 w-3.5" />
          </Button>
        </div>
        {o.application_url && o.apply_via !== "email" && o.feed_group !== "upcoming" && (
          <Link to="/gee/helper" className="inline-flex items-center gap-1.5 text-sm underline underline-offset-2 min-h-10" data-testid="opp-apply-gee">
            <PenLine className="h-3.5 w-3.5" /> Draft the answers with MyGee
          </Link>
        )}
        {(official || checked) && (
          <p className="text-xs text-muted-foreground flex items-center gap-1">
            <ShieldCheck className="h-3 w-3 shrink-0" />
            {official && <>Official page: <a href={official} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-8 items-center underline break-all">{hostOf(official)}</a></>}
            {checked && <span className="shrink-0">{official ? "· " : ""}checked {daysAgo(checked)}</span>}
          </p>
        )}
      </div>
    </Card>
  );
}

// ── Report dialog ────────────────────────────────────────────────────────────
const REASONS = [
  { value: "closed", label: "Applications are closed" },
  { value: "broken_link", label: "The link doesn't work" },
  { value: "wrong_info", label: "Details are wrong (deadline, amount…)" },
  { value: "not_eligible", label: "Not open to African founders" },
  { value: "other", label: "Something else" },
];

function ReportDialog({ target, onClose }: { target: Opportunity | null; onClose: () => void }) {
  const [reason, setReason] = useState("closed");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const submit = async () => {
    if (!target) return;
    setSending(true);
    try {
      const res = await apiClient.post<{ message: string }>(`/opportunities/${target.id}/report`, { reason, note: note || undefined });
      toast.success(res.message);
      onClose();
      setNote("");
    } catch (e: any) {
      toast.error(e?.detail || "Couldn't send the report");
    } finally {
      setSending(false);
    }
  };
  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Report a problem</DialogTitle>
          <DialogDescription>{target?.title}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2" role="radiogroup" aria-label="What's wrong?">
          {REASONS.map((r) => (
            <label key={r.value} className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="radio" name="report-reason" value={r.value} checked={reason === r.value} onChange={() => setReason(r.value)} />
              {r.label}
            </label>
          ))}
          <Textarea placeholder="Anything else we should know? (optional)" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={sending}>Cancel</Button>
          <Button onClick={submit} disabled={sending}>{sending ? "Sending…" : "Send report"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────
export default function OpportunitiesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeView = searchParams.get("tab") || "grants";
  const raisingView = activeView === "raising";
  const savedOnly = searchParams.get("saved") === "1";
  const setActiveView = (view: string) => setSearchParams({ ...(view === "grants" ? {} : { tab: view }), ...(savedOnly ? { saved: "1" } : {}) });
  const setSavedOnly = (on: boolean) => setSearchParams({ ...(activeView === "grants" ? {} : { tab: activeView }), ...(on ? { saved: "1" } : {}) });
  const { saved, toggle } = useSavedOpportunities();
  const onToggleSave = (o: Opportunity) => toggle.mutate(o.id, {
    onSuccess: (now) => toast.success(now
      ? (o.deadline ? "Saved. We'll email you 7 days and 1 day before it closes." : "Saved.")
      : "Removed from saved"),
    onError: (e: any) => toast.error(e?.message || "Could not save"),
  });
  const [filters, setFilters] = useState<OpportunityFilterState>(EMPTY_FILTERS);
  const [reporting, setReporting] = useState<Opportunity | null>(null);

  const { data: countries } = useQuery({ queryKey: ["ref-countries"], queryFn: loadCountries, staleTime: Infinity });
  const countryOptions = useMemo(
    () => (countries ?? []).filter((c) => c.region.endsWith("AFRICA") || c.iso2 === "US").map((c) => c.name).sort(),
    [countries],
  );

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["opportunities", activeView, filters],
    queryFn: () => apiClient.get<OpportunitiesResponse>("/opportunities", {
      category: activeView,
      country: filters.country || undefined,
      sector: filters.sector || undefined,
      rolling: filters.rolling || undefined,
    }),
    staleTime: 2 * 60_000,
    retry: 1,
    enabled: !raisingView,
  });

  const items = (data?.items ?? []).filter((i) => !savedOnly || saved.has(i.id));
  // 20 cards at a time (phones were scrolling through 70,000px); counts stay the full totals.
  const [shown, setShown] = useState(PAGE);
  const pageKey = `${activeView}|${savedOnly}|${JSON.stringify(filters)}`;
  const [lastKey, setLastKey] = useState(pageKey);
  if (lastKey !== pageKey) { setLastKey(pageKey); setShown(PAGE); }
  let budget = shown;
  const groups = [
    { key: "deadline", title: "Closing soonest", icon: CalendarClock, all: items.filter((i) => i.feed_group === "deadline") },
    { key: "rolling", title: "Always accepting applications", icon: RefreshCw, all: items.filter((i) => i.feed_group === "rolling") },
    { key: "upcoming", title: "Opening soon", icon: CalendarClock, all: items.filter((i) => i.feed_group === "upcoming") },
  ].filter((g) => g.all.length > 0).map((g) => {
    const take = g.all.slice(0, Math.max(0, budget));
    budget -= take.length;
    return { ...g, items: take };
  }).filter((g) => g.items.length > 0);
  const remaining = Math.max(0, items.length - shown);
  const matched = items.filter((i) => i.matches_profile).length;

  return (
    <div className="max-w-5xl mx-auto w-full space-y-6 animate-fade-in pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-sans text-2xl lg:text-3xl font-bold">Funding</h1>
          <p className="text-muted-foreground mt-1">Grants, accelerators, pitch competitions and open investor calls — closest deadline first</p>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 shrink-0 self-start sm:self-auto">
          <ShieldCheck className="h-3.5 w-3.5" /> Official links · checked daily
        </div>
      </div>

      <Tabs value={activeView} onValueChange={setActiveView}>
        <TabsList className="w-full overflow-x-auto h-12 px-2 border justify-start scrollbar-none flex scroll-fade-x">
          {[...VIEWS, RAISING].map((v) => (
            <TabsTrigger key={v.value} value={v.value} className="px-3 sm:px-4 gap-1.5 shrink-0 text-xs sm:text-sm data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
              <v.icon className="h-3.5 w-3.5" /> {v.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="raising" className="mt-6">
          {raisingView && <RaisingLikeYouPanel />}
        </TabsContent>

        <div className={cn("mt-4 space-y-3", raisingView && "hidden")}>
          <OpportunityFilters filters={filters} onChange={setFilters} countries={countryOptions} sectors={data?.facets.sectors ?? []} />
          <Button size="sm" variant={savedOnly ? "default" : "outline"} className="h-10 gap-1.5" onClick={() => setSavedOnly(!savedOnly)}
            aria-pressed={savedOnly} data-testid="opps-saved">
            <BookmarkCheck className="h-4 w-4" /> Saved only{saved.size ? ` (${saved.size})` : ""}
          </Button>
        </div>

        {VIEWS.map((v) => (
          <TabsContent key={v.value} value={v.value} className="mt-6">
            {activeView !== v.value ? null : isLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-72 rounded-[8px] border bg-card animate-pulse" />)}
              </div>
            ) : isError ? (
              <div className="text-center py-20 bg-card border rounded-[8px]">
                <v.icon className="h-10 w-10 text-destructive mx-auto mb-3 opacity-50" />
                <h3 className="font-semibold">Couldn't load {v.label.toLowerCase()}</h3>
                <Button variant="outline" size="sm" className="mt-3" onClick={() => refetch()}>Try again</Button>
              </div>
            ) : items.length === 0 ? (
              <div className="text-center py-20 bg-card border rounded-[8px] px-4">
                <v.icon className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-50" />
                <h3 className="font-semibold">{savedOnly ? "Nothing saved here yet" : "Nothing open right now"}</h3>
                <p className="text-sm text-muted-foreground mt-1 max-w-md mx-auto">
                  {savedOnly
                    ? "Tap Save on any call and we'll email you 7 days and 1 day before it closes."
                    : `${emptyCopy[v.value]} We only list programmes we can link to on their official site with a live deadline, so this page never shows closed calls.`}
                </p>
              </div>
            ) : (
              <div className="space-y-8">
                {matched > 0 && (
                  <p className="text-sm text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                    <Target className="h-4 w-4" /> {matched} of {items.length} fit your country and sector.
                  </p>
                )}
                {groups.map((g) => (
                  <section key={g.key} aria-labelledby={`grp-${g.key}`}>
                    <h2 id={`grp-${g.key}`} className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3 flex items-center gap-1.5">
                      <g.icon className="h-3.5 w-3.5" /> {g.title} <span className="font-normal">({g.all.length})</span>
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {g.items.map((o) => <OpportunityCard key={o.id} o={o} onReport={setReporting} saved={saved.has(o.id)} onToggleSave={onToggleSave} />)}
                    </div>
                  </section>
                ))}
                {remaining > 0 && (
                  <div className="flex justify-center">
                    <Button variant="outline" className="h-11 px-6" onClick={() => setShown((n) => n + PAGE)} data-testid="opps-more">
                      Show {Math.min(PAGE, remaining)} more <span className="text-muted-foreground ml-1">({remaining} left)</span>
                    </Button>
                  </div>
                )}
              </div>
            )}
          </TabsContent>
        ))}
      </Tabs>

      <ReportDialog target={reporting} onClose={() => setReporting(null)} />
    </div>
  );
}
