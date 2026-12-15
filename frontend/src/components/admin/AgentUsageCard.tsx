// ── Admin: AI usage and cost per agent ───────────────────────────────────────
// Reads admin_agent_usage() and admin_agent_usage_daily(): every model call the
// Edge Functions made (ai_calls), next to the uses people were charged for.
// Cost is an estimate from AI_PRICES; agents whose models have no price show "no price".
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";

interface AgentRow {
  agent: string; calls: number; failed: number; tokens: number; avg_ms: number | null;
  cost_usd: number | null; priced_calls: number; uses: number; refunded: number; people: number;
}
interface DayRow { day: string; calls: number; tokens: number; cost_usd: number | null }

const nf = new Intl.NumberFormat("en");
const usd = (n: number) => (n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);

export default function AgentUsageCard({ days }: { days: number }) {
  const [agent, setAgent] = useState<string | null>(null);
  const totals = useQuery({
    queryKey: ["admin-agent-usage", days],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_agent_usage" as never, { _days: days } as never);
      if (error) throw error;
      return ((data ?? []) as AgentRow[]).map((r) => ({ ...r, calls: Number(r.calls), uses: Number(r.uses), tokens: Number(r.tokens), cost_usd: r.cost_usd === null ? null : Number(r.cost_usd) }));
    },
  });
  const daily = useQuery({
    queryKey: ["admin-agent-usage-daily", days, agent],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_agent_usage_daily" as never, { _days: days, _agent: agent } as never);
      if (error) throw error;
      return ((data ?? []) as DayRow[]).map((r) => ({ ...r, calls: Number(r.calls) }));
    },
  });

  const rows = totals.data ?? [];
  const top = Math.max(1, ...rows.map((r) => r.calls));
  const days_ = daily.data ?? [];
  const dayTop = Math.max(1, ...days_.map((d) => d.calls));
  const totalCost = rows.reduce((s, r) => s + (r.cost_usd ?? 0), 0);
  const anyPriced = rows.some((r) => r.priced_calls > 0);

  return (
    <Card className="p-4 sm:p-5 space-y-4" data-testid="admin-agent-usage">
      <div>
        <h2 className="font-bold">AI usage and cost per agent</h2>
        <p className="text-xs text-muted-foreground">
          Model calls each agent made, and the uses people were charged for.{" "}
          {anyPriced ? <>Estimated cost {usd(totalCost)} (from the prices in AI_PRICES).</> : "Set AI_PRICES on the Edge Functions to see estimated cost."}
        </p>
      </div>
      {totals.isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : totals.error ? (
        <p className="text-sm text-destructive">Couldn't load usage: {(totals.error as Error).message}</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No AI calls in this period yet.</p>
      ) : (
        <ul className="space-y-3">
          {rows.slice(0, 20).map((r) => (
            <li key={r.agent}>
              <button type="button" onClick={() => setAgent(agent === r.agent ? null : r.agent)} aria-pressed={agent === r.agent}
                className={cn("w-full text-left rounded-md px-2 py-1.5 min-h-10 hover:bg-muted/60", agent === r.agent && "bg-muted")}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-semibold truncate">{r.agent}</span>
                  <span className="tabular-nums font-bold shrink-0">{nf.format(r.calls)} calls</span>
                </div>
                <div className="h-2 rounded-full bg-border mt-1"><div className="h-full rounded-full bg-accent" style={{ width: `${(r.calls / top) * 100}%` }} /></div>
                <p className="text-xs text-muted-foreground mt-1">
                  {nf.format(r.uses)} uses{r.refunded ? ` (${nf.format(r.refunded)} refunded)` : ""}
                  {r.uses > 0 && r.calls > 0 ? ` · ${(r.calls / r.uses).toFixed(1)} calls per use` : ""}
                  {` · ${nf.format(r.tokens)} tokens`}
                  {r.avg_ms ? ` · ${(r.avg_ms / 1000).toFixed(1)} s average` : ""}
                  {r.failed ? ` · ${nf.format(r.failed)} failed` : ""}
                  {r.cost_usd !== null ? ` · ${usd(r.cost_usd)}${r.uses > 0 ? ` (${usd(r.cost_usd / r.uses)} per use)` : ""}` : " · no price"}
                </p>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div>
        <h3 className="text-sm font-semibold">Calls per day{agent ? `: ${agent}` : ", all agents"}</h3>
        {daily.isLoading ? <Loader2 className="h-4 w-4 animate-spin mt-2" /> : days_.length === 0 ? (
          <p className="text-xs text-muted-foreground mt-1">Nothing yet.</p>
        ) : (
          <div className="mt-2 flex items-end gap-0.5 h-24" role="img"
            aria-label={`Calls per day, highest ${nf.format(dayTop)}`}>
            {days_.map((d) => (
              <div key={d.day} className="flex-1 min-w-[3px] bg-accent rounded-t-sm"
                style={{ height: `${Math.max(2, (d.calls / dayTop) * 100)}%` }}
                title={`${d.day}: ${nf.format(d.calls)} calls${d.cost_usd !== null ? `, ${usd(Number(d.cost_usd))}` : ""}`} />
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}
