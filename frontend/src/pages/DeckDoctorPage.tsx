// ── Deck Doctor: slide-by-slide investor review ─────────────────────────────
// Upload a PDF or PowerPoint → format check → per slide: what an investor will push back on, and
// "replace this → with this". The result opens on the changes that matter most; sharing is last.
import { askConfirm } from "@/components/ui/confirm";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmailReportButton } from "@/components/email/EmailReportButton";
import { ShareWithAdvisor } from "@/components/advisor/ShareWithAdvisor";
import { ShareReviewLink } from "@/components/deck/ShareReviewLink";
import { InvestorOptIn } from "@/components/investor/FounderInvestorCards";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ClipboardCopy, Download, Printer, AlertTriangle, ChevronDown, ArrowRight, CheckCircle2, Copy, FileUp, Loader2, PenLine, RefreshCw, Trash2, XCircle, ArrowRightLeft, TrendingDown, FileText } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { briefFileName, deckBrief, deckOutlineDoc, downloadText, outlineFileName, printReport } from "@/lib/deck-export";
import { supabase } from "@/lib/supabase";
import { trackFirstResult } from "@/lib/funnel";
import { BuySheet } from "@/components/billing/BuySheet";
import { uploadDoc } from "@/lib/vault-api";
import { firstFinding, groupDeckFindings, type DeckFinding } from "@/lib/deck-findings";
import { GLoading } from "@/components/g/GLoading";
import { GSpeechBubble } from "@/components/g/GSpeechBubble";
import { GCelebrate } from "@/components/g/GCelebrate";
import { G_DECK_GROUPS, G_ERRORS, G_LOADING_COPY, G_RESULTS } from "@/content/g-copy";
import {
  deckDoctor, DeckError, jobLabel, readAnyDeck, type DeckResult, type DeckReviewRow, type ReadSlide, type SlideCard, type Stage,
} from "@/lib/deck-doctor";

