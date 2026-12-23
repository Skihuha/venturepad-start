// ── Deal Room (/term-sheet) ──────────────────────────────────────────
// "Where are you in your raise?" → plan / review a term sheet / compare offers.
// Each path saves a deal file (deal_files) that every screen reads and writes.
// Query params: ?deal=<id> opens a deal; ?new=plan|review|compare&investor=<name>
// starts one (the simulation debrief links here); ?mode=tools opens the calculators.
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Calculator, FileSearch, GitCompare, Loader2, Plus, ShieldAlert, Target } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { dealRoom, type DealFile, type DealPath } from "@/lib/deal-room";
import { dealLine } from "@/lib/deal-summary";
import { DealWorkspace } from "@/components/deal/DealWorkspace";
import { SampleTermSheet } from "@/components/deal/SampleTermSheet";
import ToolboxPage from "./ToolboxPage";

const PATHS: Array<{ key: DealPath; title: string; sub: string; icon: typeof Target; note: string }> = [
  { key: "plan", title: "I'm planning my raise", sub: "How much to raise, on what terms, and what you keep after this round and the next.", icon: Target, note: "Free" },
  { key: "review", title: "I have a term sheet or SAFE", sub: "Upload it. We read every clause, show what you'd take home, and the 3 things worth asking for.", icon: FileSearch, note: "1 term sheet read per document" },
  { key: "compare", title: "I'm comparing offers", sub: "Two term sheets, or a SAFE vs equity vs a loan — side by side on your own numbers.", icon: GitCompare, note: "Free (reading a document uses 1 term sheet read)" },
];

