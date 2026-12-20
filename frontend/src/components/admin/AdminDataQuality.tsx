// ── Admin › Data quality ─────────────────────────────────────────────────────
// Whether the deal data is good enough to sell (INVESTOR_DATA_PRODUCT_PLAN.md §4.4):
// field coverage against the plan's targets, startups funded per year next to Disrupt
// Africa's published count, the review queue (two articles that disagree) and a short
// accuracy check a person does against the source. Data: lib/data-quality.ts.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ExternalLink, Loader2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { newsSources } from "@/lib/news-sources";
import { supabase } from "@/lib/supabase";
import { BARS, pulseApi } from "@/lib/market-pulse";
import { CHECK_FIELDS, dataQuality, pct, TARGETS, yearCoverage, type ReviewRow, type SampleRound } from "@/lib/data-quality";

const usd = (n: number | null) => (n == null ? "undisclosed" : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}m` : `$${Math.round(n / 1e3)}k`);
const host = (u: string | null) => { try { return u ? new URL(u).hostname.replace(/^www\./, "") : ""; } catch { return ""; } };

export function AdminDataQuality() {
  const qc = useQueryClient();
  const { data: q, isLoading } = useQuery({ queryKey: ["admin-data-quality"], queryFn: dataQuality.summary });
  const run = useMutation({
    mutationFn: newsSources.run,
    onSuccess: (r, action) => {
      toast.success(action === "fx"
        ? `Exchange rates: ${r.saved ?? 0} saved, ${r.rounds_converted ?? 0} rounds given a dollar value.`
        : action === "types" ? `Typed ${r.typed ?? 0} of ${r.tried ?? 0} investors (unsure ones stay unknown).`
        : action === "companies" ? `Read ${r.asked ?? 0} companies: ${r.filled ?? 0} profiles got facts, ${r.facts ?? 0} facts kept.`
        : `Re-read ${r.articles ?? 0} old articles: ${r.deals ?? 0} rounds updated.`);
      qc.invalidateQueries({ queryKey: ["admin-data-quality"] });
      qc.invalidateQueries({ queryKey: ["market-fill"] });
      qc.invalidateQueries({ queryKey: ["company-fill"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading || !q) return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  const n = q.rounds;
  const fields: { key: keyof typeof q; label: string }[] = [
    { key: "with_lead", label: "Lead named" }, { key: "with_investor", label: "Any investor named" },
    { key: "with_amount", label: "Amount" }, { key: "with_stage", label: "Round" }, { key: "with_instrument", label: "Instrument" },
    { key: "with_sector", label: "Sector" }, { key: "with_country", label: "Country" },
  ];

  return (
    <div className="space-y-6">
      <Card className="p-4 space-y-3">
        <h2 className="font-semibold">Coverage of {n.toLocaleString()} published rounds</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {fields.map((f) => {
            const v = Number(q[f.key]) || 0, target = TARGETS[f.key as string];
            const short = target !== undefined && n > 0 && v / n < target;
            return (
              <div key={f.key as string} className="rounded-lg border p-3">
                <div className={cn("text-xl font-semibold", short && "text-amber-600")}>{pct(v, n)}</div>
                <div className="text-xs text-muted-foreground">{f.label}{target !== undefined ? ` · target ${Math.round(target * 100)}%` : ""}</div>
              </div>
            );
          })}
        </div>
        <ul className="text-sm text-muted-foreground space-y-1">
          <li>Re-read with the new reader (roles, instrument, quotes): {pct(q.read_v2, n)} ({q.read_v2.toLocaleString()})</li>
          <li>Investor links with an unknown role: {q.unknown_roles.toLocaleString()}</li>
          <li>Investors with no type: {q.investors_untyped.toLocaleString()}</li>
          <li>Median time from article to data (last 90 days): {q.hours_to_data == null ? "–" : `${q.hours_to_data} h`}</li>
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" className="min-h-10" disabled={run.isPending} onClick={() => run.mutate("backfill")}>
            {run.isPending && run.variables === "backfill" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Re-read 20 old articles now"}
          </Button>
          <Button size="sm" variant="outline" className="min-h-10" disabled={run.isPending} onClick={() => run.mutate("fx")}>
            {run.isPending && run.variables === "fx" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Fetch exchange rates now"}
          </Button>
        </div>
      </Card>

      <FillCard busy={run.isPending} onTypes={() => run.mutate("types")} />
      <CompanyFillCard busy={run.isPending} onRead={() => run.mutate("companies")} />

      <Card className="p-4 space-y-3">
        <h2 className="font-semibold">Startups funded per year</h2>
        <p className="text-sm text-muted-foreground">
          Ours next to Disrupt Africa's yearly count of funded African tech startups. A year is covered at 80% or more.
        </p>
        <div className="space-y-2">
          {q.per_year.map((y) => {
            const c = yearCoverage(y);
            return (
              <div key={y.year} className="grid grid-cols-[3rem_1fr_auto] items-center gap-2 text-sm">
                <span className="font-medium">{y.year}</span>
                <div className="h-3 rounded bg-muted overflow-hidden" aria-hidden>
                  {c !== null && <div className={cn("h-full", c >= 80 ? "bg-emerald-500" : "bg-amber-500")} style={{ width: `${c}%` }} />}
                </div>
                <span className="text-xs text-muted-foreground whitespace-nowrap">
                  {y.startups} startups · {y.rounds} rounds{y.benchmark ? ` / ${y.benchmark}` : ""}
                </span>
              </div>
            );
          })}
        </div>
        {q.per_year.find((y) => y.benchmark_url) && (
          <a className="text-xs underline inline-flex items-center gap-1 min-h-10" target="_blank" rel="noreferrer"
             href={q.per_year.find((y) => y.benchmark_url)!.benchmark_url!}>
            Disrupt Africa, African Tech Startups Funding Report 2025 <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </Card>

      <ReviewQueue open={q.review_open} />
      <AccuracyCheck accuracy={q.accuracy} />
    </div>
  );
}

const FIELD_LABEL: Record<string, string> = {
  amount_usd: "amount", round: "round", scope: "is it a startup round?", duplicate: "possible duplicate", country: "country missing",
};
const SCOPE_LABEL: Record<string, string> = { startup: "startup round", exit: "exit (acquisition or listing)", out_of_scope: "not a startup round (hide it)" };

function ReviewQueue({ open }: { open: number }) {
  const qc = useQueryClient();
  const [page, setPage] = useState(0);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const { data } = useQuery({ queryKey: ["admin-deal-review", page], queryFn: () => dataQuality.review(page * 20) });
  const decide = useMutation({
    mutationFn: ({ id, d, v }: { id: string; d: "kept" | "replaced" | "dismissed"; v?: string }) => dataQuality.decide(id, d, v),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-deal-review"] }); qc.invalidateQueries({ queryKey: ["admin-data-quality"] });
      qc.invalidateQueries({ queryKey: ["admin-market-validation"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const rows: ReviewRow[] = data?.rows ?? [];
  const show = (r: ReviewRow, v: string | null) => (r.field === "amount_usd" ? usd(v == null ? null : Number(v)) : v ?? "–");
  const busy = decide.isPending;
  return (
    <Card className="p-4 space-y-3">
      <h2 className="font-semibold">Review queue <span className="text-sm font-normal text-muted-foreground">· {open} open</span></h2>
      <p className="text-sm text-muted-foreground">Articles that disagree, rounds the model thinks are not startup rounds, possible duplicates and companies with no country.</p>
      {!rows.length && <p className="text-sm text-muted-foreground">Nothing to settle.</p>}
      {rows.map((r) => (
        <div key={r.id} className="rounded-lg border p-3 space-y-2 text-sm">
          <div className="font-medium">{r.company} · {FIELD_LABEL[r.field] ?? r.field}{r.date_announced ? <span className="text-muted-foreground font-normal"> · {r.date_announced}</span> : null}</div>
          {r.source_url && <a className="underline text-xs inline-flex items-center gap-1" target="_blank" rel="noreferrer" href={r.source_url}>{host(r.source_url)} <ExternalLink className="h-3 w-3" /></a>}
          {r.field === "scope" ? (
            <>
              <div>The model says: <b>{SCOPE_LABEL[r.other_value ?? ""] ?? r.other_value}</b>. {r.reason}</div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" className="min-h-10" disabled={busy} onClick={() => decide.mutate({ id: r.id, d: "replaced" })}>
                  {r.other_value === "exit" ? "Yes, an exit" : "Yes, hide it"}
                </Button>
                <Button size="sm" variant="outline" className="min-h-10" disabled={busy} onClick={() => decide.mutate({ id: r.id, d: "kept" })}>No, a startup round</Button>
              </div>
            </>
          ) : r.field === "duplicate" ? (
            <>
              <div>{r.reason}. <a className="underline" href={`/market-intelligence?tab=deals&round=${r.other_value}`} target="_blank" rel="noreferrer">See the other round</a></div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" className="min-h-10" disabled={busy} onClick={() => decide.mutate({ id: r.id, d: "replaced" })}>Same round: merge</Button>
                <Button size="sm" variant="outline" className="min-h-10" disabled={busy} onClick={() => decide.mutate({ id: r.id, d: "kept" })}>Different rounds</Button>
              </div>
            </>
          ) : r.field === "country" ? (
            <div className="flex flex-wrap gap-2 items-center">
              <input className="h-10 w-24 rounded-md border bg-background px-2 text-sm uppercase" maxLength={2} placeholder="KE" aria-label="Country code"
                value={codes[r.id] ?? ""} onChange={(e) => setCodes({ ...codes, [r.id]: e.target.value.toUpperCase() })} />
              <Button size="sm" className="min-h-10" disabled={busy || !/^[A-Z]{2}$/.test(codes[r.id] ?? "")} onClick={() => decide.mutate({ id: r.id, d: "replaced", v: codes[r.id] })}>Save country</Button>
              <Button size="sm" variant="ghost" className="min-h-10" disabled={busy} onClick={() => decide.mutate({ id: r.id, d: "dismissed" })}>Can't tell</Button>
            </div>
          ) : (
            <>
              <div>Now: <b>{show(r, r.current_value)}</b></div>
              <div>Other article: <b>{show(r, r.other_value)}</b>{r.other_source && <> from <a className="underline" target="_blank" rel="noreferrer" href={r.other_source}>{host(r.other_source)}</a></>}</div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" className="min-h-10" disabled={busy} onClick={() => decide.mutate({ id: r.id, d: "kept" })}>Keep</Button>
                <Button size="sm" variant="outline" className="min-h-10" disabled={busy} onClick={() => decide.mutate({ id: r.id, d: "replaced" })}>Use the other</Button>
                <Button size="sm" variant="ghost" className="min-h-10" disabled={busy} onClick={() => decide.mutate({ id: r.id, d: "dismissed" })}>Dismiss</Button>
              </div>
            </>
          )}
        </div>
      ))}
      {(page > 0 || rows.length === 20) && (
        <div className="flex gap-2">
          <Button size="sm" variant="outline" className="min-h-10" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
          <Button size="sm" variant="outline" className="min-h-10" disabled={rows.length < 20} onClick={() => setPage(page + 1)}>Next</Button>
        </div>
      )}
    </Card>
  );
}

function AccuracyCheck({ accuracy }: { accuracy: Record<string, { checked: number; correct: number }> }) {
  const qc = useQueryClient();
  const [rounds, setRounds] = useState<SampleRound[] | null>(null);
  const [marks, setMarks] = useState<Record<string, Record<string, boolean>>>({});
  const load = useMutation({ mutationFn: () => dataQuality.sample(5), onSuccess: (r) => { setRounds(r); setMarks({}); }, onError: (e: Error) => toast.error(e.message) });
  const save = useMutation({
    mutationFn: async (r: SampleRound) => {
      const m = marks[r.id] ?? {};
      return dataQuality.mark(r.id, Object.fromEntries(CHECK_FIELDS.map((f) => [f.key, m[f.key] !== false])));
    },
    onSuccess: (_n, r) => {
      setRounds((x) => (x ?? []).filter((y) => y.id !== r.id));
      qc.invalidateQueries({ queryKey: ["admin-data-quality"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const toggle = (id: string, f: string) => setMarks((m) => ({ ...m, [id]: { ...(m[id] ?? {}), [f]: (m[id]?.[f] ?? true) ? false : true } }));
  const checked = Object.values(accuracy).reduce((a, x) => a + x.checked, 0);

  return (
    <Card className="p-4 space-y-3">
      <h2 className="font-semibold">Accuracy check</h2>
      <p className="text-sm text-muted-foreground">
        Open the source, then untick anything we got wrong. Target: 95% right per field, 50 rounds a week.
      </p>
      {checked > 0 && (
        <div className="flex flex-wrap gap-2 text-xs">
          {CHECK_FIELDS.map((f) => accuracy[f.key] && (
            <span key={f.key} className="rounded-full border px-2 py-1">{f.label}: {pct(accuracy[f.key].correct, accuracy[f.key].checked)} of {accuracy[f.key].checked}</span>
          ))}
        </div>
      )}
      <Button size="sm" variant="outline" className="min-h-10" disabled={load.isPending} onClick={() => load.mutate()}>
        {load.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : rounds?.length ? "Load 5 other rounds" : "Check 5 random rounds"}
      </Button>
      {rounds?.map((r) => (
        <div key={r.id} className="rounded-lg border p-3 space-y-2 text-sm">
          <a className="underline inline-flex items-center gap-1 min-h-10" target="_blank" rel="noreferrer" href={r.source_url}>
            {r.company} — open the source ({host(r.source_url)}) <ExternalLink className="h-3 w-3" />
          </a>
          <div className="text-muted-foreground">
            {usd(r.amount_usd)}{r.amount_original && r.currency && r.currency !== "USD" ? ` (${r.amount_original.toLocaleString()} ${r.currency})` : ""}
            {" · "}{r.stage ?? "round not stated"} · {r.date_announced ?? "no date"}
          </div>
          <div className="text-muted-foreground">
            {r.investors.map((i) => `${i.name}${i.role === "lead" ? (i.shared_lead ? " (co-lead)" : " (lead)") : i.role !== "participant" ? ` (${i.role.replace("_", " ")})` : ""}`).join(", ") || "no investors"}
          </div>
          <div className="flex flex-wrap gap-2">
            {CHECK_FIELDS.map((f) => {
              const ok = marks[r.id]?.[f.key] ?? true;
              return (
                <button key={f.key} type="button" onClick={() => toggle(r.id, f.key)} aria-pressed={ok}
                  className={cn("min-h-10 rounded-full border px-3 text-sm", ok ? "bg-emerald-50 border-emerald-300" : "bg-red-50 border-red-300 line-through")}>
                  {f.label}
                </button>
              );
            })}
          </div>
          <Button size="sm" className="min-h-10" disabled={save.isPending} onClick={() => save.mutate(r)}>Save check</Button>
        </div>
      ))}
    </Card>
  );
}

// ── Data before charts: how close each Market chart is to its bar ──────────────
// (docs/MARKET_VISUAL_PLAN.md §5). Last 24 months, startup rounds; Pulse shows a chart
// once its share passes the bar. Re-reads run hourly, investor types every 20 minutes.
function FillCard({ busy, onTypes }: { busy: boolean; onTypes: () => void }) {
  const { data: s } = useQuery({ queryKey: ["market-fill"], queryFn: pulseApi.fill, staleTime: 60_000 });
  if (!s) return null;
  const rows: { label: string; part: number; whole: number; bar: number; note: string }[] = [
    { label: "Read again by the new reader", part: s.read_v2, whole: s.rounds, bar: BARS.stage, note: `${s.rereads_left.toLocaleString()} old articles left in the queue` },
    { label: "Stage stated", part: s.stage, whole: s.rounds, bar: BARS.stage, note: "Stage chart: 80% stated, or 80% read again (the rest shown as Not stated)" },
    { label: "Stage stated or estimated from size", part: s.stage + (s.stage_est ?? 0), whole: s.rounds, bar: BARS.stage, note: `${(s.stage_est ?? 0).toLocaleString()} estimates (amount bands, never earlier than the company's last stated stage); refreshed hourly` },
    { label: "Instrument stated", part: s.instrument, whole: s.rounds, bar: BARS.instrument, note: "Instrument and debt-against-equity charts" },
    { label: "Lead's home country known", part: s.lead_based ?? 0, whole: s.lead_slots ?? 0, bar: BARS.lead, note: "Africa-or-abroad charts; the investor job asks for the head office, recent leads first" },
    { label: "Investors typed (per round)", part: s.investor_typed, whole: s.investor_slots, bar: 0.8, note: `${s.types_left.toLocaleString()} investors not yet asked for their type or home country` },
  ];
  return (
    <Card className="p-4 space-y-3" data-testid="fill-status">
      <h2 className="font-semibold">Data for the Market charts</h2>
      <p className="text-sm text-muted-foreground">Last 24 months, {s.rounds.toLocaleString()} startup rounds. A chart appears in Market › Pulse when its bar is passed.</p>
      <ul className="space-y-3">
        {rows.map((r) => {
          const share = r.whole ? r.part / r.whole : 0;
          return (
            <li key={r.label} className="space-y-1">
              <div className="flex justify-between text-sm gap-2">
                <span>{r.label}</span>
                <span className={cn("tabular-nums", share >= r.bar ? "text-emerald-700 dark:text-emerald-400 font-medium" : "text-muted-foreground")}>
                  {pct(r.part, r.whole)} · bar {Math.round(r.bar * 100)}%{share >= r.bar ? " · passed" : ""}
                </span>
              </div>
              <div className="h-2 rounded-full bg-muted overflow-hidden"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, share * 100)}%` }} /></div>
              <p className="text-xs text-muted-foreground">{r.note}</p>
            </li>
          );
        })}
      </ul>
      <Button size="sm" variant="outline" className="min-h-10" disabled={busy} onClick={onTypes}>Ask about 20 investors now</Button>
    </Card>
  );
}

// ── Company profiles: how many funded companies have each field ──────────────
type CompanyFill = Record<"companies" | "read" | "what_it_does" | "website" | "founded" | "country" | "business_model" | "customers" | "founders", number>;
function CompanyFillCard({ busy, onRead }: { busy: boolean; onRead: () => void }) {
  const { data: s } = useQuery({
    queryKey: ["company-fill"], staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_company_fill" as never);
      if (error) throw new Error(error.message);
      return data as unknown as CompanyFill;
    },
  });
  if (!s) return null;
  const rows: [string, number][] = [["Read (articles and website)", s.read], ["What it does", s.what_it_does], ["Website", s.website], ["Head office country", s.country],
    ["Founded year", s.founded], ["Business model", s.business_model], ["Customers", s.customers], ["Founders", s.founders]];
  return (
    <Card className="p-4 space-y-3" data-testid="company-fill">
      <h2 className="font-semibold">Company profiles</h2>
      <p className="text-sm text-muted-foreground">{s.companies.toLocaleString()} companies with a round. Read 8 at a time every 20 minutes; a fact is kept only with the words it came from.</p>
      <ul className="space-y-2">
        {rows.map(([label, n]) => (
          <li key={label} className="space-y-1">
            <div className="flex justify-between text-sm gap-2"><span>{label}</span><span className="tabular-nums text-muted-foreground">{pct(n, s.companies)} ({n.toLocaleString()})</span></div>
            <div className="h-2 rounded-full bg-muted overflow-hidden"><div className="h-full rounded-full bg-primary" style={{ width: `${s.companies ? Math.min(100, (n / s.companies) * 100) : 0}%` }} /></div>
          </li>
        ))}
      </ul>
      <Button size="sm" variant="outline" className="min-h-10" disabled={busy} onClick={onRead}>Read 8 companies now</Button>
    </Card>
  );
}
