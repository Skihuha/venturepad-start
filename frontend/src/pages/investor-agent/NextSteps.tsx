// Investor Match: write the first email, prep for the meeting, mark what happened.
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Copy, FileEdit, Loader2, Target, Users } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { type AgentNote, type AgentResult, type Drafts, investorAgent, type Outcome, OUTCOMES, type Prep } from "@/lib/investor-agent";

// ── Write the first email · prep for the meeting · what happened ───────────
export function NextSteps({ r, runId, note, onNote }: { r: AgentResult; runId: string; note?: AgentNote; onNote: (p: Partial<AgentNote>) => void }) {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<"draft" | "prep" | "practise" | Outcome | "clear" | null>(null);
  const [open, setOpen] = useState<"draft" | "prep" | null>(null);

  const run = async <T,>(kind: "draft" | "prep", f: () => Promise<T>, done: (x: T) => void) => {
    setBusy(kind);
    try { done(await f()); setOpen(kind); } catch (e) { toast({ title: (e as Error).message, variant: "destructive" }); } finally { setBusy(null); }
  };
  const setOutcome = async (s: Outcome | null) => {
    setBusy(s ?? "clear");
    try {
      const res = await investorAgent.outcome(runId, r.id, s);
      onNote({ status: s });
      if (s && res.tracker) toast({ title: "Your tracker is updated too" });
      if (s === "wrong_data") toast({ title: "Thanks — we'll check this investor's details" });
    } catch (e) { toast({ title: (e as Error).message, variant: "destructive" }); } finally { setBusy(null); }
  };
  const practise = async () => {
    setBusy("practise");
    try { await investorAgent.practise(r.id); navigate("/simulation"); } catch (e) { toast({ title: (e as Error).message, variant: "destructive" }); setBusy(null); }
  };

  return (
    <div className="border-t pt-4 space-y-3" data-testid="agent-next">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={open === "draft" ? "default" : "outline"} className="gap-1.5 min-h-[40px]" disabled={busy === "draft"} data-testid="agent-draft"
          onClick={() => note?.drafts ? setOpen(open === "draft" ? null : "draft") : run("draft", () => investorAgent.draft(runId, r.id), (d) => onNote({ drafts: d }))}>
          {busy === "draft" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileEdit className="h-4 w-4" />} {note?.drafts ? "Your first email" : "Write my first email"}
        </Button>
        <Button size="sm" variant={open === "prep" ? "default" : "outline"} className="gap-1.5 min-h-[40px]" disabled={busy === "prep"} data-testid="agent-prep"
          onClick={() => note?.prep ? setOpen(open === "prep" ? null : "prep") : run("prep", () => investorAgent.prep(runId, r.id), (p) => onNote({ prep: p }))}>
          {busy === "prep" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Target className="h-4 w-4" />} Before you pitch them
        </Button>
      </div>

      {open === "draft" && note?.drafts && <DraftView d={note.drafts} />}
      {open === "prep" && note?.prep && (
        <PrepView p={note.prep} name={r.name} onPractise={practise} practising={busy === "practise"} />
      )}

      <div className="space-y-1.5">
        <p className="text-xs text-muted-foreground">What happened with {r.name}?</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Outcome">
          {OUTCOMES.map((o) => (
            <button aria-pressed={note?.status === o.value} key={o.value} type="button" data-testid={`agent-outcome-${o.value}`} disabled={!!busy}
              onClick={() => setOutcome(note?.status === o.value ? null : o.value)}
              className={cn("rounded-full border px-3 min-h-[40px] text-sm transition", note?.status === o.value ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted/50")}>
              {busy === o.value ? <Loader2 className="h-3.5 w-3.5 animate-spin inline" /> : o.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const { toast } = useToast();
  return (
    <Button size="sm" variant="ghost" className="gap-1 min-h-[40px]" onClick={() => navigator.clipboard.writeText(text).then(() => toast({ title: "Copied" })).catch(() => toast({ title: "Couldn't copy", variant: "destructive" }))}>
      <Copy className="h-3.5 w-3.5" /> {label}
    </Button>
  );
}

export function DraftView({ d }: { d: Drafts }) {
  return (
    <div className="rounded-lg bg-muted/40 p-3 space-y-3 text-sm" data-testid="agent-draft-view">
      <p className="text-xs text-muted-foreground">Fill in anything in [square brackets] — we never guess your numbers.</p>
      <div>
        <div className="flex items-center justify-between gap-2"><b>First email</b><CopyButton text={`Subject: ${d.subject}\n\n${d.email}`} /></div>
        <p className="text-muted-foreground">Subject: {d.subject}</p>
        <p className="whitespace-pre-wrap">{d.email}</p>
      </div>
      {d.intro_ask && (
        <div>
          <div className="flex items-center justify-between gap-2"><b>Ask a founder they backed for an intro</b><CopyButton text={d.intro_ask} /></div>
          <p className="whitespace-pre-wrap">{d.intro_ask}</p>
        </div>
      )}
      {d.linkedin && (
        <div>
          <div className="flex items-center justify-between gap-2"><b>LinkedIn note</b><CopyButton text={d.linkedin} /></div>
          <p className="whitespace-pre-wrap">{d.linkedin}</p>
        </div>
      )}
    </div>
  );
}

export function PrepView({ p, name, onPractise, practising }: { p: Prep; name: string; onPractise: () => void; practising: boolean }) {
  return (
    <div className="rounded-lg bg-muted/40 p-3 space-y-3 text-sm" data-testid="agent-prep-view">
      <div>
        <b>{name} will likely ask</b>
        <ol className="list-decimal pl-5 mt-1 space-y-1">{p.questions.map((q) => <li key={q}>{q}</li>)}</ol>
      </div>
      {p.angle && <p><b>Lead with:</b> {p.angle}</p>}
      {p.avoid && <p><b>Avoid:</b> {p.avoid}</p>}
      {!!p.gaps.length && <p><b>Gaps they'll spot</b> (from your Founder DNA): {p.gaps.join(" · ")}</p>}
      {!!p.warnings.length && <ul className="list-disc pl-5 text-amber-700 dark:text-amber-300">{p.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
      <Button size="sm" className="gap-1.5 min-h-[40px]" onClick={onPractise} disabled={practising} data-testid="agent-practise">
        {practising ? <Loader2 className="h-4 w-4 animate-spin" /> : <Users className="h-4 w-4" />} Practise this meeting in the Simulator
      </Button>
    </div>
  );
}

// Who reads decks first: associates and principals, then venture partners, analysts, partners, leaders.
