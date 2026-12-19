// ── Admin › Funnel: is Founder DNA v4 working? ───────────────────────────────
// "Is this you?" ratings per archetype and version, where people stop in the quiz
// (v3 against v4), and the share of new visitors who get v4 (app setting
// dna_v4_share, written only through admin_set_setting).
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/lib/supabase";

interface Quality {
  days: number;
  ratings: Array<{ archetype: string | null; bank_version: number; n: number; avg: number }>;
  steps: Array<{ event: string; version: string; chapter: string | null; people: number }>;
}
const STEP_NAMES: Record<string, string> = {
  dna_started: "Started", dna_context_done: "Told us their stage", dna_chapter_done: "Finished chapter",
  dna_story_done: "Wrote a story", dna_gate_shown: "Reached sign-up", dna_report_viewed: "Saw a report", dna_counter_clicked: "Opened a tool from the report",
};

export default function AdminDnaQuality({ days }: { days: number }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["admin-dna-quality", days],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_dna_quality" as never, { _days: days } as never);
      if (error) throw error;
      return data as unknown as Quality;
    },
  });
  const share = useQuery({
    queryKey: ["dna-v4-share"],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data } = await (supabase.from("app_settings" as any) as any).select("value").eq("key", "dna_v4_share").maybeSingle();
      return typeof data?.value === "number" ? data.value as number : 50;
    },
  });
  const [value, setValue] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => { if (share.data !== undefined) setValue(String(share.data)); }, [share.data]);
  const save = async () => {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0 || n > 100) { setMsg("A whole number from 0 to 100."); return; }
    const { error } = await supabase.rpc("admin_set_setting", { _key: "dna_v4_share", _value: n } as never);
    setMsg(error ? error.message : "Saved. New visitors get the new split; people mid-quiz keep their version.");
    if (!error) qc.invalidateQueries({ queryKey: ["dna-v4-share"] });
  };

  const versions = ["3", "4"];
  const steps = Object.keys(STEP_NAMES);
  const count = (event: string, v: string, chapter?: string) =>
    (q.data?.steps ?? []).filter((s) => s.event === event && s.version === v && (chapter === undefined || s.chapter === chapter)).reduce((a, s) => a + Number(s.people), 0);

  return (
    <Card className="p-4 sm:p-5 space-y-4" data-testid="admin-dna-quality">
      <div>
        <h2 className="font-bold">Founder DNA: v3 against v4</h2>
        <p className="text-xs text-muted-foreground">People counted once per step. Ratings are the founder's own "Is this you?" (1 to 5).</p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm">
          <span className="block text-xs font-bold text-muted-foreground">New visitors on v4 (%)</span>
          <Input inputMode="numeric" className="w-24 h-10" value={value} onChange={(e) => { setValue(e.target.value); setMsg(""); }} aria-label="Share of new visitors on v4" />
        </label>
        <Button className="h-10" onClick={() => void save()}>Save</Button>
        {msg && <p className="text-xs text-muted-foreground w-full" role="status">{msg}</p>}
      </div>
      {q.isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : q.error ? (
        <p className="text-sm text-destructive">Couldn't load: {(q.error as Error).message}</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1 pr-2">Step</th>{versions.map((v) => <th key={v} className="py-1 px-2 text-right">v{v}</th>)}</tr></thead>
              <tbody>
                {steps.flatMap((e) => e === "dna_chapter_done"
                  ? ["1", "2", "3"].map((c) => (
                      <tr key={`${e}${c}`} className="border-t"><td className="py-1.5 pr-2">{STEP_NAMES[e]} {c}</td>{versions.map((v) => <td key={v} className="py-1.5 px-2 text-right tabular-nums">{v === "3" ? "–" : count(e, v, c)}</td>)}</tr>
                    ))
                  : [<tr key={e} className="border-t"><td className="py-1.5 pr-2">{STEP_NAMES[e]}</td>{versions.map((v) => <td key={v} className="py-1.5 px-2 text-right tabular-nums">{count(e, v)}</td>)}</tr>])}
              </tbody>
            </table>
          </div>
          <div className="space-y-1">
            <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">"Is this you?" by founder type</h3>
            {!q.data?.ratings.length ? <p className="text-sm text-muted-foreground">No ratings in this period yet.</p> : (
              <ul className="text-sm divide-y">
                {q.data.ratings.map((r, i) => (
                  <li key={i} className="flex justify-between py-1.5"><span>{r.archetype ?? "Unknown"} · v{r.bank_version}</span><span className="tabular-nums">{Number(r.avg).toFixed(1)} from {r.n}</span></li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </Card>
  );
}
