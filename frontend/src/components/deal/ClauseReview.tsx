// ── Clause by clause: rating (from the numbers), plain English, and the document's words ──
import { useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Info, XCircle } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { RATING_LABEL, type ClauseCheck, type Rating } from "@/lib/deal-clauses";
import type { AiClause } from "@/lib/deal-room";

const TONE: Record<Rating, { cls: string; Icon: typeof Info }> = {
  walk_away: { cls: "text-red-700 bg-red-500/10 border-red-500/30 dark:text-red-400", Icon: XCircle },
  negotiable: { cls: "text-amber-700 bg-amber-500/10 border-amber-500/30 dark:text-amber-400", Icon: AlertTriangle },
  standard: { cls: "text-emerald-700 bg-emerald-500/10 border-emerald-500/30 dark:text-emerald-400", Icon: CheckCircle2 },
  info: { cls: "text-sky-700 bg-sky-500/10 border-sky-500/30 dark:text-sky-400", Icon: Info },
};

export function RatingBadge({ rating }: { rating: Rating }) {
  const { cls, Icon } = TONE[rating];
  return <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-black uppercase tracking-wide", cls)}><Icon className="h-3 w-3" />{RATING_LABEL[rating]}</span>;
}

export function ClauseReview({ checks, aiClauses, missing }: { checks: ClauseCheck[]; aiClauses: AiClause[]; missing: string[] }) {
  const byTopic = new Map<string, AiClause[]>();
  for (const c of aiClauses) byTopic.set(c.topic, [...(byTopic.get(c.topic) ?? []), c]);
  const extra = aiClauses.filter((c) => !checks.some((k) => k.key === c.topic));

  return (
    <div className="space-y-3">
      {checks.length === 0 && extra.length === 0 && <p className="text-xs text-muted-foreground">Enter or upload the terms to see each clause checked.</p>}
      {checks.map((k) => <ClauseCard key={k.key} check={k} quotes={byTopic.get(k.key) ?? []} />)}
      {extra.length > 0 && (
        <Card className="p-4 space-y-3">
          <h4 className="text-xs font-black uppercase tracking-wide text-muted-foreground">Other clauses in the document</h4>
          {extra.map((c, n) => (
            <div key={n} className="space-y-1 text-xs border-t border-border/40 pt-2 first:border-0 first:pt-0">
              {c.unusual && <span className="text-[10px] font-black uppercase text-amber-600">Unusual · </span>}
              <span className="font-bold">{c.plain}</span>
              {c.why && <p className="text-muted-foreground">Why investors ask: {c.why}</p>}
              {c.quote && <blockquote className="border-l-2 pl-2 italic text-muted-foreground">“{c.quote}”</blockquote>}
            </div>
          ))}
        </Card>
      )}
      {missing.length > 0 && (
        <Card className="p-4 border-amber-500/30 bg-amber-500/5">
          <h4 className="text-xs font-black mb-1">The document doesn't say</h4>
          <ul className="list-disc pl-4 text-xs text-muted-foreground space-y-0.5">{missing.map((m) => <li key={m}>{m}</li>)}</ul>
          <p className="text-[11px] text-muted-foreground mt-2">Ask the investor to put these in writing before you sign.</p>
        </Card>
      )}
    </div>
  );
}

function ClauseCard({ check: k, quotes }: { check: ClauseCheck; quotes: AiClause[] }) {
  const [open, setOpen] = useState(k.rating === "walk_away");
  const unusual = quotes.some((q) => q.unusual);
  return (
    <Card className="p-0 overflow-hidden" data-testid={`clause-${k.key}`}>
      <button type="button" onClick={() => setOpen((o) => !o)} className="w-full flex items-start gap-3 p-3 text-left hover:bg-secondary/30">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-black">{k.title}</span>
            <RatingBadge rating={k.rating} />
            {unusual && <span className="text-[10px] font-black uppercase text-amber-600">Unusual wording</span>}
          </div>
          <p className="text-xs text-muted-foreground mt-0.5 truncate">{k.value}</p>
        </div>
        {open ? <ChevronUp className="h-4 w-4 shrink-0 mt-1" /> : <ChevronDown className="h-4 w-4 shrink-0 mt-1" />}
      </button>
      {open && (
        <div className="px-3 pb-3 space-y-2 text-xs">
          <p><b>What it means:</b> {k.plain}</p>
          <p className="text-muted-foreground"><b className="text-foreground">Why investors ask:</b> {k.why}</p>
          <p className="text-muted-foreground"><b className="text-foreground">What's normal:</b> {k.normal}</p>
          {k.ask && <p className="rounded-md bg-primary/5 border border-primary/15 px-2 py-1.5"><b>Ask for:</b> {k.ask}{k.trade && <><br /><b>Fair trade to offer:</b> {k.trade}</>}</p>}
          {quotes.map((q, n) => (
            <blockquote key={n} className="border-l-2 pl-2 italic text-muted-foreground">“{q.quote}”{q.plain && <span className="not-italic block mt-0.5">→ {q.plain}</span>}</blockquote>
          ))}
        </div>
      )}
    </Card>
  );
}
