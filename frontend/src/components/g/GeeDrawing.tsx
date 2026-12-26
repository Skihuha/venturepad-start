// ── MyGee draws the answer ─────────────────────────────────────────────────────
// A hand-drawn card under MyGee's reply when the answer is a shape (lib/gee-draw.ts
// picks which). Real data only: the founder's own tracker and deadlines
// (loadFounderPath), the round named in the question, or VenturePrep's published
// rounds for a fund (investor_insights). Nothing there → MyGee says so and links
// to where the data goes in. Strokes draw in once (CSS, off with reduced motion).
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "@/components/icons";
import { G_DRAW as C } from "@/content/g-copy";
import { loadFounderPath } from "@/lib/founder-path";
import { insights, usd } from "@/lib/investor-insights";
import { explorer } from "@/lib/market-explorer";
import { dilution, money, pct, timelinePoints, type DrawRequest } from "@/lib/gee-draw";
import { roughCircle, roughLine, roughRect } from "@/lib/sketch";
import { nairobiDay } from "@/lib/tz";
import { cn } from "@/lib/utils";

const STROKE = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const T = { fontSize: 12, fill: "currentColor" };
function Rough({ d, hot, late }: { d: string; hot?: boolean; late?: boolean }) {
  return <path d={d} pathLength={1} {...STROKE} className={cn("g-draw", late && "g-draw-late", hot ? "text-accent" : "text-muted-foreground")} />;
}

function Card({ title, children, foot, testid }: { title: string; children: React.ReactNode; foot?: React.ReactNode; testid: string }) {
  return (
    <figure className="w-full max-w-[88%] rounded-[10px] border border-border overflow-hidden bg-card shadow-sm" data-testid={testid}>
      <div className="g-sketch-paper px-3 pt-2.5 pb-2">
        <figcaption className="text-sm font-semibold leading-tight">{title}</figcaption>
        {children}
      </div>
      {foot && <div className="border-t border-border px-3 py-1.5 text-xs">{foot}</div>}
    </figure>
  );
}
const Go = ({ to, label }: { to: string; label: string }) => (
  <Link to={to} className="inline-flex items-center gap-1 min-h-[40px] font-semibold text-accent hover:underline">{label} <ArrowRight className="h-3.5 w-3.5" /></Link>
);
const Note = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-muted-foreground mt-1.5">{children}</p>;

// ── the founder's funnel ────────────────────────────────────────────────────
function FunnelDrawing() {
  const { data, isLoading } = useQuery({ queryKey: ["founder-path"], queryFn: loadFounderPath, staleTime: 30_000 });
  if (isLoading) return <Card title={C.funnelTitle} testid="draw-funnel"><Note>{C.loading}</Note></Card>;
  const f = data?.funnel;
  if (!f) return <Card title={C.funnelTitle} testid="draw-funnel" foot={<Go to="/crm" label={C.funnelOpen} />}><Note>{C.funnelEmpty}</Note></Card>;
  const nums = [f.listed, f.contacted, f.meetings, f.termSheets];
  const full = 180;
  return (
    <Card title={C.funnelTitle} testid="draw-funnel" foot={<Go to="/crm" label={C.funnelOpen} />}>
      <svg viewBox="0 0 300 150" className="w-full h-auto mt-1" role="img" aria-label={C.funnelBands.map((b, i) => `${b}: ${nums[i]}`).join(", ")}>
        {nums.map((n, i) => {
          const w = Math.max(10, Math.round((n / f.listed) * full));
          const y = 8 + i * 35;
          return (
            <g key={i}>
              <Rough d={roughRect((full - w) / 2 + 4, y, w, 26, 11 + i * 7)} hot={i === 3 && n > 0} late={i > 0} />
              <text x={full + 16} y={y + 17} {...T} className={i === 3 ? "font-semibold" : ""}>{C.funnelBands[i]}: {n}</text>
            </g>
          );
        })}
      </svg>
    </Card>
  );
}

