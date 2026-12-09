import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  TrendingUp, TrendingDown, Users, Hourglass, Layers, Landmark, MapPin, Handshake, ChartLineUp,
  Banknote, UserCheck, Share2, PenLine, Compass, Info,
} from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { apiClient } from "@/lib/api-client";
import { useAuthStore } from "@/stores/auth-store";
import { investorHref } from "@/lib/profile-links";
import { describeChange, STAGE_BUCKETS, type RoleSignals, type RoundSize } from "@/lib/market-signals";
import { MarketIntelFilters } from "@/components/market-intel/MarketIntelFilters";

// ── Market Signals by role ────────────────────────────────────────────────────
// The first tab of Market Intelligence. Opens on the signed-in person's own role
// (founder / advisor / investor) and lets anyone switch with "View as". Every
// number comes from lib/market-signals.ts over the deals we track.

export type SignalRole = "founder" | "advisor" | "investor";
const ROLES: { value: SignalRole; label: string }[] = [
  { value: "founder", label: "Founder" },
  { value: "advisor", label: "Advisor" },
  { value: "investor", label: "Investor" },
];

type Response = RoleSignals & {
  scope: RoleSignals["scope"] & { country_name: string | null };
  investor: RoleSignals["investor"] & { ready_founders: { sector: string; stage: string; founders: number }[] | null };
};

export const ARTICLE_DRAFT_KEY = "vp-article-draft";

function usd(n: number): string {
  if (!n) return "$0";
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `$${Math.round(n / 1_000)}K`;
  return `$${n}`;
}

function ChangePill({ pct, prev }: { pct: number | null; prev: number }) {
  const text = describeChange(pct, prev);
  const up = pct != null && pct > 0, down = pct != null && pct < 0;
  return (
    <span className={cn(
      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
      up ? "bg-accent/15 text-accent-foreground dark:text-accent" : down ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground",
    )}>
      {up ? <TrendingUp className="h-3 w-3" /> : down ? <TrendingDown className="h-3 w-3" /> : null}{text}
    </span>
  );
}

/** One signal: title, plain-words "why it matters", body, and a share action. */
function SignalCard({ icon: Icon, title, why, share, children, role, className }: {
  icon: React.ElementType; title: string; why: string; share: string; children: React.ReactNode; role: SignalRole; className?: string;
}) {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const shareIt = async () => {
    const text = `${title}\n${share}\n\nFrom VenturePrep Market Signals`;
    const url = `${window.location.origin}/market-intelligence`;
    try {
      if (navigator.share) { await navigator.share({ title, text, url }); return; }
      await navigator.clipboard.writeText(`${text}\n${url}`);
      toast.success("Copied. Paste it to a founder, a group or an email.");
    } catch { /* user closed the share sheet */ }
  };
  const writeAbout = () => {
    sessionStorage.setItem(ARTICLE_DRAFT_KEY, JSON.stringify({ title, body: `${share}\n\n` }));
    navigate("/advisor/panel?tab=insights");
  };
  return (
    <Card className={cn("p-4 sm:p-5 flex flex-col gap-3 min-w-0", className)}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-semibold text-sm flex items-center gap-2"><Icon className="h-4 w-4 text-accent shrink-0" /> {title}</h3>
          <p className="text-xs text-muted-foreground mt-1 leading-snug">{why}</p>
        </div>
        <div className="flex shrink-0 -mr-2 -mt-1">
          {role === "advisor" && user?.role === "advisor" && (
            <Button variant="ghost" size="icon" className="h-10 w-10" onClick={writeAbout} aria-label={`Write an article about: ${title}`} title="Write an article about this">
              <PenLine className="h-4 w-4" />
            </Button>
          )}
          <Button variant="ghost" size="icon" className="h-10 w-10" onClick={shareIt} aria-label={`Share: ${title}`} title="Share">
            <Share2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
      <div className="min-w-0">{children}</div>
    </Card>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="text-xs text-muted-foreground py-3">{children}</p>
);

function RoundSizeList({ rows }: { rows: RoundSize[] }) {
  if (!rows.length) return <Empty>Not enough deals with a disclosed amount yet (we need at least 3 per stage).</Empty>;
  const max = Math.max(...rows.map((r) => r.p75_usd));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.stage} className="text-xs">
          <div className="flex justify-between gap-2 mb-1">
            <span className="font-semibold">{r.stage}</span>
            <span className="text-muted-foreground text-right">typical {usd(r.p25_usd)}–{usd(r.p75_usd)} · {r.deals} deals</span>
          </div>
          <div className="relative h-2 rounded-full bg-muted">
            <div className="absolute h-2 rounded-full bg-accent/60" style={{ left: `${(r.p25_usd / max) * 100}%`, width: `${Math.max(2, ((r.p75_usd - r.p25_usd) / max) * 100)}%` }} />
            <div className="absolute h-3 w-0.5 -top-0.5 bg-foreground" style={{ left: `${(r.median_usd / max) * 100}%` }} title={`Median ${usd(r.median_usd)}`} />
          </div>
        </li>
      ))}
    </ul>
  );
}

