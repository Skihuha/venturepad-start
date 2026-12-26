// ── Admin › Funnel: what founders say about MyGee's answers (admin_gee_answer_feedback) ──
// Asked in the extension after the 5th, 25th and 75th answer a founder uses.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { supabase } from "@/lib/supabase";

const VERDICTS: Array<[string, string]> = [["good", "Spot on"], ["mixed", "Some miss"], ["poor", "Not good"]];
const REASONS: Record<string, string> = {
  generic: "Too generic", off_topic: "Off the question", missing_key_point: "Missed the key point", wrong_facts: "Wrong or old facts",
  too_long: "Too long", too_short: "Too short", not_my_voice: "Doesn't sound like them",
};
interface Summary { replies: number; people: number; verdicts: Record<string, number>; reasons: Record<string, number>; notes: Array<{ verdict: string; note: string; at: string }> }

export function AdminGeeFeedback({ days }: { days: number }) {
  const [all, setAll] = useState(false);
  const q = useQuery({
    queryKey: ["admin-gee-answer-feedback", days],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_gee_answer_feedback" as never, { _since: new Date(Date.now() - days * 86_400_000).toISOString() } as never);
      if (error) throw error;
      return data as unknown as Summary;
    },
  });
  const s = q.data;
  const reasons = Object.entries(s?.reasons ?? {}).sort((a, b) => b[1] - a[1]);
  const notes = (s?.notes ?? []).slice(0, all ? 30 : 5);
  return (
    <Card className="p-4 sm:p-5 space-y-3" data-testid="admin-gee-answer-feedback">
      <h2 className="font-semibold">MyGee's answers: what founders say</h2>
      <p className="text-sm text-muted-foreground">Asked in the extension after a founder's 5th, 25th and 75th answer. Their reasons and note become wishes MyGee follows in every later answer.</p>
      {q.isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : q.error ? <p className="text-sm text-destructive">Couldn't load this.</p> : !s?.replies ? (
        <p className="text-sm text-muted-foreground">No replies in this period yet.</p>
      ) : (
        <>
          <p className="text-sm">{s.replies} {s.replies === 1 ? "reply" : "replies"} from {s.people} {s.people === 1 ? "founder" : "founders"}</p>
          <ul className="text-sm space-y-1">
            {VERDICTS.map(([k, label]) => <li key={k} className="flex justify-between"><span>{label}</span><span className="tabular-nums">{s.verdicts[k] ?? 0}</span></li>)}
          </ul>
          {reasons.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold mb-1">What to change</h3>
              <ul className="text-sm space-y-1">
                {reasons.map(([k, n]) => <li key={k} className="flex justify-between"><span>{REASONS[k] ?? k}</span><span className="tabular-nums">{n}</span></li>)}
              </ul>
            </div>
          )}
          {notes.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold mb-1">In their words</h3>
              <ul className="text-sm space-y-2">
                {notes.map((n, i) => <li key={i} className="border-l-2 pl-2">"{n.note}" <span className="text-muted-foreground text-xs">· {VERDICTS.find((v) => v[0] === n.verdict)?.[1]}</span></li>)}
              </ul>
              {(s.notes.length > 5) && <button type="button" className="text-sm underline mt-2 min-h-[40px]" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${s.notes.length}`}</button>}
            </div>
          )}
        </>
      )}
    </Card>
  );
}
