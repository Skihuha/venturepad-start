// Past investor-meeting debriefs, newest first. Used on the dashboard, in the
// Vault and on /simulation/reports. Each row opens the full debrief.
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Loader2, Target } from "lucide-react";
import { simRoom, type SimReportSummary } from "@/lib/sim-room";
import { cn } from "@/lib/utils";

const OUTCOME: Record<string, { label: string; tone: string }> = {
  term_sheet_interest: { label: "Wants to talk terms", tone: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" },
  second_meeting: { label: "Second meeting", tone: "bg-blue-500/10 text-blue-700 dark:text-blue-400" },
  pass: { label: "Pass", tone: "bg-red-500/10 text-red-700 dark:text-red-400" },
};
const STAGE: Record<string, string> = { pre_seed: "Pre-seed", seed: "Seed", series_a: "Series A", series_b: "Series B" };
const scoreTone = (s: number) => (s >= 70 ? "text-emerald-600 dark:text-emerald-400" : s >= 50 ? "text-brand-600 dark:text-brand-400" : "text-red-600 dark:text-red-400");

export function useSimReports(limit = 20) {
  return useQuery({ queryKey: ["simReports", limit], queryFn: () => simRoom.list(limit).then((r) => r.reports), staleTime: 30_000, retry: 1 });
}

function Row({ r }: { r: SimReportSummary }) {
  const o = OUTCOME[r.outcome] ?? OUTCOME.pass;
  return (
    <Link to={`/simulation/reports/${r.id}`} className="flex items-center gap-3 py-3 px-1 -mx-1 rounded-[8px] hover:bg-muted/50 transition-colors group">
      <div className={cn("w-11 text-center text-xl font-black tabular-nums shrink-0", scoreTone(r.score))}>{Math.round(r.score)}</div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold truncate">{r.headline || `Meeting with ${r.persona?.name ?? "an investor"}`}</p>
        <p className="text-xs text-muted-foreground truncate">
          <span className={cn("font-semibold px-1.5 py-0.5 rounded mr-1.5", o.tone)}>{o.label}</span>
          {r.persona?.name}{r.persona?.firm ? `, ${r.persona.firm}` : ""} · {STAGE[r.stage] ?? r.stage} ·{" "}
          {new Date(r.date).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}
        </p>
      </div>
      <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 group-hover:translate-x-0.5 transition-transform" />
    </Link>
  );
}

export default function SimReportsList({ limit = 20, emptyCta = true }: { limit?: number; emptyCta?: boolean }) {
  const { data, isLoading, isError, refetch } = useSimReports(limit);
  if (isLoading) return <div className="py-6 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (isError) {
    return (
      <p className="text-sm text-muted-foreground py-4">
        Couldn't load your meeting reports. <button onClick={() => refetch()} className="text-primary font-semibold hover:underline">Try again</button>
      </p>
    );
  }
  if (!data?.length) {
    return (
      <div className="py-6 text-center space-y-2">
        <Target className="h-6 w-6 mx-auto text-muted-foreground" />
        <p className="text-sm text-muted-foreground">No investor meetings yet. Each meeting's debrief is saved here.</p>
        {emptyCta && <Link to="/simulation" className="inline-block text-sm font-semibold text-primary hover:underline">Start a meeting →</Link>}
      </div>
    );
  }
  return <div className="divide-y divide-border/60">{data.map((r) => <Row key={r.id} r={r} />)}</div>;
}
