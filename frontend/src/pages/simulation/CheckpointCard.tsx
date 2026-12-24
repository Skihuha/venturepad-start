// ── The programme's pitch, in place of the lobby (/simulation?checkpoint=<id>) ──
// The hub's cohort pitches at the start, halfway and the end. The server fixes the investor,
// stage and difficulty so the scores can be compared, and only the first try counts.
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { GSpeechBubble } from "@/components/g/GSpeechBubble";
import { Loading } from "@/components/cohort/Parts";
import { G_COHORT } from "@/content/g-copy";
import { cohortCall, errorText, type Point } from "@/lib/cohort";
import { difficultyOptions, stageOptions } from "./simulationConstants";

const TITLE: Record<Point, string> = { baseline: "Starting pitch", midpoint: "Halfway pitch", final: "Final pitch" };

export default function CheckpointCard({ id, starting, onStart }: { id: string; starting: boolean; onStart: () => void }) {
  const { data: c, error } = useQuery({ queryKey: ["cohort-checkpoint", id], queryFn: () => cohortCall<{ id: string; key: Point; stage: string; difficulty: string }>("checkpoint", { checkpoint_id: id }), retry: false });
  const name = (list: { value: string; label: string }[], v: string) => list.find((o) => o.value === v)?.label ?? v;
  return (
    <div className="mx-auto max-w-lg space-y-4 px-1 py-4" data-testid="checkpoint-card">
      <Link to="/programme" className="inline-flex min-h-10 items-center text-sm font-semibold text-accent">Back to My programme</Link>
      {error ? <Card className="p-5"><h1 className="text-xl font-extrabold">This pitch isn't open</h1><p className="mt-2 text-sm">{errorText(error)}</p></Card> : !c ? <Loading what="your pitch" /> : (
        <Card className="space-y-4 p-5">
          <div><p className="text-sm font-semibold text-muted-foreground">Programme pitch</p><h1 className="text-2xl font-extrabold">{TITLE[c.key]}</h1></div>
          <GSpeechBubble message={G_COHORT.checkpoint} />
          <ul className="ml-5 list-disc space-y-1 text-sm">
            <li>{name(stageOptions, c.stage)} stage, {name(difficultyOptions, c.difficulty).toLowerCase()} questions, with time limits. The same for every founder and every programme pitch.</li>
            <li>About 15 minutes. Find a quiet place first.</li>
            <li>Only your first try counts. Practise as often as you like in the <Link to="/simulation" className="font-semibold text-accent">Pitch Simulator</Link> before you start.</li>
            <li>It uses 1 pitch practice from your programme's package.</li>
            <li>Your programme sees the score and your weak subjects only if you share your progress. It never sees what you said.</li>
          </ul>
          <Button className="h-12 w-full" disabled={starting} onClick={onStart} data-testid="checkpoint-start">{starting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Start the pitch</Button>
        </Card>
      )}
    </div>
  );
}
