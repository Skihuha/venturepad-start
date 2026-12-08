import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Save, Scale, FlaskConical, CheckCircle2, XCircle, ChevronDown } from "@/components/icons";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

// ── Investor Simulator admin ─────────────────────────────────────────────────
// • Weights: how much each area counts at each stage. Drives how many questions
//   the investor spends there and the meeting score. Must add up to 100.
// • Quality checks: nightly runs where an AI founder plays a full meeting
//   (sim-eval Edge Function). Shows which checks failed and the transcript.

const STAGES = [
  { key: "pre_seed", label: "Pre-seed" },
  { key: "seed", label: "Seed" },
  { key: "series_a", label: "Series A" },
  { key: "series_b", label: "Series B" },
] as const;
type StageKey = (typeof STAGES)[number]["key"];

// Same order and labels as the engine's meeting arc (supabase/functions/_shared/sim-engine.ts).
const ARC: Record<StageKey, [string, string][]> = {
  pre_seed: [["problem_insight", "Problem & insight"], ["early_signal", "Early signals"], ["market", "Market"], ["founder_team", "Founder & team"], ["vision", "The dream"], ["ask", "The ask"]],
  seed: [["traction", "Traction"], ["customers_gtm", "Customers & go-to-market"], ["unit_economics", "Unit economics"], ["team", "Team"], ["market", "Market"], ["round", "The round"]],
  series_a: [["growth_metrics", "Growth metrics"], ["unit_economics", "Unit economics"], ["gtm_efficiency", "Efficiency of growth"], ["moat", "Moat"], ["team", "Team"], ["plan", "Round & plan"]],
  series_b: [["scale_metrics", "Scale metrics"], ["efficiency", "Efficiency"], ["market_position", "Market position"], ["org", "Organisation"], ["profitability", "Path to profitability"], ["plan", "Round & plan"]],
};

const CHECK_LABEL: Record<string, string> = {
  no_failures: "No AI failures",
  no_repeated_questions: "Never repeats a question",
  opens_with_what_you_do: "Opens with \"what do you do\"",
  follows_stage_arc: "Follows the stage's order",
  re_asks_at_most_once: "Re-asks at most once per area",
  short_replies: "Short, human replies",
  one_question_at_a_time: "One question at a time",
  reaches_an_ending: "Reaches a decision",
  pushes_back_on_vagueness: "Pushes back on vague answers",
};

interface EvalRun {
  id: string; created_at: string; stage: string; profile: string; passed: boolean;
  checks: Record<string, { pass: boolean; detail: unknown }>;
  transcript: { speaker: "founder" | "persona"; content: string }[];
  model_info: Record<string, unknown>;
}

