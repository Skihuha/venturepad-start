// ── Admin: AI usage and cost per agent ───────────────────────────────────────
// Reads admin_agent_usage() and admin_agent_usage_daily(): every model call the
// Edge Functions made (ai_calls), next to the uses people were charged for.
// Cost is an estimate from the prices an admin enters below (app_settings 'ai_prices',
// dollars per million tokens in / out); agents whose models have no price show "no price".
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import { humanDetail } from "@/lib/human-error";

const errText = (e: unknown) => humanDetail((e as Error)?.message, 400);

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
        <h2 className="font-semibold">AI usage and cost per agent</h2>
        <p className="text-xs text-muted-foreground">
          Model calls each agent made, and the uses people were charged for.{" "}
          {anyPriced ? <>Estimated cost {usd(totalCost)} (from the prices under "Model prices").</> : "Enter each model's price under \"Model prices\" to see estimated cost."}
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
                  <span className="tabular-nums font-semibold shrink-0">{nf.format(r.calls)} calls</span>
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
      <ModelPrices days={days} />
    </Card>
  );
}

// ── Model prices (admin) ─────────────────────────────────────────────────────
// Dollars per million tokens, copied by an admin from the provider's price page.
interface ModelRow { model: string; calls: number; price: [number, number] | null }

function ModelPrices({ days }: { days: number }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Record<string, [string, string]>>({});
  const models = useQuery({
    queryKey: ["admin-ai-models", days],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_ai_models" as never, { _days: days } as never);
      if (error) throw error;
      return ((data ?? []) as { model: string; calls: number; price: unknown }[]).map((r) => ({
        model: r.model, calls: Number(r.calls),
        price: Array.isArray(r.price) && r.price.length === 2 ? [Number(r.price[0]), Number(r.price[1])] as [number, number] : null,
      })) as ModelRow[];
    },
  });
  const save = useMutation({
    mutationFn: async () => {
      const value: Record<string, [number, number]> = {};
      for (const m of models.data ?? []) {
        const d = draft[m.model];
        const pin = d ? d[0] : m.price ? String(m.price[0]) : "";
        const pout = d ? d[1] : m.price ? String(m.price[1]) : "";
        if (pin.trim() === "" && pout.trim() === "") continue;
        const a = Number(pin), b = Number(pout);
        if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b < 0 || a > 1000 || b > 1000) {
          throw new Error(`${m.model}: enter both prices, from 0 to 1000 dollars per million tokens`);
        }
        value[m.model] = [a, b];
      }
      const { error } = await supabase.rpc("admin_set_setting" as never, { _key: "ai_prices", _value: value } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      setDraft({});
      qc.invalidateQueries({ queryKey: ["admin-ai-models"] });
      qc.invalidateQueries({ queryKey: ["admin-agent-usage"] });
      qc.invalidateQueries({ queryKey: ["admin-agent-usage-daily"] });
    },
  });

  return (
    <div className="border-t pt-3" data-testid="admin-ai-prices">
      <button type="button" className="text-sm font-semibold min-h-10" onClick={() => setOpen(!open)} aria-expanded={open}>
        Model prices {open ? "▴" : "▾"}
      </button>
      {open && (
        <div className="space-y-2 mt-1">
          <p className="text-xs text-muted-foreground">
            Dollars per million tokens, in and out, from each provider's price page. Leave both empty for no price.
          </p>
          {models.isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : models.error ? (
            <p className="text-sm text-destructive">{errText(models.error)}</p>
          ) : (models.data ?? []).length === 0 ? (
            <p className="text-xs text-muted-foreground">No models called in this period.</p>
          ) : (
            <ul className="space-y-2">
              {(models.data ?? []).map((m) => {
                const d = draft[m.model] ?? [m.price ? String(m.price[0]) : "", m.price ? String(m.price[1]) : ""];
                const set = (i: 0 | 1, v: string) => setDraft({ ...draft, [m.model]: i === 0 ? [v, d[1]] : [d[0], v] });
                return (
                  <li key={m.model} className="text-sm">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-medium break-all">{m.model}</span>
                      <span className="text-xs text-muted-foreground shrink-0">{nf.format(m.calls)} calls</span>
                    </div>
                    <div className="flex gap-2 mt-1">
                      <label className="flex-1 text-xs text-muted-foreground">In
                        <input inputMode="decimal" value={d[0]} onChange={(e) => set(0, e.target.value)}
                          className="mt-0.5 w-full h-10 rounded-md border bg-background px-2 text-sm text-foreground" />
                      </label>
                      <label className="flex-1 text-xs text-muted-foreground">Out
                        <input inputMode="decimal" value={d[1]} onChange={(e) => set(1, e.target.value)}
                          className="mt-0.5 w-full h-10 rounded-md border bg-background px-2 text-sm text-foreground" />
                      </label>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {save.error && <p className="text-sm text-destructive">{errText(save.error)}</p>}
          <button type="button" disabled={save.isPending || !models.data?.length} onClick={() => save.mutate()}
            className="h-10 px-4 rounded-md bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50">
            {save.isPending ? "Saving…" : save.isSuccess ? "Saved" : "Save prices"}
          </button>
        </div>
      )}
    </div>
  );
}
