// ── Admin › Data quality: the Market Explorer's checks (docs/MARKET_EXPLORER_PLAN.md) ──
// Scope of every round (startup / exit / out of scope) and the model's progress through
// them; the recall test (rounds the trackers named publicly, found or not); every
// tracker's yearly number next to ours counted the same way; a link to read now; and
// whether people use Market at all (validation). Data: lib/data-quality.ts.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ExternalLink, Loader2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { newsSources } from "@/lib/news-sources";
import {
  dataQuality, parseRecallPaste, pct, RECALL_TARGET, RULE_LABEL, usdNumber,
  type Benchmark, type BenchmarkRule, type RecallMiss, type AdminQuestion,
} from "@/lib/data-quality";
import { paramsWithFilters, filtersFromParams, describe } from "@/lib/market-explorer";

export const usdShort = (n: number | null | undefined) =>
  n == null ? "–" : n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}K` : `$${Math.round(n)}`;

export function AdminMarketData() {
  return (
    <div className="space-y-6">
      <ValidationCard />
      <QuestionsCard />
      <RecallCard />
      <BenchmarksCard />
      <ReadArticleCard />
    </div>
  );
}

// ── Questions people asked (answered by hand; the answer is emailed) ─────────
function QuestionRow({ q }: { q: AdminQuestion }) {
  const qc = useQueryClient();
  const [answer, setAnswer] = useState(q.answer ?? "");
  const [link, setLink] = useState(q.answer_link ?? "");
  const done = () => qc.invalidateQueries({ queryKey: ["admin-market-questions"] });
  const send = useMutation({ mutationFn: () => dataQuality.answer(q.id, answer, link), onSuccess: () => { done(); toast.success("Answered. They get it by email within the hour."); }, onError: (e) => toast.error(e.message) });
  const close = useMutation({ mutationFn: () => dataQuality.closeQuestion(q.id), onSuccess: done, onError: (e) => toast.error(e.message) });
  // The explorer view they were on, as a link (filters are already cleaned by the server).
  const f = q.filters ? filtersFromParams(paramsWithFilters(new URLSearchParams(), q.filters as never)) : null;
  const view = f && Object.keys(f).length ? `/market-intelligence?${paramsWithFilters(new URLSearchParams({ tab: "deals" }), f).toString()}` : null;
  return (
    <li className="py-3 space-y-2 text-sm">
      <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
        <span>{q.created_at.slice(0, 10)}</span><span>{q.name || "No name"}</span>{q.roles && <span>· {q.roles}</span>}
        {view && <a href={view} target="_blank" rel="noopener noreferrer" className="underline">their view: {describe(f!)}</a>}
      </div>
      <p className="font-medium">{q.question}</p>
      {q.why && <p className="text-muted-foreground">For: {q.why}</p>}
      {q.status === "open" ? (
        <div className="space-y-2">
          <Textarea value={answer} onChange={(e) => setAnswer(e.target.value)} rows={4} maxLength={8000} placeholder="The answer, with numbers and where they come from" />
          <Input value={link} onChange={(e) => setLink(e.target.value)} className="h-10" placeholder="Link to the rounds (optional): /market-intelligence?tab=deals&… or https://…" />
          <div className="flex gap-2">
            <Button className="h-10" disabled={answer.trim().length < 10 || send.isPending} onClick={() => send.mutate()}>Send answer</Button>
            <Button variant="ghost" className="h-10" disabled={close.isPending} onClick={() => close.mutate()}>Close without answer</Button>
          </div>
        </div>
      ) : (
        <div className="rounded-md bg-muted/50 p-2 whitespace-pre-wrap">{q.answer ?? "Closed"}
          {q.useful !== null && <p className="mt-1 text-xs">Helpful: {q.useful ? "yes" : "no"} · would pay: {q.would_pay ?? "–"}{q.feedback ? ` · “${q.feedback}”` : ""}</p>}
        </div>
      )}
    </li>
  );
}

function QuestionsCard() {
  const [status, setStatus] = useState<"open" | "answered" | "all">("open");
  const { data } = useQuery({ queryKey: ["admin-market-questions", status], queryFn: () => dataQuality.questions(status) });
  const c = data?.counts;
  return (
    <Card className="p-4 space-y-3" data-testid="admin-market-questions">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-lg">Questions people asked</h2>
        <select className="h-10 rounded-md border bg-background px-2 text-sm" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Which questions">
          <option value="open">Waiting ({c?.open ?? "…"})</option><option value="answered">Answered ({c?.answered ?? "…"})</option><option value="all">All</option>
        </select>
      </div>
      {c && <p className="text-sm text-muted-foreground">Helpful: {c.useful} · would pay: {c.would_pay_yes} yes, {c.would_pay_maybe} maybe. This is the price signal: answer each within two working days.</p>}
      {data && data.rows.length === 0 && <p className="text-sm text-muted-foreground">Nothing here.</p>}
      <ul className="divide-y">{data?.rows.map((q) => <QuestionRow key={q.id} q={q} />)}</ul>
    </Card>
  );
}

// ── Is anyone using it? ──────────────────────────────────────────────────────
function ValidationCard() {
  const qc = useQueryClient();
  const { data: v } = useQuery({ queryKey: ["admin-market-validation"], queryFn: dataQuality.validation });
  const run = useMutation({
    mutationFn: newsSources.run,
    onSuccess: (r, action) => {
      toast.success(action === "scope"
        ? `Scope checked for ${r.answered ?? 0} rounds: ${r.set ?? 0} set, ${r.review ?? 0} to review, ${r.left ?? 0} left.`
        : `Read ${r.articles ?? 0} queued articles: ${r.deals ?? 0} rounds.`);
      qc.invalidateQueries({ queryKey: ["admin-market-validation"] });
      qc.invalidateQueries({ queryKey: ["admin-deal-review"] });
      qc.invalidateQueries({ queryKey: ["admin-recall"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!v) return null;
  const tiles: [string, string | number][] = [
    ["Used Market, last 7 days", v.explorers_7d], ["Used Market, last 28 days", v.explorers_28d],
    ["Came back in a 2nd week", v.returning_28d], ["Saved searches", `${v.searches} by ${v.searchers}`],
    ["Exported (28 days)", `${v.exporters_28d} people, ${v.export_rows_28d.toLocaleString()} rows`],
    ["Questions asked / answered", `${v.questions.asked} / ${v.questions.answered}`],
    ["Answers rated useful", v.questions.useful], ["Would pay: yes / maybe", `${v.questions.would_pay_yes} / ${v.questions.would_pay_maybe}`],
    ["Funds adding / confirming rounds", `${v.funds_contributing} / ${v.funds_confirming}`],
  ];
  return (
    <Card className="p-4 space-y-3">
      <h2 className="font-semibold">Is Market worth paying for? (while it is free)</h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {tiles.map(([label, value]) => (
          <div key={label} className="rounded-lg border p-3">
            <div className="text-lg font-semibold">{value}</div>
            <div className="text-xs text-muted-foreground">{label}</div>
          </div>
        ))}
      </div>
      {Object.keys(v.by_role_28d).length > 0 && (
        <p className="text-sm text-muted-foreground">By role (28 days): {Object.entries(v.by_role_28d).map(([r, n]) => `${r} ${n}`).join(" · ")}</p>
      )}
      <h3 className="font-medium pt-2">Scope of published rounds</h3>
      <p className="text-sm text-muted-foreground">
        {v.scope.startup.toLocaleString()} startup rounds · {v.scope.exit.toLocaleString()} exits · {v.scope.out_of_scope.toLocaleString()} out of scope (hidden)
        · {v.scope.unchecked.toLocaleString()} not yet checked by the model (it checks 30 an hour).
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" className="min-h-10" disabled={run.isPending} onClick={() => run.mutate("scope")}>
          {run.isPending && run.variables === "scope" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Check 20 rounds' scope now"}
        </Button>
        <Button size="sm" variant="outline" className="min-h-10" disabled={run.isPending} onClick={() => run.mutate("queue")}>
          {run.isPending && run.variables === "queue" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Read queued articles now"}
        </Button>
      </div>
    </Card>
  );
}

// ── Recall test ──────────────────────────────────────────────────────────────
function RecallCard() {
  const qc = useQueryClient();
  const { data: r } = useQuery({ queryKey: ["admin-recall"], queryFn: dataQuality.recall });
  const [tracker, setTracker] = useState("");
  const [paste, setPaste] = useState("");
  const parsed = paste.trim() ? parseRecallPaste(paste, tracker.trim()) : null;
  const add = useMutation({
    mutationFn: () => dataQuality.recallAdd(parsed!.rows),
    onSuccess: (x) => {
      toast.success(`${x.added} rounds added${x.skipped ? `, ${x.skipped} skipped` : ""}. Misses with a link are queued to be read.`);
      setPaste("");
      qc.invalidateQueries({ queryKey: ["admin-recall"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: dataQuality.recallRemove,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-recall"] }),
    onError: (e: Error) => toast.error(e.message),
  });
  const [n, setN] = useState(20);
  return (
    <Card className="p-4 space-y-3" id="recall">
      <h2 className="font-semibold">Recall test</h2>
      <p className="text-sm text-muted-foreground">
        Rounds the trackers name in their public posts and reports, checked against ours: found, with the right amount (±15%) and lead.
        The target before selling is {Math.round(RECALL_TARGET * 100)}% found for the last two years. Every miss with a link is read by Deal radar within the hour.
      </p>
      {r && r.by_year.length > 0 && (
        <div className="space-y-2">
          {r.by_year.map((y) => {
            const share = y.checks ? y.found / y.checks : 0;
            return (
              <div key={y.year} className="grid grid-cols-[3rem_1fr_auto] items-center gap-2 text-sm">
                <span className="font-medium">{y.year}</span>
                <div className="h-3 rounded bg-muted overflow-hidden" aria-hidden>
                  <div className={cn("h-full", share >= RECALL_TARGET ? "bg-emerald-500" : "bg-amber-500")} style={{ width: `${Math.round(share * 100)}%` }} />
                </div>
                <span className="text-xs text-muted-foreground whitespace-nowrap">
                  {y.found}/{y.checks} found · amount {pct(y.amount_ok, y.amount_checked)} · lead {pct(y.lead_ok, y.lead_checked)}
                </span>
              </div>
            );
          })}
          <p className="text-xs text-muted-foreground">
            By tracker: {r.by_tracker.map((t) => `${t.tracker} ${t.found}/${t.checks}`).join(" · ")} · added in the last 28 days: {r.last_28_days.found}/{r.last_28_days.checks}
          </p>
        </div>
      )}
      <div className="space-y-2 rounded-lg border p-3">
        <div className="text-sm font-medium">Add rounds a tracker named</div>
        <Input className="min-h-10" placeholder="Tracker (e.g. Africa: The Big Deal, July 2026 newsletter)" value={tracker} onChange={(e) => setTracker(e.target.value)} />
        <Textarea rows={5} className="font-mono text-xs"
          placeholder={"One round a line, from a spreadsheet or comma separated:\ncompany, amount, stage, lead, date (YYYY-MM-DD or YYYY-MM), article link\nMX Pay, $2.5M, Seed, Fund One, 2026-07-14, https://…"}
          value={paste} onChange={(e) => setPaste(e.target.value)} />
        {parsed && <p className="text-xs text-muted-foreground">{parsed.rows.length} rounds read{parsed.bad ? `, ${parsed.bad} lines without a company or date` : ""}.</p>}
        <Button size="sm" className="min-h-10" disabled={!parsed?.rows.length || tracker.trim().length < 2 || add.isPending} onClick={() => add.mutate()}>
          {add.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Add and check"}
        </Button>
      </div>
      {r && r.misses.length > 0 && (
        <div className="space-y-2">
          <div className="text-sm font-medium">Misses and disagreements</div>
          {r.misses.slice(0, n).map((m) => <MissRow key={m.id} m={m} onRemove={() => remove.mutate(m.id)} />)}
          {r.misses.length > n && <Button size="sm" variant="outline" className="min-h-10" onClick={() => setN(n + 20)}>Show 20 more</Button>}
        </div>
      )}
    </Card>
  );
}

function MissRow({ m, onRemove }: { m: RecallMiss; onRemove: () => void }) {
  const what = !m.found ? "Not found" : [m.amount_ok === false && "amount differs", m.lead_ok === false && "lead differs"].filter(Boolean).join(", ");
  return (
    <div className="rounded-lg border p-3 text-sm flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <div className="font-medium">{m.company} <span className="text-muted-foreground font-normal">· {m.date} · {m.tracker}</span></div>
        <div className="text-muted-foreground">
          {[m.stage, m.amount_usd ? usdShort(m.amount_usd) : null, m.lead ? `lead ${m.lead}` : null].filter(Boolean).join(" · ")}
        </div>
        <div className={cn("text-xs", m.found ? "text-amber-700" : "text-red-700")}>
          {what}{m.url ? (m.read ? ` · article read: ${m.read}` : m.queued ? " · article queued to be read" : "") : " · no link to read"}
        </div>
      </div>
      <div className="flex gap-2 shrink-0">
        {m.url && <a className="inline-flex items-center gap-1 min-h-10 px-2 underline text-xs" href={m.url} target="_blank" rel="noreferrer">Article <ExternalLink className="h-3 w-3" /></a>}
        <Button size="sm" variant="ghost" className="min-h-10" onClick={onRemove}>Remove</Button>
      </div>
    </div>
  );
}

// ── Benchmarks ───────────────────────────────────────────────────────────────
export function BenchmarkTable({ rows }: { rows: Benchmark[] }) {
  return (
    <div className="space-y-2">
      {rows.map((b) => {
        const ours = b.ours;
        const share = ours && b.their_count ? Math.round((ours.count / b.their_count) * 100) : null;
        return (
          <div key={`${b.year}-${b.source}`} className="rounded-lg border p-3 text-sm space-y-1">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <a className="font-medium underline inline-flex items-center gap-1" href={b.url} target="_blank" rel="noreferrer">
                {b.source}, {b.year} <ExternalLink className="h-3 w-3" />
              </a>
              {share !== null && <span className={cn("text-xs font-semibold", share >= 80 ? "text-emerald-700" : "text-amber-700")}>we have {share}% of their count</span>}
            </div>
            <div className="text-xs text-muted-foreground">{b.definition}{b.note ? ` (${b.note})` : ""}</div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div><div className="text-xs text-muted-foreground">Theirs</div>{b.their_count ? `${b.their_count.toLocaleString()} ${b.their_unit}` : "count not published"} · {usdShort(b.their_usd)}</div>
              <div><div className="text-xs text-muted-foreground">Ours, counted the same way</div>{ours ? `${ours.count.toLocaleString()} ${ours.unit} · ${usdShort(ours.usd)}` : "–"}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function BenchmarksCard() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["admin-benchmarks"], queryFn: () => dataQuality.benchmarks() });
  const [year, setYear] = useState<number | "all">("all");
  const [f, setF] = useState({ year: String(new Date().getFullYear() - 1), source: "", startups: "", deals: "", usd: "", url: "", definition: "", rule: "" as BenchmarkRule | "", note: "" });
  const save = useMutation({
    mutationFn: () => dataQuality.setBenchmark({
      year: Number(f.year), source: f.source, url: f.url, definition: f.definition, note: f.note || null, rule: f.rule || null,
      startups: f.startups ? Number(f.startups) : null, deals: f.deals ? Number(f.deals) : null, usd: f.usd ? Number(usdNumber(f.usd)) : null,
    }),
    onSuccess: () => { toast.success("Saved"); qc.invalidateQueries({ queryKey: ["admin-benchmarks"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const rows = (data ?? []).filter((b) => year === "all" || b.year === year && b.year >= 2015);
  const years = [...new Set((data ?? []).map((b) => b.year))];
  return (
    <Card className="p-4 space-y-3">
      <h2 className="font-semibold">Trackers' numbers next to ours</h2>
      <p className="text-sm text-muted-foreground">
        Each tracker counts something different, so ours is counted under each one's definition. These are shown in public on the
        Africa funding page once recall reaches {Math.round(RECALL_TARGET * 100)}%.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={year === "all" ? "default" : "outline"} className="min-h-10" onClick={() => setYear("all")}>All years</Button>
        {years.slice(0, 8).map((y) => (
          <Button key={y} size="sm" variant={year === y ? "default" : "outline"} className="min-h-10" onClick={() => setYear(y)}>{y}</Button>
        ))}
      </div>
      <BenchmarkTable rows={rows.slice(0, 20)} />
      <details className="rounded-lg border p-3">
        <summary className="text-sm font-medium cursor-pointer min-h-10 flex items-center">Add or change a tracker's number</summary>
        <div className="grid sm:grid-cols-2 gap-2 pt-2">
          <Input className="min-h-10" placeholder="Year" inputMode="numeric" value={f.year} onChange={(e) => setF({ ...f, year: e.target.value })} />
          <Input className="min-h-10" placeholder="Tracker (e.g. Partech Africa)" value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} />
          <Input className="min-h-10" placeholder="Startups (if they count startups)" inputMode="numeric" value={f.startups} onChange={(e) => setF({ ...f, startups: e.target.value })} />
          <Input className="min-h-10" placeholder="Deals (if they count deals)" inputMode="numeric" value={f.deals} onChange={(e) => setF({ ...f, deals: e.target.value })} />
          <Input className="min-h-10" placeholder="Dollars, e.g. $3.2B" value={f.usd} onChange={(e) => setF({ ...f, usd: e.target.value })} />
          <Input className="min-h-10" placeholder="Link to the report" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} />
          <Textarea className="sm:col-span-2" rows={2} placeholder="What they count, in their words" value={f.definition} onChange={(e) => setF({ ...f, definition: e.target.value })} />
          <select className="min-h-10 rounded-md border bg-background px-2 text-sm" value={f.rule} onChange={(e) => setF({ ...f, rule: e.target.value as BenchmarkRule | "" })} aria-label="Count ours as">
            <option value="">Count ours as…</option>
            {(Object.keys(RULE_LABEL) as BenchmarkRule[]).map((k) => <option key={k} value={k}>{RULE_LABEL[k]}</option>)}
          </select>
          <Input className="min-h-10" placeholder="Note (optional)" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </div>
        <Button size="sm" className="min-h-10 mt-2" disabled={save.isPending} onClick={() => save.mutate()}>Save</Button>
      </details>
    </Card>
  );
}

// ── Read an article now ──────────────────────────────────────────────────────
function ReadArticleCard() {
  const [url, setUrl] = useState("");
  const add = useMutation({
    mutationFn: () => dataQuality.readArticle(url),
    onSuccess: () => { toast.success("Queued. Deal radar reads it within the hour, or press “Read queued articles now”."); setUrl(""); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Card className="p-4 space-y-2">
      <h2 className="font-semibold">A round we don't have?</h2>
      <p className="text-sm text-muted-foreground">Paste the article's link. Deal radar reads it like any other: facts only with the article's own words.</p>
      <div className="flex gap-2">
        <Input className="min-h-10" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
        <Button className="min-h-10" disabled={!/^https?:\/\/\S+\.\S+/.test(url.trim()) || add.isPending} onClick={() => add.mutate()}>Read it</Button>
      </div>
    </Card>
  );
}
