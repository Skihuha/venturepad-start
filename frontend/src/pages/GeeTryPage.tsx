// ── /gee/try: a practice application for trying MyGee right after install ─────
// Opened from the extension's welcome tab. Looks and behaves like a real funding
// application so MyGee comes on by itself; nothing typed here is saved or sent.
import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

type Q = { id: string; label: string; help?: string; long?: boolean; max?: number; words?: number; type?: string };
const QUESTIONS: Q[] = [
  { id: "company", label: "Company name" },
  { id: "website", label: "Company website", type: "url" },
  { id: "country", label: "Country of incorporation" },
  { id: "raise", label: "How much are you raising?" },
  { id: "describe", label: "Describe your company and what it does", help: "Max 500 characters.", long: true, max: 500 },
  { id: "traction", label: "What traction do you have so far?", help: "Max 150 words.", long: true, words: 150 },
  { id: "why_now", label: "Why now? Why is your team the one to build this?", help: "Max 200 words.", long: true, words: 200 },
];

const wordsIn = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

export default function GeeTryPage() {
  const [values, setValues] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const set = (id: string, v: string) => setValues((x) => ({ ...x, [id]: v }));

  return (
    <div className="max-w-2xl mx-auto px-4 py-8 pb-24 space-y-5">
      <div className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Practice application</p>
        <h1 className="text-2xl font-black tracking-tight">Seed Fund Application (practice)</h1>
        <p className="text-sm text-muted-foreground">
          Try MyGee here before a real application. Click into a box: MyGee shows your answer or three options to pick from.
          Press <kbd className="px-1.5 py-0.5 rounded border border-border text-xs">Tab</kbd> to put one in,
          type <kbd className="px-1.5 py-0.5 rounded border border-border text-xs">//</kbd> for shortcuts, or
          press <kbd className="px-1.5 py-0.5 rounded border border-border text-xs">Alt+Shift+F</kbd> to fill every box.
        </p>
        <p className="text-sm rounded-lg border border-border bg-muted/40 px-3 py-2" data-testid="gee-try-note">
          Practice only: nothing you type here is saved or sent to anyone. Answers MyGee writes here come from your own files; the first one takes one MyGee use, like any application, and covers every box on the page.
        </p>
      </div>

      {done ? (
        <Card className="p-5 space-y-3 text-center" data-testid="gee-try-done">
          <CheckCircle2 className="h-8 w-8 mx-auto text-green-600" />
          <h2 className="font-bold">That's how it works</h2>
          <p className="text-sm text-muted-foreground">Nothing was sent. On a real application, read every answer before you press submit.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button className="h-11" onClick={() => { setValues({}); setDone(false); }}>Try again</Button>
            <Button asChild variant="outline" className="h-11"><Link to="/opportunities">Find a real funding call</Link></Button>
          </div>
        </Card>
      ) : (
        <form
          className="space-y-5"
          onSubmit={(e) => { e.preventDefault(); setDone(true); }}
          aria-label="Seed Fund Application"
        >
          {QUESTIONS.map((q) => {
            const v = values[q.id] ?? "";
            const count = q.words ? `${wordsIn(v)} of ${q.words} words` : q.max ? `${v.length} of ${q.max} characters` : null;
            return (
              <div key={q.id} className="space-y-1.5">
                <label htmlFor={`try-${q.id}`} className="block text-sm font-semibold">{q.label}</label>
                {q.help ? <p id={`try-${q.id}-help`} className="text-xs text-muted-foreground">{q.help}</p> : null}
                {q.long ? (
                  <textarea
                    id={`try-${q.id}`} name={q.id} rows={5} maxLength={q.max}
                    aria-describedby={q.help ? `try-${q.id}-help` : undefined}
                    value={v} onChange={(e) => set(q.id, e.target.value)}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-base"
                  />
                ) : (
                  <input
                    id={`try-${q.id}`} name={q.id} type={q.type ?? "text"}
                    value={v} onChange={(e) => set(q.id, e.target.value)}
                    className="w-full h-11 rounded-md border border-input bg-background px-3 text-base"
                  />
                )}
                {count ? <p className="text-xs text-muted-foreground text-right tabular-nums">{count}</p> : null}
              </div>
            );
          })}
          <Button type="submit" className="h-11 w-full sm:w-auto">Submit practice application</Button>
        </form>
      )}
    </div>
  );
}
