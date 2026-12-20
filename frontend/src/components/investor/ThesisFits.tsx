// ── Investor Home › Rounds that fit your thesis ──────────────────────────────
// New startup rounds (last 30 days) in the investor's sectors, places and stages, best fits
// first, each with why it fits and whether a lead is named; companies whose latest round
// was 12–24 months ago (timing only, from our records); and the thesis alert (daily, weekly
// or off). Numbers and reasons come from investor_fits (lib/investor-fits.ts).
// By kind of investor (kindSections): angels and accelerators see small and early rounds
// first; DFIs see rounds DFIs joined and who sat next to them, and new funds; corporates see
// companies that match their strategic words first.
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Bell, Clock, ExternalLink, Landmark, Loader2, Seedling, Target } from "@/components/icons";
import { stageText, usd } from "@/lib/market-explorer";
import { countryName } from "@/lib/investor-agent";
import { companyHref, investorHref } from "@/lib/profile-links";
import { programmeLine, programmesApi } from "@/lib/programmes";
import { marksApi, visible } from "@/lib/company-marks";
import { RowActions, useMarks } from "./RowActions";
import {
  fitChips, fitsApi, gapLine, kindSections, thesisLine,
  type AlertFrequency, type DfiRounds, type EarlyRound, type FitRound, type FundClose, type RaisedBefore, type StrategicMatch,
} from "@/lib/investor-fits";

const roundHref = (id: string) => `/market-intelligence?tab=deals&round=${encodeURIComponent(id)}`;
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function ThesisFits({ onEdit }: { onEdit: () => void }) {
  const [page, setPage] = useState(0);
  const qc = useQueryClient();
  const { index: marks } = useMarks();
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

      {f?.has_thesis && kindSections(f.kind).map((k) => {
        if (k === "early" && f.early) return <EarlyCard key={k} rows={f.early} />;
        if (k === "picks") return <ProgrammePicks key={k} />;
        if (k === "dfi" && f.dfi_rounds) return <DfiCard key={k} d={f.dfi_rounds} />;
        if (k === "funds" && f.fund_closes) return <FundClosesCard key={k} rows={f.fund_closes} />;
        if (k === "strategic" && f.strategic) return <StrategicCard key={k} rows={f.strategic} />;
        if (k === "raised") return <RaisedBeforeCard key={k} rows={f.raised_before ?? []} total={f.raised_before_total ?? 0} gap={gapLine(f.gap)} />;
        if (k !== "rounds") return null;
        return (
          <Card key={k} className="p-0 overflow-hidden">
            <p className="px-4 pt-3 pb-2 text-sm text-muted-foreground" data-testid="fits-summary">
              {f.total ? <><strong className="text-foreground">{f.total}</strong> {f.total === 1 ? "round" : "rounds"} in 30 days{f.this_week ? ` (${f.this_week} this week)` : ""} · <strong className="text-foreground">{f.no_lead}</strong> where the article names no lead</> : "No new rounds in your thesis in the last 30 days."}
            </p>
            {!!f.rounds?.length && (
              <ul className="divide-y">
                {visible(f.rounds, marks).map((r) => <FitRow key={r.id} r={r} />)}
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
        );
      })}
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

function Chips({ why }: { why: FitRound["fit"] }) {
  return (
    <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Why it fits">
      {fitChips(why).map((c) => (
        <li key={c.text} className={`text-xs rounded-full px-2 py-0.5 border ${c.flag ? "border-amber-600/40 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100 font-medium" : "bg-muted/50 text-foreground"}`}>{c.text}</li>
      ))}
    </ul>
  );
}

function Head({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="px-4 pt-3 pb-2">
      <h3 className="font-medium inline-flex items-center gap-1.5">{icon} {title}</h3>
      <p className="text-sm text-muted-foreground mt-0.5">{children}</p>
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
        {r.one_liner && <p className="text-sm mt-0.5">{r.one_liner}</p>}
        <p className="text-sm text-muted-foreground mt-0.5">{r.leads ? `Led by ${r.leads}` : "The article names no lead"}</p>
        <Chips why={r.fit} />
      </Link>
      <RowActions slug={r.slug} company={r.company} path={roundHref(r.id)} />
    </li>
  );
}

function RaisedBeforeCard({ rows: all, total, gap }: { rows: RaisedBefore[]; total: number; gap: string | null }) {
  const { index: marks } = useMarks();
  const rows = visible(all, marks);
  // What happened since each company's last round: a programme picked it, a backer raised a new fund.
  const { data: signals } = useQuery({
    queryKey: ["investor-fits", "signals", rows.map((r) => r.slug).join(",")],
    queryFn: () => marksApi.signals(rows.map((r) => r.slug)), enabled: rows.length > 0, staleTime: 10 * 60_000,
  });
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
                {!!signals?.[r.slug]?.length && (
                  <ul className="mt-1 space-y-0.5" aria-label="Since its last round">
                    {signals[r.slug].slice(0, 3).map((g) => (
                      <li key={`${g.kind}-${g.date}-${g.text}`} className="text-sm text-foreground">Since then: {g.text} ({day(g.date)})</li>
                    ))}
                  </ul>
                )}
              </Link>
              <RowActions slug={r.slug} company={r.company} path={companyHref(r.slug)} />
            </li>
          ))}
        </ul>
      ) : <p className="px-4 pb-3 text-sm text-muted-foreground">None in our records yet.</p>}
      {total > rows.length && <p className="px-4 py-2 border-t text-sm text-muted-foreground">Showing the {rows.length} best fits of {total}.</p>}
    </Card>
  );
}