// ── deadlines from today ────────────────────────────────────────────────────
function TimelineDrawing() {
  const { data, isLoading } = useQuery({ queryKey: ["founder-path"], queryFn: loadFounderPath, staleTime: 30_000 });
  if (isLoading) return <Card title={C.timelineTitle} testid="draw-timeline"><Note>{C.loading}</Note></Card>;
  const pts = timelinePoints(data?.deadlines ?? [], nairobiDay());
  if (!pts.length) return <Card title={C.timelineTitle} testid="draw-timeline" foot={<Go to="/opportunities" label={C.timelineOpen} />}><Note>{C.timelineEmpty}</Note></Card>;
  const x0 = 24, x1 = 276, y = 34;
  return (
    <Card title={C.timelineTitle} testid="draw-timeline">
      <svg viewBox="0 0 300 62" className="w-full h-auto mt-1" role="img" aria-label={pts.map((p) => `${p.title} ${C.days(p.days)}`).join(", ")}>
        <Rough d={roughLine(x0, y, x1, y, 5)} />
        <Rough d={roughCircle(x0, y, 5, 6)} hot />
        <text x={x0 - 6} y={y + 22} {...T} className="font-semibold">{C.today}</text>
        {pts.map((p, i) => {
          const x = x0 + 18 + p.at * (x1 - x0 - 18);
          return (
            <g key={p.href + i}>
              <Rough d={roughLine(x, y - 8, x, y + 8, 20 + i)} hot={i === 0} late />
              {/* close ticks: numbers alternate above and below so they don't touch */}
              <text x={x} y={i % 2 ? y + 22 : y - 14} {...T} textAnchor="middle" className="font-semibold">{i + 1}</text>
            </g>
          );
        })}
      </svg>
      <ol className="text-sm">
        {pts.map((p, i) => (
          <li key={p.href + i}>
            <Link to={p.href} className="min-h-[40px] flex items-center gap-2 hover:underline">
              <span className="w-5 shrink-0 font-semibold text-accent">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate font-semibold">{p.title}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{C.days(p.days)}</span>
            </Link>
          </li>
        ))}
      </ol>
    </Card>
  );
}

// ── dilution from the round in the question ─────────────────────────────────
function DilutionDrawing({ raise, pre }: { raise: number | null; pre: number | null }) {
  if (raise == null || pre == null) return <Card title={C.dilutionTitle} testid="draw-dilution" foot={<Go to="/term-sheet" label={C.dilutionOpen} />}><Note>{C.dilutionAsk}</Note></Card>;
  const d = dilution(raise, pre);
  const W = 250, x = 40;
  const split = Math.round(d.existing * W);
  return (
    <Card title={C.dilutionTitle} testid="draw-dilution" foot={<Go to="/term-sheet" label={C.dilutionOpen} />}>
      <p className="text-xs text-muted-foreground">{money(raise)} at {money(pre)} pre-money = {money(pre + raise)} post-money</p>
      <svg viewBox="0 0 300 100" className="w-full h-auto mt-1" role="img" aria-label={`${C.existing}: 100% before, ${pct(d.existing)} after. ${C.newInvestors}: ${pct(d.investors)}.`}>
        <text x={0} y={30} {...T} className="font-semibold">{C.before}</text>
        <Rough d={roughRect(x, 14, W, 26, 3)} />
        <text x={x + W / 2} y={31} {...T} textAnchor="middle">100%</text>
        <text x={0} y={80} {...T} className="font-semibold">{C.after}</text>
        <Rough d={roughRect(x, 64, split, 26, 8)} late />
        <Rough d={roughRect(x + split, 64, W - split, 26, 9)} hot late />
        <text x={x + split / 2} y={81} {...T} textAnchor="middle">{pct(d.existing)}</text>
        {W - split > 30 && <text x={x + split + (W - split) / 2} y={81} {...T} textAnchor="middle" className="font-semibold">{pct(d.investors)}</text>}
      </svg>
      <ul className="text-xs space-y-0.5 mb-1">
        <li className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-2.5 rounded-sm border-2 border-muted-foreground" />{C.existing}: {pct(d.existing)}</li>
        <li className="flex items-center gap-1.5 font-semibold"><span aria-hidden className="h-2.5 w-2.5 rounded-sm border-2 border-accent" />{C.newInvestors}: {pct(d.investors)}</li>
      </ul>
      <p className="text-xs text-muted-foreground">{C.dilutionNote}</p>
    </Card>
  );
}