export default function DealRoomPage() {
  const [params, setParams] = useSearchParams();
  const { toast } = useToast();
  const tab = params.get("mode") === "tools" ? "tools" : "deals";
  const dealId = params.get("deal");
  const newPath = params.get("new") as DealPath | null;
  const [deals, setDeals] = useState<DealFile[] | null>(null);
  const [open, setOpen] = useState<DealFile | null>(null);
  const [starting, setStarting] = useState<DealPath | null>(null);
  const [showStart, setShowStart] = useState(false);
  const [title, setTitle] = useState("");
  const [investor, setInvestor] = useState(params.get("investor") ?? "");

  const go = useCallback((next: Record<string, string>) => setParams(next, { replace: false }), [setParams]);

  const load = useCallback(() => {
    dealRoom.list().then(setDeals).catch((e) => { setDeals([]); toast({ title: "Couldn't load your deals", description: (e as Error).message, variant: "destructive" }); });
  }, [toast]);
  useEffect(() => { if (tab === "deals" && !dealId) load(); }, [tab, dealId, load]);

  useEffect(() => {
    if (!dealId) { setOpen(null); return; }
    if (open?.id === dealId) return;
    dealRoom.get(dealId).then((d) => { if (d) setOpen(d); else go({}); }).catch(() => go({}));
  }, [dealId, open?.id, go]);

  const start = async (path: DealPath) => {
    setStarting(path);
    try {
      const name = title.trim() || (investor.trim() ? `${investor.trim()} — ${path === "plan" ? "plan" : "term sheet"}` : path === "plan" ? "My raise" : path === "compare" ? "Comparing offers" : "Term sheet");
      const d = await dealRoom.create({ title: name, path, investor_name: investor.trim() || null, terms: path === "plan" ? { instrument: "safe" } : {} });
      setOpen(d); setTitle(""); setShowStart(false);
      go({ deal: d.id });
    } catch (e) {
      toast({ title: "Couldn't create the deal", description: (e as Error).message, variant: "destructive" });
    } finally { setStarting(null); }
  };

  const startScreen = showStart || !!newPath || (deals !== null && deals.length === 0);

  return (
    <div className="max-w-5xl mx-auto space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <Badge variant="outline" className="text-rose-500 border-rose-500/30 bg-rose-500/5 px-3 py-1 text-xs font-bold tracking-widest uppercase mb-1">Before you sign</Badge>
          <h1 className="font-sans text-2xl md:text-3xl font-black tracking-tight">Deal Room</h1>
          <p className="text-sm text-muted-foreground">Know what you're signing — and what you'd take home — before you sign it.</p>
        </div>
        <div className="flex gap-1 rounded-lg bg-secondary/40 p-1 w-fit">
          <button type="button" onClick={() => go({})} className={cn("px-3 py-1.5 rounded-md text-xs font-bold", tab === "deals" ? "bg-card shadow-sm" : "text-muted-foreground")}>My deals</button>
          <button type="button" onClick={() => go({ mode: "tools" })} className={cn("px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-1", tab === "tools" ? "bg-card shadow-sm" : "text-muted-foreground")}><Calculator className="h-3.5 w-3.5" />Calculators</button>
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-muted-foreground" role="note">
        <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0 mt-px" />
        <span>Not legal or financial advice. The clause guide hasn't yet been reviewed by a lawyer — use it to prepare, then have a lawyer check the documents before you sign.</span>
      </div>

      {tab === "tools" && <ToolboxPage embedded />}

      {tab === "deals" && dealId && (open?.id === dealId
        ? <DealWorkspace key={open.id} initial={open} onBack={() => { setOpen(null); go({}); }} onDeleted={() => { setOpen(null); go({}); toast({ title: "Deal deleted" }); }} />
        : <p className="text-sm text-muted-foreground"><Loader2 className="h-4 w-4 inline animate-spin mr-1" />Opening the deal…</p>)}

      {tab === "deals" && !dealId && (deals === null ? (
        <p className="text-sm text-muted-foreground"><Loader2 className="h-4 w-4 inline animate-spin mr-1" />Loading your deals…</p>
      ) : startScreen ? (
        <div className="space-y-4" data-testid="deal-start">
          <h2 className="text-xl font-black">Where are you in your raise?</h2>
          <SampleTermSheet />
          <div className="grid sm:grid-cols-2 gap-3 max-w-xl">
            <Input aria-label="Deal name (optional)" placeholder="Deal name (optional)" value={title} onChange={(e) => setTitle(e.target.value)} />
            <Input aria-label="Investor (optional)" placeholder="Investor (optional)" value={investor} onChange={(e) => setInvestor(e.target.value)} />
          </div>
          <div className="grid md:grid-cols-3 gap-4">
            {PATHS.map((p) => (
              <button key={p.key} type="button" disabled={!!starting} onClick={() => start(p.key)}
                className={cn("text-left rounded-2xl border-2 p-5 space-y-2 transition-all hover:border-primary/50 hover:bg-primary/[0.03]", newPath === p.key && "border-primary/60 bg-primary/[0.04]")}>
                <p.icon className="h-6 w-6 text-primary" />
                <h3 className="font-black">{p.title}</h3>
                <p className="text-xs text-muted-foreground">{p.sub}</p>
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{starting === p.key ? "Opening…" : p.note}</p>
              </button>
            ))}
          </div>
          {deals.length > 0 && <Button variant="ghost" size="sm" onClick={() => { setShowStart(false); if (newPath) go({}); }}>Back to my deals</Button>}
        </div>
      ) : (
        <div className="space-y-3" data-testid="deal-list">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-black">My deals</h2>
            <Button size="sm" onClick={() => setShowStart(true)}><Plus className="h-4 w-4 mr-1" />New deal</Button>
          </div>
          {deals.map((d) => (
            <Card key={d.id} className="relative p-4 hover:border-primary/40 focus-within:ring-2 focus-within:ring-ring">
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className="font-black text-left outline-none after:absolute after:inset-0" onClick={() => { setOpen(d); go({ deal: d.id }); }}>{d.title}</button>
                {d.investor_name && <span className="text-xs text-muted-foreground">· {d.investor_name}</span>}
                <span className="ml-auto text-xs font-bold uppercase text-muted-foreground">
                  {d.status === "signed" ? "Signed" : d.status === "declined" ? "Declined" : d.path === "plan" ? "Planning" : d.path === "compare" ? "Comparing" : "Negotiating"}
                  {d.latest_version > 0 && ` · v${d.latest_version}`}
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-1">{d.terms.amount || d.terms.valuation_cap || d.terms.pre_money ? dealLine(d.terms) : "No terms yet"}</p>
            </Card>
          ))}
        </div>
      ))}
    </div>
  );
}