// ── Founder ──────────────────────────────────────────────────────────────────
function FounderSignals({ d }: { d: Response }) {
  const f = d.founder;
  const where = [d.scope.sector, d.scope.country_name].filter(Boolean).join(" in ") || "the whole market";
  const m = f.your_market;
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <SignalCard role="founder" icon={Compass} title={`Your market: ${where}`} className="md:col-span-2"
        why="Is money moving into companies like yours? Last 12 months compared with the 12 before."
        share={`${where}: ${m.deals} deals and ${usd(m.amount_usd)} raised in the last 12 months (${describeChange(m.deals_change_pct, m.prev_deals)} on deals).`}>
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-[8px] bg-muted/50 p-3">
            <p className="text-[11px] text-muted-foreground">Deals · 12 months</p>
            <p className="text-2xl font-bold tabular-nums">{m.deals}</p>
            <ChangePill pct={m.deals_change_pct} prev={m.prev_deals} />
          </div>
          <div className="rounded-[8px] bg-muted/50 p-3">
            <p className="text-[11px] text-muted-foreground">Raised · 12 months</p>
            <p className="text-2xl font-bold tabular-nums">{usd(m.amount_usd)}</p>
            <ChangePill pct={m.amount_change_pct} prev={m.prev_amount_usd} />
          </div>
        </div>
        {d.scope.widened && (
          <p className="text-[11px] text-muted-foreground mt-2 flex items-center gap-1"><Info className="h-3 w-3" /> We had no deals for your exact sector and country, so this is the wider picture.</p>
        )}
      </SignalCard>

      <SignalCard role="founder" icon={Banknote} title="How much companies like yours raise"
        why="Typical round size by stage in your sector over the last 3 years. Use it to sanity-check your ask. The line is the middle deal."
        share={f.round_sizes.map((r) => `${r.stage}: typical ${usd(r.p25_usd)}–${usd(r.p75_usd)} (${r.deals} deals)`).join("\n") || "Not enough data yet."}>
        <RoundSizeList rows={f.round_sizes} />
      </SignalCard>

      <SignalCard role="founder" icon={Users} title="Who's writing cheques in your space"
        why="Investors with the most deals in your market in the last 6 months."
        share={f.active_investors.map((i) => `${i.name} (${i.deals})`).join(", ") || "No investor activity recorded yet."}>
        {f.active_investors.length ? (
          <ul className="divide-y">
            {f.active_investors.map((i) => (
              <li key={i.id}>
                <Link to={investorHref(i.slug || i.id)} className="flex items-center justify-between gap-2 min-h-[40px] text-sm hover:text-accent">
                  <span className="truncate">{i.name}</span>
                  <span className="text-xs text-muted-foreground shrink-0">{i.deals} deal{i.deals === 1 ? "" : "s"}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <Empty>No deals with named investors in your market in the last 6 months.</Empty>}
        <Link to="/investor-agent" className="mt-2 inline-flex items-center min-h-[40px] text-xs font-semibold text-accent-foreground dark:text-accent underline underline-offset-2">Find the investors who fit you best</Link>
      </SignalCard>

      <SignalCard role="founder" icon={ChartLineUp} title="Heating up and cooling down"
        why="Sectors with more (or fewer) deals in the last 6 months than in the 6 before."
        share={`Heating: ${f.heating.map((h) => h.sector).join(", ") || "none"}. Cooling: ${f.cooling.map((c) => c.sector).join(", ") || "none"}.`}>
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <p className="font-semibold mb-1.5 flex items-center gap-1"><TrendingUp className="h-3.5 w-3.5" /> Heating</p>
            {f.heating.length ? f.heating.map((h) => (
              <p key={h.sector} className="flex justify-between gap-1 py-1"><span className="truncate">{h.sector}</span><span className="tabular-nums text-muted-foreground">{h.prev_deals}→{h.deals}</span></p>
            )) : <Empty>Nothing clearly rising.</Empty>}
          </div>
          <div>
            <p className="font-semibold mb-1.5 flex items-center gap-1"><TrendingDown className="h-3.5 w-3.5" /> Cooling</p>
            {f.cooling.length ? f.cooling.map((c) => (
              <p key={c.sector} className="flex justify-between gap-1 py-1"><span className="truncate">{c.sector}</span><span className="tabular-nums text-muted-foreground">{c.prev_deals}→{c.deals}</span></p>
            )) : <Empty>Nothing clearly falling.</Empty>}
          </div>
        </div>
      </SignalCard>

      <SignalCard role="founder" icon={Hourglass} title="Time between rounds"
        why="How long companies we track took to go from one round to the next. Plan your runway around it."
        share={f.round_gaps.map((g) => `${g.from} → ${g.to}: about ${g.median_months} months (${g.companies} companies)`).join("\n") || "Not enough data yet."}>
        {f.round_gaps.length ? (
          <ul className="space-y-1.5 text-sm">
            {f.round_gaps.map((g) => (
              <li key={`${g.from}-${g.to}`} className="flex justify-between gap-2">
                <span>{g.from} → {g.to}</span>
                <span className="text-muted-foreground text-xs tabular-nums">~{g.median_months} months · {g.companies} cos</span>
              </li>
            ))}
          </ul>
        ) : <Empty>We don't have enough companies with two dated rounds yet (at least 3 per step). This fills in as we track more rounds.</Empty>}
      </SignalCard>
    </div>
  );
}

// ── Advisor ──────────────────────────────────────────────────────────────────
const BUCKET_COLORS: Record<string, string> = {
  "Pre-Seed & Seed": "bg-accent",
  "Series A": "bg-accent/55",
  "Series B and later": "bg-foreground/70",
  "Debt, grants & other": "bg-foreground/35",
  "Undisclosed": "bg-muted-foreground/20",
};

function AdvisorSignals({ d }: { d: Response }) {
  const a = d.advisor;
  const stageNames = [...STAGE_BUCKETS];
  const color = (stage: string) => BUCKET_COLORS[stage] ?? "bg-muted";
  // Top 3 instruments by use, the rest folded into "Other" so the table fits a phone.
  const instTotals = new Map<string, number>();
  a.instrument_trend.forEach((p) => p.instruments.forEach((i) => instTotals.set(i.instrument, (instTotals.get(i.instrument) || 0) + i.deals)));
  const topInst = [...instTotals.entries()].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([k]) => k);
  const instruments = instTotals.size > 3 ? [...topInst, "Other"] : topInst;
  const instCount = (p: { instruments: { instrument: string; deals: number }[] }, i: string) =>
    i === "Other" ? p.instruments.filter((x) => !topInst.includes(x.instrument)).reduce((n, x) => n + x.deals, 0) : p.instruments.find((x) => x.instrument === i)?.deals ?? 0;
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <SignalCard role="advisor" icon={Layers} title="Where the money goes, by stage" className="md:col-span-2"
        why="Share of deals at each stage in the busiest sectors (last 3 years). A thin early-stage slice means founders there need a stronger story or other money."
        share={a.stage_mix.map((s) => `${s.sector}: ${s.stages.map((x) => `${x.stage} ${x.share_pct}%`).join(", ")}`).join("\n") || "Not enough data yet."}>
        {a.stage_mix.length ? (
          <>
            <ul className="space-y-2">
              {a.stage_mix.map((s) => (
                <li key={s.sector} className="text-xs">
                  <div className="flex justify-between mb-1"><span className="font-semibold truncate">{s.sector}</span><span className="text-muted-foreground">{s.total} deals</span></div>
                  <div className="flex h-3 rounded-full overflow-hidden bg-muted">
                    {s.stages.map((x) => <div key={x.stage} className={color(x.stage)} style={{ width: `${x.share_pct}%` }} title={`${x.stage}: ${x.share_pct}% (${x.deals})`} />)}
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-x-3 gap-y-1 mt-3 text-[11px] text-muted-foreground">
              {stageNames.map((st) => <span key={st} className="flex items-center gap-1"><span className={cn("h-2 w-2 rounded-full", color(st))} />{st}</span>)}
            </div>
          </>
        ) : <Empty>Not enough deals yet.</Empty>}
      </SignalCard>

      <SignalCard role="advisor" icon={Landmark} title="SAFE, equity, debt or grants?"
        why="Which instruments deals used, by half-year. Useful when a founder asks what terms to expect."
        share={a.instrument_trend.map((p) => `${p.period}: ${p.instruments.map((i) => `${i.instrument} ${i.deals}`).join(", ")}`).join("\n") || "Not enough data yet."}>
        {a.instrument_trend.length ? (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-xs">
              <thead><tr className="text-muted-foreground"><th className="text-left font-medium py-1 px-1">Period</th>{instruments.map((i) => <th key={i} className="text-right font-medium py-1 px-1 leading-tight">{i}</th>)}</tr></thead>
              <tbody>
                {a.instrument_trend.map((p) => (
                  <tr key={p.period} className="border-t">
                    <td className="py-1.5 px-1 font-medium whitespace-nowrap">{p.period.replace("-", " ")}</td>
                    {instruments.map((i) => {
                      const n = instCount(p, i);
                      return <td key={i} className="text-right py-1.5 px-1 tabular-nums">{n ? `${Math.round((n / p.total) * 100)}%` : "–"}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>Not enough deals yet.</Empty>}
      </SignalCard>

      <SignalCard role="advisor" icon={MapPin} title="Gone quiet"
        why="Sectors and countries that used to see deals but have had few in the last 12 months. A gap to point founders at, or warn them about."
        share={`Sectors: ${a.quiet_sectors.map((q) => q.name).join(", ") || "none"}. Countries: ${a.quiet_countries.map((q) => q.name).join(", ") || "none"}.`}>
        <div className="grid grid-cols-2 gap-3 text-xs">
          {([["Sectors", a.quiet_sectors], ["Countries", a.quiet_countries]] as const).map(([label, rows]) => (
            <div key={label}>
              <p className="font-semibold mb-1.5">{label}</p>
              {rows.length ? rows.map((q) => (
                <p key={q.name} className="flex justify-between gap-1 py-1"><span className="truncate">{q.name}</span><span className="tabular-nums text-muted-foreground" title="Deals before → last 12 months">{q.deals_before}→{q.deals_12m}</span></p>
              )) : <Empty>None stand out.</Empty>}
            </div>
          ))}
        </div>
      </SignalCard>
    </div>
  );
}

// ── Investor ─────────────────────────────────────────────────────────────────
function InvestorSignals({ d }: { d: Response }) {
  const i = d.investor;
  const ready = i.ready_founders;
  const readyTotal = (ready ?? []).reduce((a, r) => a + r.founders, 0);
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <SignalCard role="investor" icon={ChartLineUp} title="Sector momentum, quarter by quarter" className="md:col-span-2"
        why="Deals per quarter in the busiest sectors, and the change between the last two quarters and the two before. The latest quarter is still running."
        share={i.momentum.map((m) => `${m.sector}: ${m.quarters.map((q) => q.deals).join(" → ")} deals (${describeChange(m.change_pct)})`).join("\n") || "Not enough data yet."}>
        {i.momentum.length ? (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-xs">
              <thead><tr className="text-muted-foreground">
                <th className="text-left font-medium py-1 px-1">Sector</th>
                {i.momentum[0].quarters.map((q) => <th key={q.quarter} className="text-right font-medium py-1 px-1 whitespace-nowrap">{`${q.quarter.slice(5)} '${q.quarter.slice(2, 4)}`}</th>)}
                <th className="text-right font-medium py-1 px-1">Trend</th>
              </tr></thead>
              <tbody>
                {i.momentum.map((m) => (
                  <tr key={m.sector} className="border-t">
                    <td className="py-1.5 px-1 font-medium max-w-[110px] sm:max-w-[200px] truncate">{m.sector}</td>
                    {m.quarters.map((q) => <td key={q.quarter} className="text-right py-1.5 px-1 tabular-nums" title={usd(q.amount_usd)}>{q.deals}</td>)}
                    <td className="text-right py-1.5 px-1"><ChangePill pct={m.change_pct} prev={1} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>Not enough deals in the last four quarters yet.</Empty>}
      </SignalCard>

      <SignalCard role="investor" icon={Handshake} title="Who invests together"
        why="Investor pairs that have backed the same rounds most often (last 3 years). Your likely co-investors, or competition."
        share={i.co_investors.map((p) => `${p.a.name} + ${p.b.name} (${p.deals})`).join("\n") || "Not enough data yet."}>
        {i.co_investors.length ? (
          <ul className="divide-y text-sm">
            {i.co_investors.map((p) => (
              <li key={`${p.a.id}-${p.b.id}`} className="flex items-center justify-between gap-2 py-2">
                <span className="min-w-0 truncate">
                  <Link to={investorHref(p.a.slug || p.a.id)} className="hover:text-accent">{p.a.name}</Link>
                  <span className="text-muted-foreground"> + </span>
                  <Link to={investorHref(p.b.slug || p.b.id)} className="hover:text-accent">{p.b.name}</Link>
                </span>
                <span className="text-xs text-muted-foreground shrink-0">{p.deals} rounds</span>
              </li>
            ))}
          </ul>
        ) : <Empty>No investor pair has shared two or more rounds yet.</Empty>}
        <Link to="/market-intelligence/graph" className="mt-1 inline-flex items-center min-h-[40px] text-xs font-semibold underline underline-offset-2">Open the investor graph</Link>
      </SignalCard>

      <SignalCard role="investor" icon={Banknote} title="Round sizes by stage"
        why="Typical round sizes across all sectors (last 3 years). Valuations are rarely made public, so we only show amounts raised."
        share={i.round_sizes_all.map((r) => `${r.stage}: typical ${usd(r.p25_usd)}–${usd(r.p75_usd)} (${r.deals} deals)`).join("\n") || "Not enough data yet."}>
        <RoundSizeList rows={i.round_sizes_all} />
      </SignalCard>

      <SignalCard role="investor" icon={UserCheck} title="Investor-ready founders on VenturePrep"
        why="Founders with a readiness score of 75+ who chose to be counted, by sector and stage. Numbers only, never names."
        share={ready?.length ? ready.map((r) => `${r.sector} · ${r.stage}: ${r.founders}`).join("\n") : "No founders counted yet."}>
        {ready == null ? (
          <Empty>Sign in to see this.</Empty>
        ) : ready.length ? (
          <>
            <p className="text-2xl font-bold tabular-nums">{readyTotal}</p>
            <ul className="divide-y text-xs mt-2">
              {ready.slice(0, 10).map((r) => (
                <li key={`${r.sector}-${r.stage}`} className="flex justify-between gap-2 py-1.5"><span className="truncate">{r.sector} · {r.stage}</span><span className="tabular-nums">{r.founders}</span></li>
              ))}
            </ul>
          </>
        ) : <Empty>No founders have chosen to be counted yet. Founders switch this on in Account settings; the count appears here when they do.</Empty>}
      </SignalCard>
    </div>
  );
}

// ── Main ─────────────────────────────────────────────────────────────────────
export function defaultSignalRole(role: string | null | undefined): SignalRole {
  return role === "advisor" || role === "investor" ? role : "founder";
}

export function MarketSignalsByRole() {
  const user = useAuthStore((s) => s.user);
  const [params, setParams] = useSearchParams();
  const asParam = params.get("as");
  const view: SignalRole = asParam === "founder" || asParam === "advisor" || asParam === "investor" ? asParam : defaultSignalRole(user?.role);
  const setView = (v: SignalRole) => {
    const next = new URLSearchParams(params);
    if (v === defaultSignalRole(user?.role)) next.delete("as"); else next.set("as", v);
    setParams(next, { replace: true });
  };
  const sector = params.get("sector") || "";
  const country = params.get("country") || "";

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["market-role-signals", sector, country],
    queryFn: () => apiClient.get<Response>("/market-intel/role-signals", { sector: sector || undefined, country: country || undefined }),
    staleTime: 5 * 60_000,
    retry: 1,
  });

  return (
    <section className="space-y-4" aria-labelledby="signals-heading">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h2 id="signals-heading" className="font-semibold text-lg">What the market is telling you</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {data ? `Counted from ${data.deals_considered.toLocaleString()} published deals we track.` : "Counted from the deals we track."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground shrink-0">View as</span>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-[8px] bg-muted w-full sm:w-auto" role="radiogroup" aria-label="View signals as">
            {ROLES.map((r) => (
              <button key={r.value} type="button" role="radio" aria-checked={view === r.value} onClick={() => setView(r.value)}
                data-testid={`signals-as-${r.value}`}
                className={cn("h-10 px-3 rounded-[6px] text-xs font-semibold transition-colors",
                  view === r.value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                {r.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {view === "founder" && <MarketIntelFilters showStage={false} />}

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, k) => <div key={k} className={cn("h-48 rounded-[8px] border bg-card animate-pulse", k === 0 && "md:col-span-2")} />)}
        </div>
      ) : isError || !data ? (
        <Card className="p-6 text-center">
          <p className="text-sm font-semibold">Couldn't load market signals</p>
          <Button variant="outline" size="sm" className="mt-3 h-10" onClick={() => refetch()}>Try again</Button>
        </Card>
      ) : view === "founder" ? <FounderSignals d={data} /> : view === "advisor" ? <AdvisorSignals d={data} /> : <InvestorSignals d={data} />}
    </section>
  );
}
