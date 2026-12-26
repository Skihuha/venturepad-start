// ── Investor Match ──────────────────────────────────────────────────────────
// 1. Confirm: sector, stage, country, raise (KES or US$), investor types, 5 or 10, and
//    "less obvious first" (prefilled from sign-up). Warnings before anything is charged.
// 2. Find: strong/good fits we haven't given this founder before (one investor profile
//    each); "worth a try" ones come free. Each card: evidence, their own words, how they
//    invest, who to contact, founders to ask for an intro, deals; then write the first
//    email, prep for the meeting (→ Simulator), and mark what happened.
// 3. Past lists re-open for free; "Email me these investors" sends the whole list.
import { PageHeader } from "@/components/layout/PageHeader";
import { trackFirstResult } from "@/lib/funnel";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Loader2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { type AgentRun, countryName, investorAgent, type RunSummary, STAGES } from "@/lib/investor-agent";
import { ConfirmForm } from "./investor-agent/ConfirmForm";
import { Results } from "./investor-agent/Results";

export default function InvestorAgentPage() {
  const [params, setParams] = useSearchParams();
  const runId = params.get("run");
  const [run, setRun] = useState<AgentRun | null>(null);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [loadingRun, setLoadingRun] = useState(false);
  const { toast } = useToast();

  const refreshRuns = () => investorAgent.list().then(setRuns).catch(() => { /* list is optional */ });
  useEffect(() => { refreshRuns(); }, []);
  useEffect(() => {
    if (!runId) { setRun(null); return; }
    if (run?.id === runId) return;
    setLoadingRun(true);
    investorAgent.get(runId).then(setRun)
      .catch((e) => { toast({ title: "Couldn't open that list", description: e.message, variant: "destructive" }); setParams({}); })
      .finally(() => setLoadingRun(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId]);

  const opened = (r: AgentRun) => { trackFirstResult("investor-agent"); setRun(r); setParams({ run: r.id }); refreshRuns(); };

  return (
    <div className="space-y-6" data-testid="investor-agent">
      <PageHeader tool="investor-agent" description="Investors ranked by what they've actually backed, the less obvious ones first, with who to contact and what they'll ask." />

      {loadingRun ? (
        <Card className="p-10 text-center text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin inline mr-2" />Opening your list…</Card>
      ) : run ? (
        <Results run={run} onBack={() => setParams({})} onUpdate={(r) => setRun((cur) => cur && { ...cur, results: cur.results.map((x) => (x.id === r.id ? r : x)) })} />
      ) : (
        <ConfirmForm onFound={opened} />
      )}

      {runs.length > 0 && !run && (
        <Card className="p-5 space-y-3" data-testid="agent-history">
          <h2 className="font-semibold">Your lists</h2>
          <ul className="divide-y">
            {runs.slice(0, 20).map((r) => (
              <li key={r.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-medium">{r.criteria.sector} · {STAGES.find((s) => s.value === r.criteria.stage)?.label} · {countryName(r.criteria.country)}</div>
                  <div className="text-xs text-muted-foreground truncate max-w-[70vw] md:max-w-xl">{new Date(r.created_at).toLocaleDateString()} · {r.names.join(", ")}</div>
                </div>
                <Button size="sm" variant="outline" className="min-h-[40px]" onClick={() => setParams({ run: r.id })}>Open</Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