function WeightsEditor() {
  const queryClient = useQueryClient();
  const [stage, setStage] = useState<StageKey>("seed");
  const [draft, setDraft] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["simWeights"],
    queryFn: async () => {
      const { data, error } = await supabase.from("sim_weights").select("stage, dim_key, weight, updated_at");
      if (error) throw error;
      return data as { stage: StageKey; dim_key: string; weight: number; updated_at: string }[];
    },
  });

  useEffect(() => {
    if (!data) return;
    setDraft(Object.fromEntries(ARC[stage].map(([k]) => [k, data.find((r) => r.stage === stage && r.dim_key === k)?.weight ?? 0])));
  }, [data, stage]);

  const total = useMemo(() => Object.values(draft).reduce((a, b) => a + (Number(b) || 0), 0), [draft]);
  const saved = useMemo(() => Object.fromEntries((data ?? []).filter((r) => r.stage === stage).map((r) => [r.dim_key, r.weight])), [data, stage]);
  const dirty = ARC[stage].some(([k]) => (saved[k] ?? 0) !== draft[k]);

  const save = async () => {
    if (total !== 100) return;
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    const rows = ARC[stage].map(([k]) => ({ stage, dim_key: k, weight: draft[k], updated_at: new Date().toISOString(), updated_by: user?.id ?? null }));
    const { error } = await supabase.from("sim_weights").upsert(rows, { onConflict: "stage,dim_key" });
    setSaving(false);
    if (error) { toast.error(`Couldn't save: ${error.message}`); return; }
    toast.success("Saved — new meetings use these weights");
    queryClient.invalidateQueries({ queryKey: ["simWeights"] });
  };

  return (
    <Card className="p-4 sm:p-6 space-y-4">
      <div>
        <h2 className="flex items-center gap-2 font-bold text-lg"><Scale className="h-5 w-5 text-primary" /> What investors weigh</h2>
        <p className="text-sm text-muted-foreground mt-1">
          How much each area counts at each stage. A higher weight means more questions on it and a bigger share of the score. 0 skips the area. Changes apply to meetings started after you save.
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5" role="tablist">
        {STAGES.map((s) => (
          <button key={s.key} role="tab" aria-selected={stage === s.key} onClick={() => setStage(s.key)}
            className={cn("text-sm font-semibold px-3 py-1.5 rounded-full border", stage === s.key ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted")}>
            {s.label}
          </button>
        ))}
      </div>
      {isLoading ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        : error ? <p className="text-sm text-destructive">Couldn't load the weights: {(error as Error).message}</p>
        : (
          <div className="space-y-3">
            {ARC[stage].map(([k, label], i) => (
              <div key={k} className="grid grid-cols-[1fr_auto] sm:grid-cols-[180px_1fr_72px] gap-x-3 gap-y-1 items-center">
                <label htmlFor={`w-${k}`} className="text-sm font-medium"><span className="text-muted-foreground tabular-nums mr-1.5">{i + 1}.</span>{label}</label>
                <input type="range" min={0} max={60} value={draft[k] ?? 0} onChange={(e) => setDraft((d) => ({ ...d, [k]: Number(e.target.value) }))}
                  className="col-span-2 sm:col-span-1 row-start-2 sm:row-start-auto accent-primary" aria-label={`${label} weight slider`} />
                <input id={`w-${k}`} type="number" min={0} max={100} value={draft[k] ?? 0}
                  onChange={(e) => setDraft((d) => ({ ...d, [k]: Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))) }))}
                  className="w-[72px] h-9 rounded-[8px] border bg-background px-2 text-sm text-right tabular-nums col-start-2 row-start-1 sm:col-start-auto sm:row-start-auto" />
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t">
              <p className={cn("text-sm font-bold", total === 100 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400")}>
                Total {total}/100{total !== 100 && ` — ${total > 100 ? "take away" : "add"} ${Math.abs(100 - total)}`}
              </p>
              <Button onClick={save} disabled={saving || total !== 100 || !dirty} className="gap-2">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save {STAGES.find((s) => s.key === stage)?.label}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">The order is the order the investor goes through after "what do you do".</p>
          </div>
        )}
    </Card>
  );
}

function EvalRuns() {
  const [open, setOpen] = useState<string | null>(null);
  const { data, isLoading, error } = useQuery({
    queryKey: ["simEvalRuns"],
    queryFn: async () => {
      const { data, error } = await supabase.from("sim_eval_runs").select("*").order("created_at", { ascending: false }).limit(20);
      if (error) throw error;
      return data as EvalRun[];
    },
  });
  const passRate = data?.length ? Math.round((data.filter((r) => r.passed).length / data.length) * 100) : null;

  return (
    <Card className="p-4 sm:p-6 space-y-4">
      <div>
        <h2 className="flex items-center gap-2 font-bold text-lg"><FlaskConical className="h-5 w-5 text-primary" /> Nightly quality checks</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Each night an AI founder (strong, vague, overconfident, first-timer or rambling) plays a full meeting.
          {passRate !== null && <> Last {data!.length} runs: <b>{passRate}% passed</b>.</>}
        </p>
      </div>
      {isLoading ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        : error ? <p className="text-sm text-destructive">Couldn't load runs: {(error as Error).message}</p>
        : !data?.length ? <p className="text-sm text-muted-foreground">No runs yet. The first one runs tonight.</p>
        : (
          <div className="divide-y">
            {data.map((r) => (
              <div key={r.id} className="py-3">
                <button onClick={() => setOpen(open === r.id ? null : r.id)} className="w-full flex items-center gap-3 text-left" aria-expanded={open === r.id}>
                  {r.passed ? <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" /> : <XCircle className="h-5 w-5 text-red-500 shrink-0" />}
                  <span className="flex-1 min-w-0">
                    <span className="text-sm font-semibold capitalize">{r.profile.replace("_", " ")} founder · {STAGES.find((s) => s.key === r.stage)?.label ?? r.stage}</span>
                    <span className="block text-xs text-muted-foreground">
                      {new Date(r.created_at).toLocaleString()} · {String(r.model_info?.questions ?? "?")} questions · score {String(r.model_info?.score ?? "?")}
                      {!r.passed && ` · failed: ${Object.entries(r.checks).filter(([, c]) => !c.pass).map(([k]) => CHECK_LABEL[k] ?? k).join(", ")}`}
                    </span>
                  </span>
                  <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", open === r.id && "rotate-180")} />
                </button>
                {open === r.id && (
                  <div className="mt-3 grid md:grid-cols-2 gap-4">
                    <ul className="space-y-1.5 text-sm">
                      {Object.entries(r.checks).map(([k, c]) => (
                        <li key={k} className="flex gap-2">
                          {c.pass ? <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" /> : <XCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />}
                          <span>{CHECK_LABEL[k] ?? k}
                            {!c.pass && c.detail && <span className="block text-xs text-muted-foreground break-words">{typeof c.detail === "string" ? c.detail : JSON.stringify(c.detail)}</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <div className="max-h-80 overflow-y-auto rounded-[8px] border bg-muted/30 p-3 space-y-2 text-xs">
                      {r.transcript.map((t, i) => (
                        <p key={i}><b className={t.speaker === "persona" ? "text-primary" : ""}>{t.speaker === "persona" ? "Investor" : "Founder"}:</b> {t.content}</p>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
    </Card>
  );
}

export default function AdminSimulatorPage() {
  return (
    <div className="max-w-4xl mx-auto w-full space-y-5 py-6 pb-12">
      <div>
        <h1 className="text-2xl font-black">Investor Simulator</h1>
        <p className="text-sm text-muted-foreground">Tune what the investor weighs, and check the meetings stay human.</p>
      </div>
      <WeightsEditor />
      <EvalRuns />
    </div>
  );
}
