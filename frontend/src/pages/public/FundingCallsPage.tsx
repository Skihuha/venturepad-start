// ── /funding-calls (public): grants and calls open now ───────────────────────
// The same open calls as the signed-in Funding page, closing soonest first. Links go to the
// funder's own page; a call without one isn't shown.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AnswerHead, Loading, NextStep, Wrap } from "@/components/public/blocks";
import { callHref } from "@/lib/opportunity-link";
import { loadOpenCalls, OPEN_CALLS_KEY } from "@/lib/public-calls";
import { daysLeft, fmtDate } from "@/lib/this-week";

const KINDS: [string, string][] = [["grant", "Grants"], ["accelerator", "Accelerators"], ["competition", "Competitions"], ["investor_call", "Investor calls"], ["fellowship", "Fellowships"], ["debt_facility", "Loans"], ["other", "Other"]];

export default function FundingCallsPage() {
  const q = useQuery({ queryKey: OPEN_CALLS_KEY, queryFn: loadOpenCalls, staleTime: 5 * 60_000 });
  const [kind, setKind] = useState<string | null>(null);
  const [shown, setShown] = useState(20);
  if (!q.data) return <Loading error={q.error} retry={() => void q.refetch()} />;
  const all = q.data, soon = all.filter((o) => o.deadline && daysLeft(o.deadline) <= 14).length;
  const rows = all.filter((o) => !kind || o.type === kind);
  return (
    <Wrap testid="funding-calls">
      <AnswerHead title="What funding is open now for African startups?"
        answer={<>VenturePrep lists {all.length} grants, accelerators, competitions and other calls open to African founders today{soon ? `, and ${soon} of them close in the next two weeks` : ""}. Each link goes to the funder's own page.</>} />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Kind of call">
        {[[null, "All"] as const, ...KINDS.filter(([k]) => all.some((o) => o.type === k))].map(([k, l]) => (
          <Button key={l} variant={kind === k ? "default" : "outline"} className="h-10" aria-pressed={kind === k} onClick={() => { setKind(k); setShown(20); }}>{l}</Button>
        ))}
      </div>
      <ul className="space-y-3">
        {rows.slice(0, shown).map((o) => (
          <li key={o.id}><Card className="p-4 space-y-2">
            <h2 className="font-semibold leading-snug">{o.title}</h2>
            <p className="text-sm text-muted-foreground">{[o.organization, o.amount_display].filter(Boolean).join(" · ")}</p>
            {o.description && <p className="text-sm line-clamp-3">{o.description}</p>}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold">{o.deadline ? <>Closes <time dateTime={o.deadline}>{fmtDate(o.deadline)}</time></> : "Open until filled"}</p>
              <Button asChild variant="outline" className="h-10"><a href={callHref(o)!} target="_blank" rel="noopener noreferrer" aria-label={`Open the call: ${o.title}`}>Open the call</a></Button>
            </div>
          </Card></li>
        ))}
      </ul>
      {rows.length > shown && <Button variant="outline" className="w-full h-11" onClick={() => setShown((n) => n + 20)}>Show {Math.min(20, rows.length - shown)} more ({rows.length - shown} left)</Button>}
      <p className="text-sm text-muted-foreground">Dates and rules can change. Read the funder's page before you apply.</p>
      <NextStep line="Want only the calls that fit your sector and country, with a reminder before they close?" label="Sign up free" to="/login?signup=1" />
    </Wrap>
  );
}
