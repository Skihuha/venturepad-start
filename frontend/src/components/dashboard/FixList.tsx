// ── Home: everything worth fixing, biggest first (lib/fix-first.ts) ──────────
import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Circle, CheckCircle2 } from "@/components/icons";
import { LoadError } from "@/components/layout/LoadError";
import type { Fixes } from "@/hooks/use-fixes";
import type { FixItem, FixSource } from "@/lib/fix-first";

const SOURCE: Record<FixSource, string> = { sim: "Pitch Simulator", deck: "Deck Doctor", dna: "Founder DNA" };
const from = (f: FixItem) => f.sources.map((s) => SOURCE[s]).join(" and ");
const FIRST = 5;

export function FixList({ fixes }: { fixes: Fixes }) {
  const [all, setAll] = useState(false);
  const { items, todo, busy, undo, failed, setDone } = fixes;
  if (fixes.error) return <LoadError what="what to fix" onRetry={fixes.retry} />;
  return (
    <div id="fix-first" data-testid="fix-first">
      {items.length > 0 ? (
        <ul className="divide-y divide-border">
          {(all ? items : items.slice(0, FIRST)).map((f) => (
            <li key={f.id} className="flex items-start gap-1 py-1">
              {f.dnaId && (
                <button type="button" onClick={() => setDone(f.dnaId!, f.title, true)} disabled={busy === f.dnaId} aria-label={`Mark as done: ${f.title}`}
                  className="-ml-2 inline-flex h-11 w-11 shrink-0 items-center justify-center text-muted-foreground hover:text-emerald-600"><Circle className="h-5 w-5" /></button>
              )}
              <Link to={f.href} className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-3 rounded-md py-1.5 hover:bg-foreground/5">
                <span className="min-w-0">
                  <span className="block text-sm font-medium leading-snug">{f.title}</span>
                  {f.detail && <span className="mt-0.5 block text-sm text-muted-foreground">{f.detail}</span>}
                  <span className="mt-0.5 block text-xs text-muted-foreground">{from(f)}</span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      ) : fixes.checked && (
        <p className="flex items-start gap-2 text-sm"><CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" /> Nothing big left from your last results. Run them again after your next change.</p>
      )}
      {items.length > FIRST && <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} className="min-h-11 text-sm font-medium text-accent">{all ? "Show fewer" : `Show ${items.length - FIRST} more`}</button>}
      {failed && <p role="alert" className="mt-2 text-sm text-destructive">That didn't save. Try again.</p>}
      {undo && (
        <p className="mt-2 text-sm text-muted-foreground" role="status">Done: {undo.title}{" "}
          <button type="button" onClick={() => setDone(undo.id, undo.title, false)} className="min-h-[40px] font-medium text-accent">Undo</button>
        </p>
      )}
      {todo.length > 0 && (
        <p className="mt-2 text-sm text-muted-foreground">Not checked yet:{" "}
          {todo.map((t, n) => <span key={t.href}>{n > 0 && " · "}<Link to={t.href} className="inline-flex min-h-[40px] items-center font-medium text-accent">{t.label}</Link></span>)}
        </p>
      )}
    </div>
  );
}