const names = (xs: { name: string }[] | null) => (xs ?? []).map((x) => x.name).join(", ");

function EarlyCard({ rows: all }: { rows: EarlyRound[] }) {
  const { index: marks } = useMarks();
  const rows = visible(all, marks);
  return (
    <Card className="p-0 overflow-hidden" data-testid="early-rounds">
      <Head icon={<Seedling className="h-4 w-4 text-muted-foreground" aria-hidden />} title="Small and early rounds">
        Last 90 days in your sectors and places: rounds of $1M or less, Pre-Seed rounds and grants, and companies founded in the last two years. The press covers few of these, so founders raising on VenturePrep are listed below too.
      </Head>
      {rows.length ? (
        <ul className="divide-y">
          {rows.map((r) => (
            <li key={r.id}>
              <Link to={companyHref(r.slug)} className="block px-4 py-3 hover:bg-muted min-h-11">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="font-medium">{r.company}</span>
                  <span className="text-sm tabular-nums text-muted-foreground">{usd(r.amount_usd)} · {day(r.date)}</span>
                </div>
                {r.one_liner && <p className="text-sm mt-0.5">{r.one_liner}</p>}
                {r.founded_year && <p className="text-sm text-muted-foreground mt-0.5">Founded {r.founded_year}</p>}
                <Chips why={r.fit} />
              </Link>
              <RowActions slug={r.slug} company={r.company} path={companyHref(r.slug)} />
            </li>
          ))}
        </ul>
      ) : <p className="px-4 pb-3 text-sm text-muted-foreground">None in our records in the last 90 days.</p>}
    </Card>
  );
}

