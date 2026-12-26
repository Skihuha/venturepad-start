// ── Home: readiness score, what would raise it, and the path ─────────────────
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, Circle } from "@/components/icons";
import { cn } from "@/lib/utils";
import { raiseTips, type FounderPath } from "@/lib/founder-path";

const TOOLS = [["dna", "Founder DNA"], ["deck", "Deck Doctor"], ["simulator", "Pitch Simulator"]] as const;

function ScoreLine({ points }: { points: { score: number; at: string }[] }) {
  if (points.length < 2) return null;
  const w = 220, h = 44;
  const xs = points.map((_, i) => (i / (points.length - 1)) * w);
  const ys = points.map((p) => h - 4 - (Math.max(0, Math.min(100, p.score)) / 100) * (h - 8));
  const first = points[0], last = points[points.length - 1];
  const delta = Math.round(last.score - first.score);
  return (
    <div className="mt-4">
      <svg viewBox={`0 0 ${w} ${h}`} className="h-11 w-full" role="img" aria-label={`Readiness score went from ${Math.round(first.score)} to ${Math.round(last.score)}`}>
        <path d={xs.map((x, i) => `${i ? "L" : "M"}${x.toFixed(1)},${ys[i].toFixed(1)}`).join(" ")} fill="none" stroke="currentColor" strokeWidth={2} className="text-accent" />
        <circle cx={xs[xs.length - 1]} cy={ys[ys.length - 1]} r={3.5} className="fill-accent" />
      </svg>
      <p className="text-xs text-muted-foreground">
        {delta === 0 ? "No change" : `${delta > 0 ? "Up" : "Down"} ${Math.abs(delta)} points`} since {new Date(first.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
      </p>
    </div>
  );
}

export function HomeProgress({ dims, path }: { dims: Record<string, number | undefined>; path: FounderPath }) {
  const tips = raiseTips(dims).slice(0, 3);
  const recent = path.continueItems.filter((c) => !c.open);
  return (
    <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
      <div data-testid="readiness-score">
        <h3 className="text-sm font-medium">Score by tool</h3>
        <dl className="mt-1">
          {TOOLS.map(([key, label]) => {
            const v = dims[key];
            return <div key={key} className="flex min-h-9 items-center justify-between gap-3 text-sm"><dt>{label}</dt><dd className="font-medium tabular-nums">{typeof v === "number" ? Math.round(v) : <span className="font-normal text-muted-foreground">Not done yet</span>}</dd></div>;
          })}
        </dl>
        <ScoreLine points={path.history} />
        {tips.length > 0 && (
          <div className="mt-4">
            <h3 className="text-sm font-medium">What would raise it</h3>
            {tips.map((t) => (
              <Link key={t.label} to={t.href} className="flex min-h-10 items-center justify-between gap-3 text-sm hover:text-accent">
                <span>{t.label}</span><span className="shrink-0 font-medium tabular-nums text-accent">+{t.points}</span>
              </Link>
            ))}
          </div>
        )}
      </div>
      <div data-testid="founder-path">
        <h3 className="text-sm font-medium">Your path to investor-ready</h3>
        <ol className="mt-1">
          {path.steps.map((s) => (
            <li key={s.key}>
              <Link to={s.href} className="-mx-1 flex min-h-10 items-center gap-2.5 rounded-md px-1 text-sm hover:bg-foreground/5">
                {s.done ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" /> : <Circle className="h-4 w-4 shrink-0 text-muted-foreground" />}
                <span className={cn(s.done && "text-muted-foreground")}>{s.label}<span className="sr-only">{s.done ? ", done" : ", to do"}</span></span>
              </Link>
            </li>
          ))}
        </ol>
        {recent.length > 0 && (
          <div className="mt-4">
            <h3 className="text-sm font-medium">Your latest results</h3>
            {recent.map((c) => (
              <Link key={c.href + c.label} to={c.href} className="flex min-h-11 items-center justify-between gap-3 text-sm hover:text-accent">
                <span className="min-w-0"><span className="block truncate">{c.label}</span><span className="block text-xs text-muted-foreground">{c.detail}</span></span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
