// Investor Match, step 2: the list, grouped by how close each investor is to you.
import { EmailReportButton } from "@/components/email/EmailReportButton";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Download, Loader2, Plus } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { downloadText } from "@/lib/deck-export";
import { RaisingLikeYouTeaser } from "@/components/market-intel/RaisingLikeYou";
import { useInvestorCRMStore } from "@/stores/investor-crm-store";
import { type AgentNote, type AgentResult, type AgentRun, countryName, fmtUsd, investorAgent, resultsCsv, STAGES } from "@/lib/investor-agent";
import { GSpeechBubble } from "@/components/g/GSpeechBubble";
import { G_RESULTS } from "@/content/g-copy";
import { InvestorCard } from "./InvestorCard";
import { SectorMap, groupTitle } from "./SectorMap";
import { trackerEntry } from "./shared";

// ── Step 2: results ────────────────────────────────────────────────────────
export function Results({ run, onBack, onUpdate }: { run: AgentRun; onBack: () => void; onUpdate: (r: AgentResult) => void }) {
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState<Map<string, AgentNote>>(new Map());
  const started = useRef(new Set<string>());

  useEffect(() => {
    investorAgent.notes(run.id).then((ns) => setNotes(new Map(ns.map((n) => [n.investor_id, n])))).catch(() => { /* optional */ });
  }, [run.id]);
  const patchNote = (id: string, patch: Partial<AgentNote>) => setNotes((m) => {
    const n = new Map(m);
    n.set(id, { investor_id: id, status: null, note: null, drafts: null, prep: null, practise_at: null, ...m.get(id), ...patch });
    return n;
  });

  const enrichOne = async (id: string) => {
    setBusy((b) => new Set(b).add(id));
    try { onUpdate(await investorAgent.enrich(run.id, id)); } catch { /* keep what we have */ }
    setBusy((b) => { const n = new Set(b); n.delete(id); return n; });
  };
  // Read each investor's website (team, their own words, emails) one at a time — the AI has a rate limit.
  useEffect(() => {
    const todo = run.results.filter((r) => !r.enriched && !started.current.has(r.id));
    if (!todo.length) return;
    todo.forEach((r) => started.current.add(r.id));
    let i = 0;
    const next = async (): Promise<void> => {
      const r = todo[i++];
      if (!r) return;
      await enrichOne(r.id);
      return next();
    };
    next();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run.id]);

  const navigate = useNavigate();
  const { toast } = useToast();
  const { addInvestor, loadFromAPI } = useInvestorCRMStore();
  const [addingAll, setAddingAll] = useState(false);
  const addAll = async () => {
    setAddingAll(true);
    await loadFromAPI().catch(() => {});
    const have = new Set(useInvestorCRMStore.getState().investors.map((i) => i.investor_listing_id).filter(Boolean));
    let added = 0;
    for (const r of run.results) {
      if (have.has(r.id)) continue;
      try { await addInvestor(trackerEntry(r, notes.get(r.id))); added++; } catch { /* keep going */ }
    }
    setAddingAll(false);
    toast({ title: added ? `Added ${added} to your investor tracker` : "They're all in your tracker already", description: "Your drafts go with them." });
    navigate("/crm");
  };
  const cr = run.criteria;
  const exportCsv = () => downloadText(`investors-${cr.sector.replace(/\W+/g, "-").toLowerCase()}-${run.created_at.slice(0, 10)}.csv`, resultsCsv(run.results), "text/csv");
  const paid = run.results.filter((r) => !r.free);
  const free = run.results.filter((r) => r.free);

  return (
    <div className="space-y-4" data-testid="agent-results">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" className="gap-1 -ml-2 min-h-[40px]" onClick={onBack}><ArrowLeft className="h-4 w-4" /> New search</Button>
        <div className="flex flex-wrap gap-2">
          <EmailReportButton kind="agent" id={run.id} meLabel="Email me these investors" shareLabel="Send to my team"
            shareNote="To a co-founder or teammate. They get every investor in full — why they fit, who to contact, intro paths and your drafts — plus a spreadsheet." />
          <Button variant="outline" size="sm" className="gap-1 min-h-[40px]" onClick={exportCsv} data-testid="agent-export"><Download className="h-4 w-4" /> CSV</Button>
          <Button size="sm" className="gap-1 min-h-[40px]" onClick={addAll} disabled={addingAll} data-testid="agent-add-all">
            {addingAll ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Add all to tracker
          </Button>
        </div>
      </div>
      {run.results.length > 0 && <GSpeechBubble message={G_RESULTS.investorsReady} reaction="look" announce testId="g-investors-ready" />}
      <Card className="p-4 text-sm space-y-1">
        <p>Your <b>{paid.length}</b> best-fit investor{paid.length === 1 ? "" : "s"} for <b>{cr.sector}</b> · {STAGES.find((s) => s.value === cr.stage)?.label} · {countryName(cr.country)}
          {cr.raise_usd ? <> · raising {fmtUsd(cr.raise_usd)}</> : null}{free.length ? <>, plus {free.length} worth a try (free)</> : null}.</p>
        <p className="text-muted-foreground">Ranked by what they've actually funded: investors in companies like yours come first{cr.include_known ? "" : ", less obvious names first"}. Start with the founders they backed — a warm intro beats a cold email.</p>
        {run.results.some((r) => r.chatbot != null) && (
          <p className="text-muted-foreground" data-testid="agent-chatbot-summary">
            <b className="text-foreground">{run.results.filter((r) => r.chatbot === false).length} of {run.results.filter((r) => r.chatbot != null).length}</b> weren't named
            when we asked a general AI chatbot the same question.
          </p>
        )}
      </Card>
      {!!run.sector_map?.length && <SectorMap rows={run.sector_map} cr={cr} />}
      {paid.map((r, i) => (
        <div key={r.id} className="space-y-4">
          {groupTitle(r, paid[i - 1], cr) && <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground pt-2" data-testid="agent-group">{groupTitle(r, paid[i - 1], cr)}</h2>}
          <InvestorCard r={r} n={i + 1} runId={run.id} note={notes.get(r.id)} onNote={(p) => patchNote(r.id, p)} loading={busy.has(r.id)} onRetry={() => enrichOne(r.id)} />
        </div>
      ))}
      {free.length > 0 && <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground pt-2">Worth a try — free</h2>}
      {free.map((r, i) => <InvestorCard key={r.id} r={r} n={paid.length + i + 1} runId={run.id} note={notes.get(r.id)} onNote={(p) => patchNote(r.id, p)} loading={busy.has(r.id)} onRetry={() => enrichOne(r.id)} />)}
      <RaisingLikeYouTeaser sector={cr.sector} country={cr.country} />
    </div>
  );
}

