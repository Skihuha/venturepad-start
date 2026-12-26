// ── "Fix this first": the biggest gap across Founder DNA, deck and pitch ─────
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Circle, CheckCircle2 } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { LoadError } from "@/components/layout/LoadError";
import { supabase } from "@/lib/supabase";
import { loadFixInput, rankFixes, unchecked, type FixItem, type FixSource } from "@/lib/fix-first";

const SOURCE: Record<FixSource, string> = { sim: "Pitch Simulator", deck: "Deck Doctor", dna: "Founder DNA" };
const from = (f: FixItem) => f.sources.map((s) => SOURCE[s]).join(" and ");

export function FixFirst() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["fix-first"], queryFn: loadFixInput, staleTime: 60_000 });
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ id: string; title: string } | null>(null);
  // "See what to fix first" on a debrief lands here once the card has loaded.
  useEffect(() => { if (q.data && window.location.hash === "#fix-first") document.getElementById("fix-first")?.scrollIntoView({ block: "center" }); }, [q.data]);
  if (q.isLoading) return null;
  if (q.isError) return <Card className="p-4" data-testid="fix-first"><LoadError what="what to fix first" onRetry={() => q.refetch()} /></Card>;
  const i = q.data!;
  // Nothing checked yet: "Your next step" above already says where to start.
  if (!i.dna.length && !i.deck && !i.sim) return null;
  const items = rankFixes(i), [top, ...rest] = items;
  const todo = unchecked({ dnaAny: i.dna.length > 0, deck: i.deck, sim: i.sim });
  const setDone = async (id: string, title: string, done: boolean) => {
    setBusy(id);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase.from("dna_fixes" as any) as any).update({ done_at: done ? new Date().toISOString() : null }).eq("id", id);
    if (!error) setUndo(done ? { id, title } : null);
    await qc.invalidateQueries({ queryKey: ["fix-first"] });
    setBusy(null);
  };
  return (
    <Card className="p-4 sm:p-5" id="fix-first" data-testid="fix-first">
      <p className="text-xs font-semibold text-muted-foreground">Fix this first</p>
      {top ? (
        <>
          <div className="mt-2 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-lg font-semibold leading-snug">{top.title}</p>
              {top.detail && <p className="mt-1 text-sm leading-relaxed">{top.detail}</p>}
              <p className="mt-1 text-sm text-muted-foreground">{top.why} <span className="whitespace-nowrap">({from(top)})</span></p>
            </div>
            <div className="flex gap-2 shrink-0">
              {top.dnaId && <button type="button" onClick={() => setDone(top.dnaId!, top.title, true)} disabled={busy === top.dnaId} className="min-h-11 rounded-lg border border-border px-4 text-sm font-semibold">Done</button>}
              <Link to={top.href} className="inline-flex flex-1 sm:flex-none min-h-11 items-center justify-center gap-1.5 rounded-md border border-border px-4 text-sm font-medium hover:bg-foreground/5">{top.cta} <ArrowRight className="h-4 w-4" /></Link>
            </div>
          </div>
          {rest.length > 0 && (
            <ul className="mt-4 border-t border-border divide-y divide-border">
              {(all ? rest : rest.slice(0, 3)).map((f) => (
                <li key={f.id} className="flex items-center gap-1 py-1">
                  {f.dnaId && (
                    <button type="button" onClick={() => setDone(f.dnaId!, f.title, true)} disabled={busy === f.dnaId} aria-label={`Mark as done: ${f.title}`}
                      className="shrink-0 -ml-2 h-11 w-11 inline-flex items-center justify-center text-muted-foreground hover:text-emerald-600"><Circle className="h-5 w-5" /></button>
                  )}
                  <Link to={f.href} className="flex min-h-11 flex-1 min-w-0 items-center justify-between gap-3 py-1.5">
                    <span className="min-w-0"><span className="block text-sm font-semibold leading-snug">{f.title}</span>{f.detail && <span className="mt-0.5 block text-sm text-muted-foreground line-clamp-2">{f.detail}</span>}<span className="mt-0.5 block text-xs text-muted-foreground">{from(f)}</span></span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {rest.length > 3 && <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} className="min-h-11 text-sm font-semibold text-accent">{all ? "Show fewer" : `Show ${rest.length - 3} more`}</button>}
        </>
      ) : (
        <p className="mt-2 flex items-start gap-2 text-sm"><CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" /> Nothing big left from your last results. Run them again after your next change.</p>
      )}
      {undo && (
        <p className="mt-2 text-sm text-muted-foreground" role="status">Done: {undo.title}{" "}
          <button type="button" onClick={() => setDone(undo.id, undo.title, false)} className="min-h-[40px] font-semibold text-accent">Undo</button>
        </p>
      )}
      {todo.length > 0 && (
        <p className="mt-2 text-sm text-muted-foreground">Not checked yet:{" "}
          {todo.map((t, n) => <span key={t.href}>{n > 0 && " · "}<Link to={t.href} className="inline-flex min-h-[40px] items-center font-semibold text-accent">{t.label}</Link></span>)}
        </p>
      )}
    </Card>
  );
}