function DfiCard({ d }: { d: DfiRounds }) {
  return (
    <Card className="p-0 overflow-hidden" data-testid="dfi-rounds">
      <Head icon={<Landmark className="h-4 w-4 text-muted-foreground" aria-hidden />} title="Rounds DFIs joined">
        {d.total
          ? `${d.total} ${d.total === 1 ? "round" : "rounds"} with a DFI in the last 12 months in your places · ${d.with_private} with private investors alongside · ${d.debt} debt.`
          : "No rounds with a DFI in your places in the last 12 months in our records."}
      </Head>
      {!!d.rows.length && (
        <ul className="divide-y">
          {d.rows.map((r) => (
            <li key={r.id} className="px-4 py-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <Link to={roundHref(r.id)} className="font-medium text-base hover:underline min-h-10 inline-flex items-center">{r.company}</Link>
                <span className="tabular-nums text-muted-foreground">{[usd(r.amount_usd), r.instrument && r.instrument !== "equity" ? r.instrument : null, day(r.date)].filter(Boolean).join(" · ")}</span>
              </div>
              <p className="text-muted-foreground">DFI: {names(r.dfis)}</p>
              <p className="text-muted-foreground">{r.private?.length ? `Private investors alongside: ${names(r.private)}` : "No private investor named alongside"}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function FundClosesCard({ rows }: { rows: FundClose[] }) {
  return (
    <Card className="p-0 overflow-hidden" data-testid="fund-closes">
      <Head icon={<Landmark className="h-4 w-4 text-muted-foreground" aria-hidden />} title="New funds">
        Funds announced in the last six months, from the news we read: managers you might back, or co-invest with.
      </Head>
      {rows.length ? (
        <ul className="divide-y">
          {rows.map((r, i) => (
            <li key={`${r.title}-${i}`} className="px-4 py-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                {r.slug
                  ? <Link to={investorHref(r.slug)} className="font-medium text-base hover:underline min-h-10 inline-flex items-center">{r.investor}</Link>
                  : <span className="font-medium text-base">{r.investor ?? "Fund"}</span>}
                <span className="tabular-nums text-muted-foreground">{[usd(r.amount_usd), r.date ? day(r.date) : null].filter(Boolean).join(" · ")}</span>
              </div>
              <p>{r.title}</p>
              {r.url && (
                <a href={r.url} target="_blank" rel="noopener noreferrer" className="min-h-10 inline-flex items-center gap-1 text-primary hover:underline">
                  Read the article <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                </a>
              )}
            </li>
          ))}
        </ul>
      ) : <p className="px-4 pb-3 text-sm text-muted-foreground">No new funds in our records in the last six months.</p>}
    </Card>
  );
}

function StrategicCard({ rows: all }: { rows: StrategicMatch[] }) {
  const { index: marks } = useMarks();
  const rows = visible(all, marks);
  return (
    <Card className="p-0 overflow-hidden" data-testid="strategic">
      <Head icon={<Target className="h-4 w-4 text-muted-foreground" aria-hidden />} title="Companies that match your words">
        Companies with a round in the last three years whose description mentions your words, newest round first. Matching words, not a judgement of fit.
      </Head>
      {rows.length ? (
        <ul className="divide-y">
          {rows.map((r) => (
            <li key={r.slug}>
              <Link to={companyHref(r.slug)} className="block px-4 py-3 hover:bg-muted min-h-11">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="font-medium">{r.company}</span>
                  <span className="text-sm tabular-nums text-muted-foreground">{[r.stage, usd(r.amount_usd), day(r.date)].filter(Boolean).join(" · ")}</span>
                </div>
                {r.one_liner && <p className="text-sm mt-0.5">{r.one_liner}</p>}
                <p className="text-sm text-muted-foreground mt-0.5">{[r.words?.length ? `mentions ${r.words.join(", ")}` : null, r.country ? countryName(r.country) : null].filter(Boolean).join(" · ")}</p>
              </Link>
              <RowActions slug={r.slug} company={r.company} path={companyHref(r.slug)} />
            </li>
          ))}
        </ul>
      ) : <p className="px-4 pb-3 text-sm text-muted-foreground">No company descriptions mention your words yet. We fill descriptions as we read each company's articles and website.</p>}
    </Card>
  );
}

function ProgrammePicks() {
  const [page, setPage] = useState(0);
  const { index: marks } = useMarks();
  const { data } = useQuery({ queryKey: ["investor-fits", "picks", page], queryFn: () => programmesApi.picks(page), staleTime: 5 * 60_000, placeholderData: keepPreviousData });
  if (!data) return null;
  return (
    <Card className="p-0 overflow-hidden" data-testid="programme-picks">
      <Head icon={<Seedling className="h-4 w-4 text-muted-foreground" aria-hidden />} title="Picked by programmes">
        {data.total
          ? `${data.total} ${data.total === 1 ? "startup" : "startups"} picked by ${data.programmes} ${data.programmes === 1 ? "programme" : "programmes"} (accelerators, competitions, grants) in the last six months, in your places and sectors. Most have no reported round yet.`
          : "Startups picked by accelerators, competitions and grant programmes in your places and sectors show here. None in the last six months yet: we've just started reading these announcements."}
      </Head>
      {!!data.rows.length && (
        <ul className="divide-y">
          {visible(data.rows, marks).map((r) => (
            <li key={`${r.slug}-${r.url}`}>
              <Link to={companyHref(r.slug)} className="block px-4 py-3 hover:bg-muted min-h-11">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="font-medium">{r.name}</span>
                  <span className="text-sm tabular-nums text-muted-foreground">{day(r.dt)}</span>
                </div>
                {r.one_liner && <p className="text-sm mt-0.5">{r.one_liner}</p>}
                <p className="text-sm text-muted-foreground mt-0.5">
                  {[programmeLine(r, usd), r.hq_country ? countryName(r.hq_country) : null, r.sector, r.has_round ? "has a reported round" : null].filter(Boolean).join(" · ")}
                </p>
              </Link>
              <RowActions slug={r.slug} company={r.name} path={companyHref(r.slug)} />
            </li>
          ))}
        </ul>
      )}
      {data.total > 20 && (
        <div className="flex items-center justify-between gap-2 px-4 py-2 border-t text-sm">
          <button type="button" className="min-h-10 px-2 font-medium text-primary disabled:text-muted-foreground" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</button>
          <span className="text-muted-foreground">{page * 20 + 1}–{Math.min((page + 1) * 20, data.total)} of {data.total}</span>
          <button type="button" className="min-h-10 px-2 font-medium text-primary disabled:text-muted-foreground" disabled={(page + 1) * 20 >= data.total} onClick={() => setPage((p) => p + 1)}>Next</button>
        </div>
      )}
    </Card>
  );
}
