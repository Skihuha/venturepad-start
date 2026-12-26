// ── Admin › News sources ─────────────────────────────────────────────────────
// Every site Deal Radar takes African funding news from: SME Support Centre's
// funding-news list (sme-supportcentre.com/funding-news/) and the 284 sites its
// rows cite, plus Deal Radar's own feeds. Shows what each site gave, lets an admin
// sort a site and switch its daily feed on or off, and start a run by hand
// (the SME list runs every 3 hours, feed checks daily). Data: lib/news-sources.ts.
import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ExternalLink, Loader2, Search } from "@/components/icons";
import { cn } from "@/lib/utils";
import { kindLabel, newsSources, PAGE_SIZE, SOURCE_KINDS, type HistorySummary, type NewsSource, type SourceKind } from "@/lib/news-sources";

const FILTERS = [{ key: "", label: "All" }, { key: "active", label: "Read daily" }, ...SOURCE_KINDS.slice(0, 4)];

const FEED: Record<string, string> = {
  ok: "Feed works", unchecked: "Feed not looked for yet", none: "No feed found", failed: "Site didn't answer", skipped: "Not a news site",
};

function when(iso: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Nairobi" });
}

export function AdminNewsSources() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin-news-summary"] }); qc.invalidateQueries({ queryKey: ["admin-news-sources"] });
    qc.invalidateQueries({ queryKey: ["admin-news-history"] });
  };

  const { data: sum } = useQuery({ queryKey: ["admin-news-summary"], queryFn: newsSources.summary });
  const { data: hist } = useQuery({ queryKey: ["admin-news-history"], queryFn: newsSources.history });
  const { data: rows, isLoading, isFetching } = useQuery({
    queryKey: ["admin-news-sources", filter, search, page], queryFn: () => newsSources.list(filter, search, page), placeholderData: keepPreviousData,
  });
  const total = rows?.[0]?.total ?? 0;

  const run = useMutation({
    mutationFn: newsSources.run,
    onSuccess: (r, action) => {
      toast.success(action === "feeds"
        ? `Checked ${r.checked ?? 0} sites: ${r.found ?? 0} feeds found, ${r.activated ?? 0} now read daily.`
        : action === "history"
        ? `Found ${r.listed ?? 0} more old funding articles and read ${r.articles ?? 0}: ${r.deals ?? 0} deals, ${r.from_archive ?? 0} from the Internet Archive.${r.ai_down ? " The AI was unavailable, so the rest wait for the next run." : ""}`
        : `Read ${r.articles ?? 0} articles from the SME list: ${r.deals ?? 0} deals, ${r.from_sme_entry ?? 0} from the SME entry, ${r.unreadable ?? 0} unreadable.${r.ai_down ? " The AI was unavailable, so the rest wait for the next run." : ""}`);
      refresh();
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const set = useMutation({
    mutationFn: (v: { domain: string; kind?: SourceKind; active?: boolean }) => newsSources.set(v.domain, v),
    onSuccess: refresh,
    onError: (e) => toast.error((e as Error).message),
  });

  return (
    <div className="space-y-3" data-testid="admin-news-sources">
      <Card className="p-4 space-y-3">
        <div>
          <p className="font-medium text-sm">Where Deal Radar finds funding news</p>
          <p className="text-xs text-muted-foreground">
            The SME Support Centre funding-news list and every site its rows cite, plus Deal Radar's own feeds. Each article is read once;
            when one is gone, the SME entry is read instead and the deal keeps only its year.
          </p>
        </div>
        {sum && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
            <Stat label="Sites listed" value={sum.sources} />
            <Stat label="Read daily" value={sum.active} note={sum.unchecked ? `${sum.unchecked} news sites still to check` : undefined} />
            <Stat label="SME list rows" value={sum.sme_rows} note={sum.sme_last_seen ? `last read ${when(sum.sme_last_seen)}` : "not read yet"} />
            <Stat label="SME articles read" value={sum.sme_read} note={`${sum.sme_deals} deals found`} />
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" className="min-h-10" disabled={run.isPending} onClick={() => run.mutate("sme")} data-testid="news-run-sme">
            {run.isPending && run.variables === "sme" && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Read the SME list now
          </Button>
          <Button size="sm" variant="outline" className="min-h-10" disabled={run.isPending} onClick={() => run.mutate("feeds")} data-testid="news-run-feeds">
            {run.isPending && run.variables === "feeds" && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Look for feeds now
          </Button>
          <a href="https://sme-supportcentre.com/funding-news/" target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center gap-1 min-h-10 px-2 text-sm text-primary hover:underline">
            The SME list <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </Card>

      {hist && <HistoryCard h={hist} busy={run.isPending} running={run.isPending && run.variables === "history"} onRun={() => run.mutate("history")} />}

      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button aria-pressed={filter === f.key} key={f.key} type="button" onClick={() => { setFilter(f.key); setPage(0); }}
            className={cn("min-h-10 rounded-full border px-3 text-sm font-medium", filter === f.key ? "border-primary bg-primary/10 text-primary" : "border-border hover:border-primary/50")}>
            {f.label}
          </button>
        ))}
        <label className="relative flex-1 min-w-[180px]">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} placeholder="Find a site" aria-label="Find a site" className="pl-9 min-h-10" />
        </label>
      </div>

      {isLoading ? <Loader2 className="h-5 w-5 animate-spin text-primary" />
        : !rows?.length ? <p className="text-sm text-muted-foreground">No sites match.</p>
        : (
          <div className={cn("space-y-2", isFetching && "opacity-70")}>
            {rows.map((s) => <SourceRow key={s.domain} s={s} busy={set.isPending} onSet={(v) => set.mutate({ domain: s.domain, ...v })} />)}
          </div>
        )}

      {total > PAGE_SIZE && (
        <div className="flex items-center justify-between gap-2 text-sm">
          <Button size="sm" variant="outline" className="min-h-10" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <span className="text-muted-foreground">{page * PAGE_SIZE + 1}–{Math.min(total, (page + 1) * PAGE_SIZE)} of {total}</span>
          <Button size="sm" variant="outline" className="min-h-10" disabled={(page + 1) * PAGE_SIZE >= total} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
}

// Rounds back to 2015: each year's count, and how far each news archive has been listed.
function HistoryCard({ h, busy, running, onRun }: { h: HistorySummary; busy: boolean; running: boolean; onRun: () => void }) {
  const [open, setOpen] = useState(false);
  const years = Array.from({ length: new Date().getFullYear() - 2014 }, (_, i) => String(2015 + i));
  return (
    <Card className="p-4 space-y-3" data-testid="news-history">
      <div>
        <p className="font-medium text-sm">Rounds back to 2015</p>
        <p className="text-xs text-muted-foreground">
          Deal Radar goes through {h.sites} news sites' archives one year at a time, keeps funding headlines and reads them every hour.
          An article that is gone is read from its Internet Archive copy.
        </p>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
        <Stat label="Archives fully listed" value={h.sites_listed} note={`of ${h.sites} sites`} />
        <Stat label="Old funding articles found" value={h.found} />
        <Stat label="Read" value={h.read} />
        <Stat label="Deals from them" value={h.deals} />
      </div>
      <div>
        <p className="text-xs text-muted-foreground mb-1">Published rounds per year</p>
        <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
          {years.map((y) => (
            <div key={y} className="rounded-md border border-border px-2 py-1.5 text-center">
              <p className="text-xs text-muted-foreground">{y}</p>
              <p className="text-sm font-semibold tabular-nums">{(h.deals_per_year[y] ?? 0).toLocaleString()}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" className="min-h-10" disabled={busy} onClick={onRun} data-testid="news-run-history">
          {running && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Read history now
        </Button>
        <Button size="sm" variant="outline" className="min-h-10" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? "Hide sites" : "Show sites"}
        </Button>
      </div>
      {open && (
        <ul className="space-y-1.5 text-sm">
          {h.per_site.map((s) => (
            <li key={s.domain} className="rounded-md border border-border p-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
              <span className="font-medium break-all">{s.domain}</span>
              <span className="text-xs text-muted-foreground break-words min-w-0">
                {s.found.toLocaleString()} found · {s.finished ? "all years listed" : s.method === "wp" ? `listing ${s.year}` : s.method === "sitemap" ? "listing sitemaps" : s.method === "archive" ? `listing ${s.year} from the Internet Archive` : "not started"}
                {s.error ? ` · ${s.error}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Stat({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="rounded-lg border border-border p-2.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{value.toLocaleString()}</p>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

function SourceRow({ s, busy, onSet }: { s: NewsSource; busy: boolean; onSet: (v: { kind?: SourceKind; active?: boolean }) => void }) {
  const years = s.first_year ? (s.first_year === s.last_year ? `${s.first_year}` : `${s.first_year}–${s.last_year}`) : "";
  return (
    <Card className="p-3" data-testid={`news-source-${s.domain}`}>
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 sm:gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold break-all">
            <a href={`https://${s.domain}`} target="_blank" rel="noopener noreferrer" className="hover:underline">{s.domain}</a>
            {!s.africa && s.kind === "news" && <span className="ml-2 text-xs font-normal text-muted-foreground">global: Africa headlines only</span>}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {s.sme_articles > 0 && <>{s.sme_articles} on the SME list{years && ` (${years})`}: {s.read} read, {s.deals} {s.deals === 1 ? "deal" : "deals"}{s.unreadable ? `, ${s.unreadable} unreadable` : ""}. </>}
            {FEED[s.feed_status] ?? s.feed_status}{s.feed_checked_at && s.feed_status !== "ok" ? ` (${when(s.feed_checked_at)})` : ""}
            {s.active && s.last_read_at && <>. Read {when(s.last_read_at)}{s.funding_items != null && `: ${s.funding_items} funding headlines`}</>}
            {s.last_error && <span className="text-destructive">. Last read failed: {s.last_error}</span>}
          </p>
          {s.example_url && (
            <a href={s.example_url} target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline break-all">Example article</a>
          )}
        </div>
        <div className="flex items-center gap-2 sm:shrink-0">
          <select value={s.kind} disabled={busy} onChange={(e) => onSet({ kind: e.target.value as SourceKind })} aria-label={`Kind of site for ${s.domain}`}
            className="min-h-10 flex-1 sm:flex-none rounded-md border border-border bg-background px-2 text-sm">
            {SOURCE_KINDS.map((k) => <option key={k.key} value={k.key}>{kindLabel(k.key)}</option>)}
          </select>
          <label className="flex items-center gap-2 min-h-10 text-sm" title={s.feed_url ?? "No working feed yet"}>
            <Switch checked={s.active} disabled={busy || (!s.active && !s.feed_url)} onCheckedChange={(v) => onSet({ active: v })} aria-label={`Read ${s.domain} daily`} />
            Daily
          </label>
        </div>
      </div>
    </Card>
  );
}