const STAGES: Array<{ id: Stage; label: string; hint: string }> = [
  { id: "pre_seed", label: "Pre-seed", hint: "idea or early product" },
  { id: "seed", label: "Seed", hint: "some customers or revenue" },
  { id: "series_a", label: "Series A", hint: "repeatable growth" },
];
const VERDICT: Record<SlideCard["verdict"], { label: string; cls: string }> = {
  works: { label: "Works", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" },
  fix: { label: "Needs fixes", cls: "bg-amber-500/15 text-amber-800 dark:text-amber-300" },
  rewrite: { label: "Rewrite", cls: "bg-red-500/15 text-red-700 dark:text-red-400" },
};
const ISSUE: Record<string, string> = { unclear: "Unclear", unsupported: "No proof", jargon: "Jargon", risky: "Risky claim", wordy: "Too wordy", weak: "Weak" };

type View =
  | { kind: "start" }
  | { kind: "working"; step: "reading" | "reviewing"; done: number; total: number }
  | { kind: "result"; result: DeckResult; slides: ReadSlide[]; title: string; source: "pdf" | "pptx" | "gslides" };

export default function DeckDoctorPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [view, setView] = useState<View>({ kind: "start" });
  const [stage, setStage] = useState<Stage>("seed");
  const [title, setTitle] = useState("");
  const [parent, setParent] = useState<DeckReviewRow | null>(null);
  const [history, setHistory] = useState<DeckReviewRow[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [lastFile, setLastFile] = useState<File | null>(null);
  const [vaultState, setVaultState] = useState<"idle" | "saving" | "saved">("idle");
  const saveToVault = async () => {
    if (!lastFile) return;
    setVaultState("saving");
    try {
      await uploadDoc(lastFile, { section: "overview", display_name: title.trim() || lastFile.name.replace(/\.(pdf|pptx)$/i, "") });
      setVaultState("saved");
      toast({ title: "Saved to your Founder Vault", description: "Add it to a data room to share it with investors." });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Couldn't save it.";
      if (/already uploaded/i.test(msg)) { setVaultState("saved"); toast({ title: "It's already in your Founder Vault" }); }
      else { setVaultState("idle"); toast({ title: "Couldn't save to the Vault", description: msg, variant: "destructive" }); }
    }
  };
  const [buyOpen, setBuyOpen] = useState(false);

  const refresh = () => deckDoctor.list().then(setHistory).catch(() => setHistory([]));
  useEffect(() => { refresh(); }, []);

  // ?id=<review> opens a saved review.
  const openId = params.get("id");
  useEffect(() => {
    if (!openId) return;
    deckDoctor.get(openId).then((row) => {
      if (row?.result) setView({ kind: "result", result: { ...row.result, id: row.id, version: row.version, created_at: row.created_at }, slides: row.slides ?? [], title: row.title, source: row.source_kind ?? "pdf" });
    }).catch(() => toast({ title: "Couldn't open that review", variant: "destructive" }));
  }, [openId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function run(file: File) {
    const name = (title.trim() || parent?.title || file.name.replace(/\.(pdf|pptx)$/i, "")).slice(0, 160);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new DeckError("Sign in to review your deck.", "auth_required");
      setView({ kind: "working", step: "reading", done: 0, total: 0 });
      const read = await readAnyDeck(file, user.id, (done, total) => setView({ kind: "working", step: "reading", done, total }));
      const slides = read.slides;
      setView({ kind: "working", step: "reviewing", done: 0, total: slides.length });
      const result = await deckDoctor.review({ title: name, file_name: file.name, stage, slides, parent_id: parent?.id ?? null, source_kind: read.source_kind, source_path: read.source_path });
      trackFirstResult("deck-doctor");
      if (result.charged) toast({ title: "1 deck review used from your package" });
      setView({ kind: "result", result, slides, title: name, source: read.source_path ? read.source_kind : "pdf" });
      setLastFile(file); setVaultState("idle");
      if (result.id) setParams({ id: result.id }, { replace: true });
      refresh();
    } catch (e) {
      const err = e instanceof DeckError ? e : new DeckError("Something went wrong reading your deck.", "unavailable");
      toast({ title: err.code === "insufficient_credits" ? "No deck reviews left" : "Deck Doctor couldn't finish", description: err.code === "bad_file" ? G_ERRORS.document : err.message, variant: "destructive" });
      // Keep the file and pay in place, then carry on with the same upload.
      if (err.code === "insufficient_credits") { setPendingFile(file); setBuyOpen(true); }
      setView({ kind: "start" });
    }
  }

  function newVersion(row: DeckReviewRow | null) {
    setParent(row);
    if (row) { setTitle(row.title); setStage(row.stage); }
    setParams({}, { replace: true });
    setView({ kind: "start" });
    setTimeout(() => fileRef.current?.click(), 0);
  }

  return (
    <div className="space-y-5" data-testid="deck-doctor">
      <BuySheet open={buyOpen} need="deck"
        onClose={() => setBuyOpen(false)}
        onPaid={() => { const f = pendingFile; setPendingFile(null); if (f) void run(f); }} />
      {pendingFile && !buyOpen && view.kind === "start" && (
        <Card className="p-3 flex flex-wrap items-center gap-2 text-sm border-amber-500/40">
          <span className="flex-1 min-w-0 truncate">Your deck <b>{pendingFile.name}</b> is ready to review once you have a deck review.</span>
          <Button size="sm" onClick={() => setBuyOpen(true)}>Get one</Button>
          <Button size="sm" variant="ghost" onClick={() => setPendingFile(null)}>Clear</Button>
        </Card>
      )}
      <PageHeader tool="deck-doctor" description="Every slide read the way an investor reads it: what they'll push back on, and what to write instead." actions={view.kind === "result" && <>
        {view.kind === "result" && lastFile && (
          <Button variant="outline" size="sm" className="h-10" onClick={saveToVault} disabled={vaultState !== "idle"} data-testid="deck-save-vault">
            {vaultState === "saving" ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : vaultState === "saved" ? <CheckCircle2 className="h-4 w-4 mr-1" /> : null}
            {vaultState === "saved" ? "In your Vault" : "Save to Vault"}
          </Button>
        )}
        {view.kind === "result" && <Button variant="outline" size="sm" onClick={() => { setParams({}, { replace: true }); setParent(null); setView({ kind: "start" }); }}>New deck</Button>}
      </>} />

      {view.kind === "start" && (
        <>
          <Card className="p-5 space-y-4">
            {parent && (
              <div className="rounded-lg bg-primary/10 p-3 text-sm flex items-center gap-2">
                <RefreshCw className="h-4 w-4 text-primary" />
                <span className="flex-1">New version of <b>{parent.title}</b> (v{parent.version}) — we'll show what got better.</span>
                <Button size="sm" variant="ghost" onClick={() => setParent(null)}>Cancel</Button>
              </div>
            )}
            <div className="space-y-1">
              <p className="text-sm font-semibold">What stage are you raising at?</p>
              <div className="grid grid-cols-3 gap-2">
                {STAGES.map((s) => (
                  <button aria-pressed={stage === s.id} key={s.id} type="button" onClick={() => setStage(s.id)} data-testid={`deck-stage-${s.id}`}
                    className={cn("rounded-lg border p-3 text-left transition", stage === s.id ? "border-primary bg-primary/5" : "hover:bg-secondary/50")}>
                    <div className="font-semibold text-sm">{s.label}</div><div className="text-xs text-muted-foreground">{s.hint}</div>
                  </button>
                ))}
              </div>
            </div>
            <Input aria-label="Deck name (optional)" placeholder="Deck name (optional)" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} />
            <input ref={fileRef} type="file" accept="application/pdf,.pdf,.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation" className="hidden" data-testid="deck-file"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) run(f); }} />
            <Button className="w-full" size="lg" onClick={() => fileRef.current?.click()} data-testid="deck-upload"><FileUp className="h-4 w-4 mr-2" />Upload your deck (PowerPoint or PDF)</Button>
            <p className="text-xs text-muted-foreground text-center">
              With a PowerPoint (.pptx), Deck Doctor can also rewrite the deck in your own design. Keynote, Canva and Google Slides can all download one. If a review fails, you get it back.
            </p>
          </Card>

          {history.length > 0 && (
            <Card className="p-5 space-y-2">
              <h2 className="font-semibold text-sm">Your reviews</h2>
              {history.map((h) => (
                <div key={h.id} className="flex items-center gap-3 text-sm border-b last:border-0 py-2">
                  <button type="button" className="flex-1 text-left hover:underline" onClick={() => setParams({ id: h.id })} disabled={h.status !== "done"}>
                    <b>{h.title}</b> <span className="text-muted-foreground">v{h.version} · {new Date(h.created_at).toLocaleDateString()} · {h.status === "done" ? `${h.health ?? "—"}/100` : "not a pitch deck"}</span>
                  </button>
                  {h.status === "done" && <Button size="sm" variant="outline" onClick={() => newVersion(h)}>New version</Button>}
                  <Button size="icon" variant="ghost" aria-label="Delete review" onClick={async () => { if (!(await askConfirm({ title: `Delete the review of "${h.title}"?`, body: "Its notes and any link you shared go too.", action: "Delete review" }))) return; const row = await deckDoctor.get(h.id); if (row) await deckDoctor.remove(row); refresh(); }}><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
            </Card>
          )}
        </>
      )}

      {view.kind === "working" && (
        <Card className="p-6 sm:p-10 text-center" data-testid="deck-working">
          {/* Real progress while reading (slides counted in the browser); none is invented for the review. */}
          <GLoading
            message={view.step === "reading" ? G_LOADING_COPY.deckRead : `${G_LOADING_COPY.deckReview} ${view.total} slides.`}
            progress={view.step === "reading" && view.total ? { done: view.done, total: view.total } : null}
            detail={view.step === "reading" ? "This happens in your browser." : "Usually under a minute. Don't close this tab."}
          />
        </Card>
      )}

      {view.kind === "result" && <ResultView result={view.result} slides={view.slides} title={view.title} source={view.source} onNewVersion={() => newVersion(history.find((h) => h.id === view.result.id) ?? null)} />}
    </div>
  );
}

function ResultView({ result: r, slides, title, source, onNewVersion }: { result: DeckResult; slides: ReadSlide[]; title: string; source: "pdf" | "pptx" | "gslides"; onNewVersion: () => void }) {
  const { toast } = useToast();
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  useEffect(() => { deckDoctor.thumbs(slides).then(setThumbs).catch(() => setThumbs({})); }, [slides]);

  if (r.status === "not_a_deck") {
    return (
      <Card className="p-6 space-y-3 border-amber-500/40" data-testid="deck-not-a-deck">
        <h2 className="text-xl font-semibold flex items-center gap-2"><XCircle className="h-5 w-5 text-amber-600" />This doesn't look like a pitch deck yet</h2>
        <ul className="list-disc pl-5 text-sm space-y-1">{r.format.reasons.map((x) => <li key={x}>{x}</li>)}</ul>
        <p className="text-sm text-muted-foreground">Nothing was charged. A pitch deck is 10–15 landscape slides, one message each: problem, solution, market, traction, business model, team, the ask.</p>
      </Card>
    );
  }
  const cards = r.cards ?? [];
  const delta = r.previous_health != null && r.health != null ? r.health - r.previous_health : null;
  const missing = r.map?.rows.filter((x) => x.status === "missing") ?? [];

  return (
    <div className="space-y-5" data-testid="deck-result">
      <Card className="p-5 flex flex-wrap items-center gap-5">
        <div className="text-center">
          <div className="text-4xl font-semibold" data-testid="deck-health">{r.health ?? "—"}</div>
          <div className="text-xs font-semibold text-muted-foreground">Deck health</div>
          {delta !== null && <div className={cn("text-xs font-semibold", delta >= 0 ? "text-emerald-600" : "text-red-600")}>{delta >= 0 ? "+" : ""}{delta} since last version</div>}
        </div>
        <div className="flex-1 min-w-[220px] space-y-1">
          <p className="font-semibold">{title}{r.version ? ` · v${r.version}` : ""}</p>
          {r.deck?.verdict && <p className="text-sm">{r.deck.verdict}</p>}
          <p className="text-xs text-muted-foreground">{cards.filter((c) => c.verdict === "works").length} of {cards.length} slides work · {missing.length} standard slide{missing.length === 1 ? "" : "s"} missing</p>
        </div>
        <Button asChild size="sm" variant="ghost" className="h-10"><a href="#deck-share">Share or download</a></Button>
        <Button size="sm" variant="outline" className="h-10" onClick={onNewVersion}><RefreshCw className="h-4 w-4 mr-1" />Upload new version</Button>
      </Card>

      {(r.deck?.top_changes.length ?? 0) > 0 && (
        <Card className="p-5 space-y-3" data-testid="deck-top">
          <h2 className="font-semibold">The changes that matter most</h2>
          <ol className="space-y-2">
            {r.deck!.top_changes.map((t, i) => (
              <li key={i} className="flex gap-3 text-sm">
                <span aria-hidden className="w-4 shrink-0 font-semibold tabular-nums text-muted-foreground">{i + 1}</span>
                <div><p className="font-semibold">{t.slide ? <a className="underline" href={`#slide-${t.slide}`}>Slide {t.slide}:</a> : null} {t.change}</p>{t.why && <p className="text-muted-foreground text-xs">{t.why}</p>}</div>
              </li>
            ))}
          </ol>
        </Card>
      )}

      <DeckFindingsByPriority cards={cards} rows={r.map?.rows ?? []} />

      {r.id && <RewriteOffer reviewId={r.id} source={source} hasBlocks={slides.some((s) => (s.blocks?.length ?? 0) > 0)} />}

      {r.format.warnings.length > 0 && (
        <Card className="p-4 text-sm border-amber-500/40 bg-amber-500/5 space-y-1">{r.format.warnings.map((w) => <p key={w}><AlertTriangle className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle text-amber-600" />{w}</p>)}</Card>
      )}

      {r.compare && r.compare.length > 0 && (
        <Card className="p-5 space-y-2">
          <h2 className="font-semibold">What changed since last version</h2>
          {r.matched_previous && <p className="text-xs text-muted-foreground">Compared with your earlier review of this deck (same name).</p>}
          {r.compare.map((c) => (
            <p key={c.job} className="text-sm">{c.better ? <CheckCircle2 className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle text-emerald-600" /> : c.better === false ? <TrendingDown className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle text-rose-500" /> : <ArrowRightLeft className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle text-muted-foreground" />}<b>{c.label}</b>: {c.before} → {c.after}</p>
          ))}
        </Card>
      )}

      {r.map && (
        <Card className="p-5 space-y-3" data-testid="deck-map">
          <h2 className="font-semibold">Your deck vs. the standard order</h2>
          <p className="text-xs text-muted-foreground">Investors expect a story in roughly this order. Required at your stage are marked ●.</p>
          <div className="grid sm:grid-cols-2 gap-1.5">
            {r.map.rows.filter((x) => x.status !== "optional_missing" || x.slides.length).map((x) => (
              <div key={x.job} className={cn("flex items-center gap-2 rounded-md px-2 py-1.5 text-sm",
                x.status === "present" ? "bg-emerald-500/10" : x.status === "missing" ? "bg-red-500/10" : "bg-amber-500/10")}>
                {x.status === "present" ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : x.status === "missing" ? <XCircle className="h-4 w-4 text-red-600" /> : <AlertTriangle className="h-4 w-4 text-amber-600" />}
                <span className="flex-1">{r.required?.includes(x.job) ? "● " : ""}{x.label}</span>
                <span className="text-xs text-muted-foreground">{x.slides.length ? `slide ${x.slides.join(", ")}` : "missing"}{x.status === "out_of_order" ? " · move earlier/later" : ""}</span>
              </div>
            ))}
          </div>
          {r.map.crammed.length > 0 && <p className="text-xs"><AlertTriangle className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle text-amber-600" />Slide {r.map.crammed.join(", ")} tries to do 3+ jobs at once — split it so each slide has one message.</p>}
        </Card>
      )}

      {r.ask && (r.ask.vault_usd || r.ask.deal) && (
        <Card className="p-5 space-y-1 text-sm" data-testid="deck-ask">
          <h2 className="font-semibold">Does your ask match?</h2>
          <p><b>Deck says:</b> {r.ask.deck_text ? `“${r.ask.deck_text.slice(0, 200)}”` : "no clear ask slide"}</p>
          {r.ask.vault_usd ? <p><b>Your Vault says:</b> raising USD {r.ask.vault_usd.toLocaleString()}</p> : null}
          {r.ask.deal ? <p><b>Your Deal Room says:</b> {r.ask.deal.currency} {r.ask.deal.amount.toLocaleString()} ({r.ask.deal.instrument})</p> : null}
          <p className="text-xs text-muted-foreground">If these differ, investors notice. Use one number everywhere.</p>
        </Card>
      )}

      {(r.deck?.consistency.length ?? 0) > 0 && (
        <Card className="p-5 space-y-2">
          <h2 className="font-semibold">Numbers that don't match</h2>
          {r.deck!.consistency.map((c, i) => <p key={i} className="text-sm"><AlertTriangle className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle text-amber-600" />{c.what} {c.slides.length ? <span className="text-muted-foreground">(slides {c.slides.join(", ")})</span> : null} → <b>{c.fix}</b></p>)}
        </Card>
      )}

      <div className="space-y-3">
        {cards.map((c) => <SlideView key={c.n} card={c} slide={slides[c.n - 1]} thumb={thumbs[c.n]} />)}
      </div>

      {(r.deck?.drafts.length ?? 0) > 0 && (
        <Card className="p-5 space-y-3" data-testid="deck-drafts">
          <h2 className="font-semibold">Drafts for your missing slides</h2>
          {r.deck!.drafts.map((d) => (
            <div key={d.job} className="rounded-lg border p-3 text-sm space-y-1">
              <p className="text-xs font-semibold text-muted-foreground">{d.label}</p>
              <p className="font-semibold">{d.headline}</p>
              <ul className="list-disc pl-5">{d.bullets.map((b) => <li key={b}>{b}</li>)}</ul>
              <CopyButton text={[d.headline, ...d.bullets.map((b) => `• ${b}`)].join("\n")} />
            </div>
          ))}
          <p className="text-xs text-muted-foreground">Anything in [your number] is for you to fill in — we never make up numbers.</p>
        </Card>
      )}

      <section id="deck-share" className="space-y-3 scroll-mt-20" aria-labelledby="deck-share-h">
        <h2 id="deck-share-h" className="text-lg font-semibold">Share this review</h2>
      {r.id && <ShareReviewLink reviewId={r.id} title={title} />}
      {r.id && <EmailReportButton kind="deck" id={r.id} shareLabel="Email it to someone" shareNote="They get a short summary with your name on it, and a link to download the full review as a PDF after signing up to VenturePrep (free)." />}
      {r.id && <ShareWithAdvisor kind="deck" reportId={r.id} />}
      <InvestorOptIn context="deck" />
      <Card className="p-4 flex flex-wrap items-center gap-2" data-testid="deck-export">
        <div className="flex-1 min-w-[200px]">
          <p className="font-semibold text-sm">Take this to your design</p>
          <p className="text-xs text-muted-foreground">Saved under “Your reviews”. Paste the brief into Claude with your deck, or hand it to a designer. It lists every change, slide by slide.</p>
        </div>
        <Button size="sm" variant="outline" onClick={async () => {
          try { await navigator.clipboard.writeText(deckBrief(r, slides, title)); toast({ title: "Brief copied", description: "Paste it into Claude together with your deck." }); }
          catch { toast({ title: "Couldn't copy — use Download instead", variant: "destructive" }); }
        }} data-testid="deck-copy-brief"><ClipboardCopy className="h-4 w-4 mr-1" />Copy brief for Claude</Button>
        <Button size="sm" variant="outline" onClick={() => downloadText(briefFileName(title, r.version), deckBrief(r, slides, title))} data-testid="deck-download-brief"><Download className="h-4 w-4 mr-1" />Download brief</Button>
        <Button size="sm" variant="outline" onClick={() => downloadText(outlineFileName(title, r.version), deckOutlineDoc(r, slides, title), "application/msword")} data-testid="deck-download-outline"><FileText className="h-4 w-4 mr-1" />Slide outline (Word)</Button>
        <Button size="sm" variant="outline" onClick={() => { if (!printReport(r, slides, title, thumbs)) toast({ title: "Allow pop-ups to print the report", variant: "destructive" }); }} data-testid="deck-print"><Printer className="h-4 w-4 mr-1" />Print with slide pictures</Button>
      </Card>
      </section>

      <Card className="p-5 flex flex-wrap items-center gap-3">
        <p className="flex-1 text-sm font-semibold">Ready for the pushback? Practise answering these questions live with an investor.</p>
        <Button asChild variant="outline"><Link to="/simulation">Practise in Pitch Simulator <ArrowRight className="h-4 w-4 ml-1" /></Link></Button>
      </Card>
    </div>
  );
}

// MyGee walks through the review by priority; each item links to its slide card below.
const Item = ({ f }: { f: DeckFinding }) => (
  <li className="text-sm">
    {f.slide ? <a href={`#slide-${f.slide}`} className="font-semibold underline-offset-2 hover:underline">{f.title}</a> : <span className="font-semibold">{f.title}</span>}
    <span className="text-muted-foreground"> · {f.detail}</span>
  </li>
);

function DeckFindingsByPriority({ cards, rows }: { cards: SlideCard[]; rows: NonNullable<DeckResult["map"]>["rows"] }) {
  const groups = groupDeckFindings(cards, rows);
  const first = firstFinding(groups);
  const order = ["critical", "important", "minor", "strengths"] as const;
  const dot = { critical: "bg-red-500", important: "bg-amber-500", minor: "bg-muted-foreground", strengths: "bg-emerald-500" };
  return (
    <section className="space-y-3" aria-label="Findings by priority" data-testid="deck-findings">
      <div className="relative">
        <GSpeechBubble reaction="look" announce
          message={first ? G_RESULTS.deckFirstFinding(first.slide, first.slide ? first.detail : first.title + ".") : G_RESULTS.deckNoGaps} />
        {/* The founder's first deck review on this device is worth a celebration. */}
        <GCelebrate id="first-deck-review" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {order.map((k) => groups[k].length > 0 && (
          <Card key={k} className="p-4 space-y-2" data-testid={`deck-group-${k}`}>
            <div>
              <h2 className="flex items-center gap-2 font-semibold text-sm"><span aria-hidden className={cn("h-2 w-2 rounded-full", dot[k])} />{G_DECK_GROUPS[k].title} <span className="text-muted-foreground font-semibold">({groups[k].length})</span></h2>
              <p className="text-xs text-muted-foreground">{G_DECK_GROUPS[k].hint}</p>
            </div>
            <ul className="space-y-1.5">{groups[k].slice(0, 6).map((f, i) => <Item key={`${f.title}-${i}`} f={f} />)}</ul>
            {groups[k].length > 6 && <p className="text-xs text-muted-foreground">+{groups[k].length - 6} more in the slide cards below.</p>}
          </Card>
        ))}
      </div>
    </section>
  );
}

function SlideView({ card: c, slide, thumb }: { card: SlideCard; slide?: ReadSlide; thumb?: string }) {
  const v = VERDICT[c.verdict];
  // A slide that works is one line until it's opened, or a link to #slide-n points at it.
  const folds = c.verdict === "works";
  const [open, setOpen] = useState(() => !folds || window.location.hash === `#slide-${c.n}`);
  useEffect(() => {
    if (!folds) return;
    const onHash = () => { if (window.location.hash === `#slide-${c.n}`) setOpen(true); };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [folds, c.n]);
  const fold = folds && (
    <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} data-testid="deck-slide-fold"
      className="flex min-h-12 w-full items-center gap-2 rounded-lg px-4 text-left hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <span className="shrink-0 text-sm font-semibold">Slide {c.n}</span>
      <span className={cn("shrink-0 text-xs font-semibold rounded-full px-2 py-0.5", v.cls)}>{v.label}</span>
      <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
        {c.pushbacks.length > 0 ? `${c.pushbacks.length} question${c.pushbacks.length === 1 ? "" : "s"} to prepare for` : c.jobs.map(jobLabel).join(", ")}
      </span>
      <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
    </button>
  );
  if (!open) return <Card className="scroll-mt-20" id={`slide-${c.n}`} data-testid="deck-slide">{fold}</Card>;
  return (
    <Card className="scroll-mt-20" id={`slide-${c.n}`} data-testid="deck-slide">
      {fold}
      <div className={cn("space-y-3 p-4", folds && "pt-2")}>
      <div className="flex gap-4">
        <div className="w-40 shrink-0">
          {thumb ? <img src={thumb} alt={`Slide ${c.n}`} className="w-full rounded border" loading="lazy" />
            : <div className="aspect-video rounded border bg-secondary/40 flex items-center justify-center text-xs text-muted-foreground">Slide {c.n}</div>}
        </div>
        <div className="flex-1 space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {!folds && <><span className="font-semibold">Slide {c.n}</span>
            <span className={cn("text-xs font-semibold rounded-full px-2 py-0.5", v.cls)}>{v.label}</span></>}
            {c.jobs.map((j) => <span key={j} className="text-xs rounded-full bg-secondary px-2 py-0.5">{jobLabel(j)}</span>)}
          </div>
          {c.doing && <p className="text-xs text-muted-foreground">Trying to: {c.doing}</p>}
          {c.headline && c.verdict !== "works" && <p className="text-sm">Better headline: <b>{c.headline}</b> <CopyButton text={c.headline} inline /></p>}
          {slide && slide.words > 60 && <p className="text-xs text-amber-700 dark:text-amber-400">{slide.words} words on this slide — aim for under 40.</p>}
        </div>
      </div>

      {c.pushbacks.map((p, i) => (
        <div key={i} className="rounded-md bg-secondary/40 p-3 text-sm space-y-1.5" data-testid="deck-pushback">
          <p><span className="text-xs font-semibold text-muted-foreground">Investor asks </span><b>“{p.question}”</b></p>
          {p.why && <p className="text-xs text-muted-foreground">{p.why}</p>}
          {p.from && p.to && <ReplaceWith from={p.from} to={p.to} />}
          {p.prepare && <p><span className="text-xs font-semibold text-muted-foreground">Prepare to say </span>{p.prepare}</p>}
        </div>
      ))}
      {c.edits.map((e, i) => (
        <div key={i} className="text-sm space-y-1">
          <span className="text-xs font-semibold rounded bg-secondary px-1.5 py-0.5">{ISSUE[e.issue] ?? e.issue}</span>
          <ReplaceWith from={e.from} to={e.to} />
        </div>
      ))}
      {c.missing.length > 0 && <p className="text-xs"><b>Missing:</b> {c.missing.join(" · ")}</p>}
      </div>
    </Card>
  );
}

function ReplaceWith({ from, to }: { from: string; to: string }) {
  return (
    <div className="grid sm:grid-cols-2 gap-2" data-testid="deck-replace">
      <div className="rounded-md bg-red-500/10 p-2"><p className="text-xs font-semibold text-red-700 dark:text-red-400">Replace this</p><p className="line-through decoration-red-400/60">{from}</p></div>
      <div className="rounded-md bg-emerald-500/10 p-2"><p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center justify-between">With this <CopyButton text={to} inline /></p><p className="font-semibold">{to}</p></div>
    </div>
  );
}

function CopyButton({ text, inline }: { text: string; inline?: boolean }) {
  const { toast } = useToast();
  return (
    <Button size={inline ? "icon" : "sm"} variant="ghost" className={inline ? "h-5 w-5" : ""} aria-label="Copy"
      onClick={() => { navigator.clipboard?.writeText(text).then(() => toast({ title: "Copied" })).catch(() => undefined); }}>
      <Copy className="h-3.5 w-3.5" />{!inline && <span className="ml-1">Copy</span>}
    </Button>
  );
}

/** "Rewrite my deck": the founder's own file back with better words, design untouched. */
function RewriteOffer({ reviewId, source, hasBlocks }: { reviewId: string; source: "pdf" | "pptx" | "gslides"; hasBlocks: boolean }) {
  const editable = source === "pptx" || source === "gslides";
  return (
    <Card className="p-4 flex flex-wrap items-center gap-3 border-primary/40 bg-primary/5" data-testid="deck-rewrite-offer" data-gee="deck-rewrite-offer">
      <div className="flex-1 min-w-[220px]">
        <p className="font-semibold text-sm">{editable ? "Rewrite my deck, keep my design" : "Get the rewrite, slide by slide"}</p>
        <p className="text-xs text-muted-foreground">
          {editable
            ? "Deck Doctor rewrites the words inside your own text boxes, using this review and your Vault facts. Same template, same layout, same pictures and charts. You accept each change, then download your file."
            : "Every slide's new words, measured to fit your boxes, to paste into your design. For a ready-to-use file, upload the PowerPoint (.pptx) instead."}
        </p>
      </div>
      {editable || hasBlocks
        ? <Button asChild size="sm" className="h-10"><Link to={`/deck/rewrite?review=${reviewId}`} data-testid="deck-rewrite-start"><PenLine className="h-4 w-4 mr-1" />{editable ? "Rewrite my deck" : "Get the rewrite sheet"}</Link></Button>
        : <p className="text-xs text-muted-foreground">Upload this deck again to get its rewrite sheet.</p>}
    </Card>
  );
}
