// ── Investor Home › Rounds that fit your thesis ──────────────────────────────
// New startup rounds (last 30 days) in the investor's sectors, places and stages, best fits
// first, each with why it fits and whether a lead is named; companies whose latest round
// was 12–24 months ago (timing only, from our records); and the thesis alert (daily, weekly
// or off). Numbers and reasons come from investor_fits (lib/investor-fits.ts).
import { useState } from "react";
import { Link } from "react-router-dom";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Bell, Clock, Loader2 } from "@/components/icons";
import { stageText, usd } from "@/lib/market-explorer";
import { countryName } from "@/lib/investor-agent";
import { companyHref } from "@/lib/profile-links";
import { fitChips, fitsApi, gapLine, thesisLine, type AlertFrequency, type FitRound, type RaisedBefore } from "@/lib/investor-fits";

const roundHref = (id: string) => `/market-intelligence?tab=deals&round=${encodeURIComponent(id)}`;
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function ThesisFits({ onEdit }: { onEdit: () => void }) {
  const [page, setPage] = useState(0);
  const qc = useQueryClient();
  const { data: f, isLoading, isError } = useQuery({
    queryKey: ["investor-fits", page], queryFn: () => fitsApi.get(page), staleTime: 5 * 60_000, placeholderData: keepPreviousData,
  });
  const alert = useMutation({
    mutationFn: (v: AlertFrequency | "off") => fitsApi.setAlert(v),
    onSuccess: (v) => {
      qc.invalidateQueries({ queryKey: ["investor-fits"] });
      toast.success(v ? `We'll email new rounds that fit, ${v === "daily" ? "each morning" : "once a week"}` : "Thesis alert switched off");
    },
    onError: (e) => toast.error(e instanceof Error && !/PGRST|violates|JWT/.test(e.message) ? e.message : "That didn't work. Try again."),
  });

  return (
    <section id="fits" className="space-y-3 scroll-mt-20" aria-labelledby="fits-h" data-testid="thesis-fits">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <h2 id="fits-h" className="text-lg font-semibold">Rounds that fit your thesis</h2>
          <p className="text-sm text-muted-foreground">{f?.has_thesis ? `${thesisLine(f.thesis)} · last 30 days` : "New rounds in your sectors, places and stages, with why each fits."}</p>
        </div>
        {f?.has_thesis && <AlertSwitch value={f.alert ?? null} busy={alert.isPending} onChange={(v) => alert.mutate(v)} />}
      </div>

      {isLoading && <Card className="p-6 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Loading" /></Card>}
      {isError && <Card className="p-4 text-sm text-muted-foreground">We couldn't load rounds for your thesis. Refresh to try again.</Card>}

      {f && !f.has_thesis && (
        <Card className="p-4 space-y-2">
          <p className="text-sm">Add at least one sector or place to your thesis and we'll list the new rounds that fit it, and email them to you if you like.</p>
          <button type="button" onClick={onEdit} className="min-h-10 text-sm font-medium text-primary hover:underline">Set your thesis</button>
        </Card>
      )}

      {f?.has_thesis && (
        <>
          <Card className="p-0 overflow-hidden">
            <p className="px-4 pt-3 pb-2 text-sm text-muted-foreground" data-testid="fits-summary">
              {f.total ? <><strong className="text-foreground">{f.total}</strong> {f.total === 1 ? "round" : "rounds"} in 30 days{f.this_week ? ` (${f.this_week} this week)` : ""} · <strong className="text-foreground">{f.no_lead}</strong> with no lead named</> : "No new rounds in your thesis in the last 30 days."}
            </p>
            {!!f.rounds?.length && (
              <ul className="divide-y">
                {f.rounds.map((r) => <FitRow key={r.id} r={r} />)}
              </ul>
            )}
            {(f.total ?? 0) > 20 && (
              <div className="flex items-center justify-between gap-2 px-4 py-2 border-t text-sm">
                <button type="button" className="min-h-10 px-2 font-medium text-primary disabled:text-muted-foreground" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</button>
                <span className="text-muted-foreground">{page * 20 + 1}–{Math.min((page + 1) * 20, f.total ?? 0)} of {f.total}</span>
                <button type="button" className="min-h-10 px-2 font-medium text-primary disabled:text-muted-foreground" disabled={(page + 1) * 20 >= (f.total ?? 0)} onClick={() => setPage((p) => p + 1)}>Next</button>
              </div>
            )}
          </Card>
          <RaisedBeforeCard rows={f.raised_before ?? []} total={f.raised_before_total ?? 0} gap={gapLine(f.gap)} />
        </>
      )}
    </section>
  );
}

function AlertSwitch({ value, busy, onChange }: { value: AlertFrequency | null; busy: boolean; onChange: (v: AlertFrequency | "off") => void }) {
  const opts: { v: AlertFrequency | "off"; label: string }[] = [{ v: "daily", label: "Daily" }, { v: "weekly", label: "Weekly" }, { v: "off", label: "Off" }];
  const current = value ?? "off";
  return (
    <div className="flex items-center gap-2" role="group" aria-label="Email me new rounds that fit">
      <span className="inline-flex items-center gap-1 text-sm text-muted-foreground"><Bell className="h-4 w-4" aria-hidden /> Email me</span>
      <div className="inline-flex rounded-full border p-0.5">
        {opts.map((o) => (
          <button key={o.v} type="button" disabled={busy} aria-pressed={current === o.v} onClick={() => current !== o.v && onChange(o.v)}
            className={`min-h-10 min-w-14 px-3 rounded-full text-sm font-medium ${current === o.v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function FitRow({ r }: { r: FitRound }) {
  return (
    <li>
      <Link to={roundHref(r.id)} className="block px-4 py-3 hover:bg-muted min-h-11" data-testid="fit-row">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <span className="font-medium">{r.company}</span>
          <span className="text-sm tabular-nums text-muted-foreground">{usd(r.amount_usd)} · {day(r.date)}</span>
        </div>
        <p className="text-sm text-muted-foreground mt-0.5">{r.leads ? `Led by ${r.leads}` : "No lead named in the article"}</p>
        <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Why it fits">
          {fitChips(r.fit).map((c) => (
            <li key={c.text} className={`text-xs rounded-full px-2 py-0.5 border ${c.flag ? "border-amber-600/40 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100 font-medium" : "bg-muted/50 text-foreground"}`}>{c.text}</li>
          ))}
        </ul>
      </Link>
    </li>
  );
}

function RaisedBeforeCard({ rows, total, gap }: { rows: RaisedBefore[]; total: number; gap: string | null }) {
  return (
    <Card className="p-0 overflow-hidden" data-testid="raised-before">
      <div className="px-4 pt-3 pb-2">
        <h3 className="font-medium inline-flex items-center gap-1.5"><Clock className="h-4 w-4 text-muted-foreground" aria-hidden /> Last raised 12–24 months ago</h3>
        <p className="text-sm text-muted-foreground mt-0.5">
          Companies in your thesis whose latest round in our records was 12–24 months ago, a stage before yours or at it. Timing only: we don't know that they are raising.
          {gap ? ` ${gap}` : ""}
        </p>
      </div>
      {rows.length ? (
        <ul className="divide-y">
          {rows.map((r) => (
            <li key={r.id}>
              <Link to={companyHref(r.slug)} className="block px-4 py-3 hover:bg-muted min-h-11">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="font-medium">{r.company}</span>
                  <span className="text-sm tabular-nums text-muted-foreground">{r.months} months ago</span>
                </div>
                <p className="text-sm text-muted-foreground mt-0.5">
                  {[stageText(r) ?? "Stage not stated", usd(r.amount_usd), day(r.date), r.country ? countryName(r.country) : null, r.leads ? `led by ${r.leads}` : null].filter(Boolean).join(" · ")}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="px-4 pb-3 text-sm text-muted-foreground">None in our records yet.</p>}
      {total > rows.length && <p className="px-4 py-2 border-t text-sm text-muted-foreground">Showing the {rows.length} best fits of {total}.</p>}
    </Card>
  );
}