// ── a fund: who it invests with, and the round sizes it joins ───────────────
function InvestorDrawing({ name }: { name: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ["gee-draw-investor", name.toLowerCase()],
    queryFn: async () => {
      const hits = await explorer.investors(name);
      const hit = hits.find((h) => h.name.toLowerCase() === name.toLowerCase()) ?? hits[0];
      if (!hit) return null;
      return { hit, ins: await insights.investor(hit.id) };
    },
    staleTime: 5 * 60_000, retry: false,
  });
  if (isLoading) return <Card title={C.investorTitle(name)} testid="draw-investor"><Note>{C.loading}</Note></Card>;
  if (!data) return <Card title={C.investorTitle(name)} testid="draw-investor"><Note>{C.investorNone(name)}</Note></Card>;
  const { hit, ins } = data;
  const top = ins.co_investors.slice(0, 5);
  const max = Math.max(1, ...top.map((c) => c.rounds));
  const rs = ins.round_size;
  return (
    <Card title={C.investorTitle(hit.name)} testid="draw-investor"
      foot={<span className="flex flex-wrap items-center justify-between gap-2"><span className="text-muted-foreground">{C.source}</span><Go to={`/market-intelligence/investor/${encodeURIComponent(hit.slug)}`} label={C.investorOpen} /></span>}>
      {top.length ? (
        <svg viewBox={`0 0 300 ${top.length * 30 + 6}`} className="w-full h-auto mt-1" role="img" aria-label={top.map((c) => `${c.name}: ${C.investorTogether(c.rounds)}`).join(", ")}>
          {top.map((c, i) => {
            const w = Math.max(8, Math.round((c.rounds / max) * 110));
            const y = 4 + i * 30;
            return (
              <g key={c.id}>
                <text x={0} y={y + 15} {...T} className="font-semibold">{c.name.length > 22 ? `${c.name.slice(0, 21)}…` : c.name}</text>
                <Rough d={roughRect(150, y + 2, w, 18, 30 + i * 3)} hot={i === 0} late={i > 0} />
                <text x={156 + w} y={y + 15} {...T} className="text-muted-foreground">{c.rounds}</text>
              </g>
            );
          })}
        </svg>
      ) : <Note>{C.investorNoPartners}</Note>}
      {rs && rs.n > 0 && rs.median != null && (
        <div className="mt-1">
          <p className="text-xs font-semibold">{C.investorSizes(rs.n)}</p>
          <svg viewBox="0 0 300 46" className="w-full h-auto" role="img" aria-label={`Middle half ${usd(rs.p25)} to ${usd(rs.p75)}, median ${usd(rs.median)}`}>
            <Rough d={roughLine(20, 20, 280, 20, 41)} />
            {rs.p25 != null && rs.p75 != null && <Rough d={roughRect(80, 12, 140, 16, 42)} hot late />}
            <Rough d={roughLine(150, 6, 150, 34, 43)} hot late />
            {rs.p25 != null && <text x={80} y={44} {...T} textAnchor="middle">{usd(rs.p25)}</text>}
            <text x={150} y={44} {...T} textAnchor="middle" className="font-semibold">{usd(rs.median)}</text>
            {rs.p75 != null && <text x={220} y={44} {...T} textAnchor="middle">{usd(rs.p75)}</text>}
          </svg>
        </div>
      )}
    </Card>
  );
}

export function GeeDrawing({ req }: { req: DrawRequest }) {
  if (req.kind === "funnel") return <FunnelDrawing />;
  if (req.kind === "timeline") return <TimelineDrawing />;
  if (req.kind === "dilution") return <DilutionDrawing raise={req.raise} pre={req.pre} />;
  return <InvestorDrawing name={req.name} />;
}
