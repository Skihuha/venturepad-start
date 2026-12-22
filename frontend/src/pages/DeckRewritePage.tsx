// ── Deck Rewrite: new words in the founder's own boxes ──────────────────────
// From a finished Deck Doctor review: choose the slides, Deck Doctor rewrites the words
// inside the text boxes the deck already has (same template, layout, pictures, charts),
// then the founder accepts, edits or rejects each line and downloads their own file.
// PowerPoint → the same .pptx back. PDF → a rewrite sheet measured to fit each box.
// Google Slides (when switched on) → written straight into the presentation.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Check, CheckCircle2, Download, Eye, FileText, Info, Loader2, PenLine, RotateCcw, Save, Stethoscope, X } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { BuySheet } from "@/components/billing/BuySheet";
import { GLoading } from "@/components/g/GLoading";
import { GSpeechBubble } from "@/components/g/GSpeechBubble";
import { G_LOADING_COPY, G_RESULTS } from "@/content/g-copy";
import { deckDoctor, readPptx, type DeckReviewRow } from "@/lib/deck-doctor";
import { downloadText } from "@/lib/deck-export";
import { uploadDoc } from "@/lib/vault-api";
import { supabase } from "@/lib/supabase";
import {
  type Change, type Decision, deckRewrite, emphasis, fitNow, type Geometry, REASON_LABEL, reMark, RewriteError, type RewriteRow, sheetDoc, sheetFileName, stripMarkers,
} from "@/lib/deck-rewrite";
import { buildRequests, GSLIDES_ON, type GModel, presentationId, readPresentation, toModel, writePresentation } from "@/lib/gslides";

type Status = Decision["status"];
const PAGE = 20;
const KIND_LABEL: Record<Change["kind"], string> = { headline: "Headline", line: "Text", cell: "Table cell", notes: "Speaker notes", new_slide: "New slide", order: "Order" };

export default function DeckRewritePage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const reviewId = params.get("review");
  const rewriteId = params.get("id");
  const [review, setReview] = useState<DeckReviewRow | null>(null);
  const [row, setRow] = useState<RewriteRow | null>(null);
  const [phase, setPhase] = useState<"loading" | "setup" | "working" | "result" | "gslides">("loading");
  const [buyOpen, setBuyOpen] = useState(false);
  const [gmodel, setGmodel] = useState<{ id: string; g: GModel } | null>(null);

  // load the review, and the latest rewrite of it if there is one
  useEffect(() => {
    let off = false;
    (async () => {
      if (rewriteId) {
        const r = await deckRewrite.get(rewriteId);
        if (off) return;
        if (!r) { setPhase(reviewId ? "setup" : "gslides"); return; }
        setRow(r);
        if (r.review_id) setReview(await deckDoctor.get(r.review_id));
        setPhase(r.status === "ready" ? "result" : "setup");
        return;
      }
      if (!reviewId) { setPhase(GSLIDES_ON ? "gslides" : "setup"); return; }
      const rv = await deckDoctor.get(reviewId);
      if (off) return;
      setReview(rv);
      const prior = (await deckRewrite.forReview(reviewId)).find((r) => r.status === "ready");
      if (prior) { setRow(prior); setParams({ review: reviewId, id: prior.id }, { replace: true }); setPhase("result"); }
      else setPhase("setup");
    })().catch(() => setPhase("setup"));
    return () => { off = true; };
  }, [reviewId, rewriteId]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = async (opts: { slides: number[] | null; notes: boolean; reorder: boolean; add_missing: boolean }) => {
    if (!review) return;
    setPhase("working");
    try {
      const r = await deckRewrite.start(review.id, opts, gmodel?.g.model);
      const full = await deckRewrite.get(r.id);
      setRow(full ?? (r as unknown as RewriteRow));
      setParams({ review: review.id, id: r.id }, { replace: true });
      setPhase("result");
      if (r.charged) toast({ title: "1 deck used from your package" });
    } catch (e) {
      const err = e instanceof RewriteError ? e : new RewriteError("Something went wrong. Nothing was charged.", "unavailable");
      if (err.code === "insufficient_credits") setBuyOpen(true);
      toast({ title: err.code === "insufficient_credits" ? "You need a deck from a package" : "Deck Rewrite couldn't finish", description: err.message, variant: "destructive" });
      setPhase("setup");
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-5" data-testid="deck-rewrite">
      <BuySheet open={buyOpen} preferProduct="day" onClose={() => setBuyOpen(false)} onPaid={() => setBuyOpen(false)} />
      <div className="flex flex-wrap items-center gap-3">
        <div className="h-10 w-10 rounded-xl bg-blue-500/10 flex items-center justify-center"><PenLine className="h-5 w-5 text-blue-500" /></div>
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl font-black tracking-tight">Deck Rewrite</h1>
          <p className="text-sm text-muted-foreground">New words inside your own text boxes. Your template, layout, pictures and charts stay as they are.</p>
        </div>
        {review && <Button asChild variant="outline" size="sm" className="h-10"><Link to={`/deck/review?id=${review.id}`}><ArrowLeft className="h-4 w-4 mr-1" />Back to the review</Link></Button>}
      </div>

      {phase === "loading" && <Card className="p-8 text-center"><Loader2 className="h-5 w-5 animate-spin mx-auto" /></Card>}

      {phase === "gslides" && (
        <GoogleSlidesStart onReady={(rv, id, g) => { setReview(rv); setGmodel({ id, g }); setParams({ review: rv.id }, { replace: true }); setPhase("setup"); }} />
      )}

      {phase === "setup" && !review && (
        <Card className="p-6 text-center space-y-3">
          <Stethoscope className="h-6 w-6 mx-auto text-blue-500" />
          <p className="font-bold">Start with a Deck Doctor review</p>
          <p className="text-sm text-muted-foreground">The rewrite answers what the review found, so review your deck first. Upload the PowerPoint (.pptx) to get your own file back rewritten.</p>
          <Button asChild><Link to="/deck/review">Review my deck</Link></Button>
        </Card>
      )}

      {phase === "setup" && review && (
        review.source_kind === "gslides" && !gmodel
          ? <GoogleSlidesStart reopen={review} onReady={(rv, id, g) => { setReview(rv); setGmodel({ id, g }); }} />
          : <Setup review={review} onStart={start} />
      )}

      {phase === "working" && (
        <Card className="p-6 sm:p-10 text-center" data-testid="rewrite-working">
          <GLoading message={G_LOADING_COPY.deckRewrite} detail="Every new line is measured against its box. Usually 1–2 minutes. Don't close this tab." />
        </Card>
      )}

      {phase === "result" && row && (
        <Result row={row} review={review} gmodel={gmodel} onRow={setRow}
          onAgain={() => { setRow(null); setParams(review ? { review: review.id } : {}, { replace: true }); setPhase("setup"); }}
          onReviewed={(id) => navigate(`/deck/review?id=${id}`)} />
      )}
    </div>
  );
}

// ── Setup: which slides, which extras ────────────────────────────────────────
function Setup({ review, onStart }: { review: DeckReviewRow; onStart: (o: { slides: number[] | null; notes: boolean; reorder: boolean; add_missing: boolean }) => void }) {
  const cards = review.result?.cards ?? [];
  const weak = cards.filter((c) => c.verdict !== "works").map((c) => c.n);
  const [picked, setPicked] = useState<number[]>(weak.length ? weak : cards.map((c) => c.n));
  const [notes, setNotes] = useState(true);
  const [reorder, setReorder] = useState(false);
  const [addMissing, setAddMissing] = useState(false);
  const pptx = review.source_kind === "pptx";
  const outOfOrder = (review.result?.map?.rows ?? []).some((r) => r.status === "out_of_order");
  const drafts = review.result?.deck?.drafts ?? [];
  const toggle = (n: number) => setPicked((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n].sort((a, b) => a - b)));
  return (
    <Card className="p-5 space-y-4" data-testid="rewrite-setup">
      <div className="rounded-lg bg-secondary/50 p-3 text-sm">
        <b>{review.title}</b>{" · "}
        {pptx ? "PowerPoint: you'll get the same file back with new words." : review.source_kind === "gslides" ? "Google Slides: the new words go straight into your presentation." : "PDF: you'll get a rewrite sheet measured to fit each box. Upload the .pptx for a ready file."}
      </div>
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <p className="text-sm font-bold flex-1">Slides to rewrite</p>
          <Button size="sm" variant="ghost" onClick={() => setPicked(cards.map((c) => c.n))}>All</Button>
          <Button size="sm" variant="ghost" onClick={() => setPicked(weak)}>Only the ones to fix</Button>
        </div>
        <div className="flex flex-wrap gap-2">
          {cards.map((c) => (
            <button key={c.n} type="button" onClick={() => toggle(c.n)} data-testid={`rewrite-slide-${c.n}`}
              className={cn("min-h-[40px] min-w-[40px] rounded-lg border px-3 text-sm font-bold", picked.includes(c.n) ? "border-primary bg-primary/10" : "text-muted-foreground")}
              aria-pressed={picked.includes(c.n)} title={c.doing}>
              {c.n}{c.verdict === "rewrite" ? " !" : ""}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Slides marked ! are the ones Deck Doctor said to rewrite.</p>
      </div>
      {pptx && (
        <div className="space-y-3">
          <label className="flex items-start gap-3 text-sm min-h-[40px]"><Checkbox checked={notes} onCheckedChange={(v) => setNotes(!!v)} className="mt-0.5" />
            <span><b>Talk track in your speaker notes.</b> What to say on each slide and the question to be ready for. Added below your own notes.</span></label>
          {outOfOrder && (
            <label className="flex items-start gap-3 text-sm min-h-[40px]"><Checkbox checked={reorder} onCheckedChange={(v) => setReorder(!!v)} className="mt-0.5" />
              <span><b>Suggest the order investors expect.</b> You choose whether to use it before you download.</span></label>
          )}
          {drafts.length > 0 && (
            <label className="flex items-start gap-3 text-sm min-h-[40px]"><Checkbox checked={addMissing} onCheckedChange={(v) => setAddMissing(!!v)} className="mt-0.5" />
              <span><b>Draft the missing slides</b> ({drafts.map((d) => d.label).join(", ")}) in the layout of one of your own text slides. You choose whether to add them.</span></label>
          )}
        </div>
      )}
      <Button className="w-full" size="lg" disabled={!picked.length} onClick={() => onStart({ slides: picked.length === cards.length ? null : picked, notes, reorder, add_missing: addMissing })} data-testid="rewrite-go">
        <PenLine className="h-4 w-4 mr-2" />Rewrite {picked.length === cards.length ? "my deck" : `${picked.length} slide${picked.length === 1 ? "" : "s"}`}
      </Button>
      <p className="text-xs text-muted-foreground text-center">Uses 1 deck from your package. Given back if it fails or nothing needs changing. Applying and downloading are free.</p>
    </Card>
  );
}

// ── Result: every change, the founder decides ───────────────────────────────
function Result({ row, review, gmodel, onRow, onAgain, onReviewed }: {
  row: RewriteRow; review: DeckReviewRow | null; gmodel: { id: string; g: GModel } | null;
  onRow: (r: RewriteRow) => void; onAgain: () => void; onReviewed: (id: string) => void;
}) {
  const { toast } = useToast();
  const [decisions, setDecisions] = useState<Record<string, Decision>>(() => ({ ...(row.decisions ?? {}) }));
  const [checking, setChecking] = useState(false);
  const [previews, setPreviews] = useState<Record<number, { before: string; after: string }>>({});
  const [useOrder, setUseOrder] = useState(false);
  const [addJobs, setAddJobs] = useState<string[]>([]);
  const [busy, setBusy] = useState<"" | "apply" | "vault" | "review" | "gslides">("");
  const [out, setOut] = useState<{ url: string | null; path: string | null } | null>(null);
  const [shown, setShown] = useState(PAGE);
  const changes = row.changes ?? [];
  const status = (c: Change): Status | "needs" => decisions[c.id]?.status ?? (c.flags.includes("needs_number") ? "needs" : "accepted");
  const textOf = (c: Change) => (decisions[c.id]?.status === "edited" && decisions[c.id]?.text) || c.after;

  // the visual check (render service), once per rewrite
  useEffect(() => {
    if (row.source_kind !== "pptx") return;
    if (row.render?.done) { deckRewrite.previews(row.render).then(setPreviews).catch(() => setPreviews({})); return; }
    let off = false;
    setChecking(true);
    deckRewrite.check(row.id).then(async (r) => {
      if (off) return;
      const fresh = await deckRewrite.get(row.id);
      if (fresh) onRow(fresh);
      setPreviews(await deckRewrite.previews(r.render));
    }).catch(() => { /* the line-by-line fit check still holds */ }).finally(() => !off && setChecking(false));
    return () => { off = true; };
  }, [row.id, row.render?.done]); // eslint-disable-line react-hooks/exhaustive-deps

  // save decisions (debounced)
  const pending = useRef<Record<string, Decision>>({});
  const timer = useRef<number | null>(null);
  const decide = useCallback((d: Decision) => {
    setDecisions((m) => ({ ...m, [d.id]: d }));
    pending.current[d.id] = d;
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const list = Object.values(pending.current);
      pending.current = {};
      deckRewrite.decide(row.id, list).catch(() => { /* applied again on download */ });
    }, 800);
  }, [row.id]);
  const allDecisions = (): Decision[] => changes.map((c) => {
    const s = status(c);
    return decisions[c.id] ?? { id: c.id, status: s === "needs" ? "rejected" : (s as Status) };
  });

  const counts = useMemo(() => {
    const st = changes.map(status);
    return {
      accepted: st.filter((s) => s === "accepted" || s === "edited").length,
      needs: changes.filter((c) => status(c) === "needs" || ((status(c) === "accepted") && c.after.includes("[your number]"))).length,
      slides: new Set(changes.map((c) => c.slide)).size,
    };
  }, [changes, decisions]); // eslint-disable-line react-hooks/exhaustive-deps

  const bySlide = useMemo(() => {
    const m = new Map<number, Change[]>();
    for (const c of changes) (m.get(c.slide) ?? m.set(c.slide, []).get(c.slide)!).push(c);
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [changes]);
  const jobOf = (n: number) => row.extras?.slides?.find((s) => s.n === n)?.job ?? "";

  const blockers = changes.filter((c) => {
    const s = status(c);
    return s === "needs" || ((s === "accepted" || s === "edited") && textOf(c).includes("[your number]"));
  });

  const download = async () => {
    if (blockers.length) { toast({ title: "Fill in or reject the lines with [your number]", description: `${blockers.length} line${blockers.length === 1 ? "" : "s"} still need${blockers.length === 1 ? "s" : ""} a real number.`, variant: "destructive" }); return; }
    if (row.source_kind === "pdf") {
      downloadText(sheetFileName(row.title), sheetDoc(row.title, changes, Object.fromEntries(allDecisions().map((d) => [d.id, d]))), "application/msword");
      return;
    }
    setBusy(row.source_kind === "gslides" ? "gslides" : "apply");
    try {
      const r = await deckRewrite.apply(row.id, { decisions: allDecisions(), reorder: useOrder, new_slides: addJobs, ...(gmodel ? { model: gmodel.g.model } : {}) });
      if (row.source_kind === "gslides") {
        if (!gmodel) throw new Error("Open the Google Slides deck again first.");
        await writePresentation(gmodel.id, buildRequests(gmodel.g.refs, r.edits ?? []));
        toast({ title: "Your Google Slides deck is updated", description: "Google keeps the old version under File → Version history." });
      } else {
        setOut({ url: r.url ?? null, path: r.output_path ?? null });
        if (r.url) window.location.assign(r.url);
      }
      if (r.overflow?.length) toast({ title: "Some of your own edits may not fit", description: `${r.overflow.length} edited line${r.overflow.length === 1 ? "" : "s"} might wrap onto an extra line. Check those slides.` });
    } catch (e) {
      toast({ title: "Couldn't make your deck", description: e instanceof Error ? e.message : "Try again.", variant: "destructive" });
    } finally { setBusy(""); }
  };

  const outFile = async (): Promise<File | null> => {
    if (!out?.path) return null;
    const { data } = await supabase.storage.from("vault").download(out.path);
    return data ? new File([data], out.path.split("/").pop() ?? "deck.pptx", { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }) : null;
  };
  const saveToVault = async () => {
    setBusy("vault");
    try {
      const f = await outFile();
      if (!f) throw new Error("Download the deck first.");
      await uploadDoc(f, { section: "overview", display_name: f.name.replace(/\.pptx$/i, "") });
      toast({ title: "Saved to your Founder Vault" });
    } catch (e) {
      toast({ title: "Couldn't save to the Vault", description: e instanceof Error ? e.message : "", variant: "destructive" });
    } finally { setBusy(""); }
  };
  const reviewAgain = async () => {
    if (!review) return;
    setBusy("review");
    try {
      const f = await outFile();
      const { data: { user } } = await supabase.auth.getUser();
      if (!f || !user) throw new Error("Download the deck first.");
      const read = await readPptx(f, user.id);
      const r = await deckDoctor.review({ title: review.title, file_name: f.name, stage: review.stage, slides: read.slides, parent_id: review.id, source_kind: "pptx", source_path: read.source_path });
      if (r.id) onReviewed(r.id);
    } catch (e) {
      toast({ title: "Couldn't review the new version", description: e instanceof Error ? e.message : "", variant: "destructive" });
    } finally { setBusy(""); }
  };

  const ex = row.extras ?? ({} as RewriteRow["extras"]);
  const skipped = (ex.skipped ?? []).filter((s) => s.para >= 0);
  const render = row.render;

  if (!changes.length && !(ex.new_slides?.length) && !ex.order) {
    return (
      <Card className="p-5 space-y-3">
        <GSpeechBubble message={G_RESULTS.rewriteNothing} />
        <DesignNotes row={row} />
        <Button variant="outline" onClick={onAgain}><RotateCcw className="h-4 w-4 mr-1" />Choose other slides</Button>
      </Card>
    );
  }

  return (
    <div className="space-y-4 pb-24" data-testid="rewrite-result">
      <GSpeechBubble message={row.source_kind === "pdf" ? G_RESULTS.rewriteSheet : G_RESULTS.rewriteReady(changes.filter((c) => c.kind !== "notes").length, counts.slides)} />

      <Card className="p-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="flex-1 min-w-[200px]"><b>{counts.accepted}</b> of {changes.length} changes in · {counts.needs > 0 ? <b className="text-amber-700 dark:text-amber-400">{counts.needs} need a number</b> : "no numbers missing"}
          {skipped.length > 0 && <> · {skipped.length} line{skipped.length === 1 ? "" : "s"} kept as you wrote them</>}</span>
        <Button size="sm" variant="outline" onClick={() => changes.forEach((c) => !c.after.includes("[your number]") && decide({ id: c.id, status: "accepted" }))}><Check className="h-4 w-4 mr-1" />Accept all</Button>
        <Button size="sm" variant="ghost" onClick={() => changes.forEach((c) => decide({ id: c.id, status: "rejected" }))}><X className="h-4 w-4 mr-1" />Keep all mine</Button>
      </Card>

      {row.source_kind === "pptx" && (
        <Card className={cn("p-4 text-sm flex items-start gap-3", render?.done && render.available && !(render.slides ?? []).some((s) => s.outside > 0.001) ? "border-emerald-500/40" : "")} data-testid="rewrite-check">
          {checking ? <Loader2 className="h-4 w-4 animate-spin mt-0.5" /> : render?.done && render.available ? <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5" /> : <Info className="h-4 w-4 mt-0.5" />}
          <p className="flex-1">
            {checking ? G_LOADING_COPY.deckRewriteCheck
              : render?.done && render.available ? <>Checked by drawing both versions: {(render.slides ?? []).length} slide{(render.slides ?? []).length === 1 ? "" : "s"} compared{render.withdrawn ? <>, <b>{render.withdrawn}</b> change{render.withdrawn === 1 ? "" : "s"} withdrawn because the words spilled out of their box</> : ", nothing outside your text boxes moved"}.</>
              : "Each new line was measured against its box (same font, size and width) and takes no more lines than yours."}
          </p>
        </Card>
      )}

      {(ex.unknown_fonts?.length ?? 0) > 0 && (
        <Card className="p-3 text-xs text-muted-foreground flex gap-2"><Info className="h-4 w-4 shrink-0" />
          We don't have exact widths for {ex.unknown_fonts.join(", ")}, so lines in {ex.unknown_fonts.length === 1 ? "that font" : "those fonts"} were kept a little shorter to be safe.</Card>
      )}
      {(ex.text_in_image?.length ?? 0) > 0 && (
        <Card className="p-3 text-xs text-muted-foreground flex gap-2"><Info className="h-4 w-4 shrink-0" />
          Slide{ex.text_in_image.length === 1 ? "" : "s"} {ex.text_in_image.join(", ")}: the words are part of a picture, so they were left as they are.</Card>
      )}

      {bySlide.slice(0, shown).map(([n, cs]) => (
        <Card key={n} className="p-4 space-y-3" data-testid={`rewrite-slide-card-${n}`}>
          <div className="flex items-center gap-2">
            <span className="h-8 w-8 rounded-lg bg-secondary flex items-center justify-center text-sm font-black">{n}</span>
            <p className="font-black text-sm flex-1">{jobOf(n) || `Slide ${n}`}</p>
          </div>
          {previews[n] && <Preview pair={previews[n]} n={n} />}
          {cs.map((c) => <ChangeCard key={c.id} change={c} geometry={row.extras?.geometry?.[c.id]} state={status(c)} decision={decisions[c.id]} onDecide={decide} />)}
        </Card>
      ))}
      {bySlide.length > shown && <Button variant="outline" className="w-full" onClick={() => setShown((s) => s + PAGE)}>Show more slides</Button>}

      {ex.order && (
        <Card className="p-4 space-y-2">
          <p className="font-black text-sm">The order investors expect</p>
          <p className="text-sm">Slides in this order: <b>{ex.order.join(" → ")}</b></p>
          <label className="flex items-center gap-3 text-sm min-h-[40px]"><Checkbox checked={useOrder} onCheckedChange={(v) => setUseOrder(!!v)} />Use this order in my file</label>
        </Card>
      )}
      {(ex.new_slides?.length ?? 0) > 0 && (
        <Card className="p-4 space-y-3">
          <p className="font-black text-sm">Missing slides, drafted in your own layout</p>
          <p className="text-xs text-muted-foreground">Each is a copy of slide {ex.new_slides[0].from}'s layout with new words, placed where investors expect it. Drafts with [your number] can't be added until you have the number: edit it in after downloading.</p>
          {ex.new_slides.map((s) => {
            const blocked = s.preview.some((t) => t.includes("[your number]"));
            return (
              <label key={s.job} className={cn("flex items-start gap-3 text-sm rounded-lg border p-3 min-h-[40px]", blocked && "opacity-70")}>
                <Checkbox disabled={blocked} checked={addJobs.includes(s.job)} onCheckedChange={(v) => setAddJobs((j) => (v ? [...j, s.job] : j.filter((x) => x !== s.job)))} className="mt-0.5" />
                <span className="flex-1"><b>{s.label}</b> (after slide {s.after}){s.preview.map((t, i) => <span key={i} className={cn("block", i === 0 ? "font-bold mt-1" : "text-muted-foreground")}>{t}</span>)}</span>
              </label>
            );
          })}
        </Card>
      )}
      <DesignNotes row={row} />
      {skipped.length > 0 && <SkippedNote skipped={skipped} />}

      <div className="fixed bottom-16 md:bottom-4 inset-x-0 z-30 px-4 pointer-events-none">
        <Card className="max-w-4xl mx-auto p-3 flex flex-wrap items-center gap-2 shadow-lg pointer-events-auto" data-gee="rewrite-download">
          <span className="flex-1 min-w-[150px] text-xs text-muted-foreground">{blockers.length ? `${blockers.length} line${blockers.length === 1 ? "" : "s"} need a number first` : row.source_kind === "pdf" ? "Your rewrite sheet, ready to paste" : "Your own file, with the changes you accepted"}</span>
          {row.source_kind === "pptx" && out?.path && <>
            <Button size="sm" variant="outline" className="h-10" disabled={!!busy} onClick={saveToVault}>{busy === "vault" ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />}Save to Vault</Button>
            {review && <Button size="sm" variant="outline" className="h-10" disabled={!!busy} onClick={reviewAgain} title="Uses 1 deck review">{busy === "review" ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Stethoscope className="h-4 w-4 mr-1" />}Review the new version</Button>}
          </>}
          <Button size="sm" className="h-10" disabled={!!busy} onClick={download} data-testid="rewrite-download">
            {busy === "apply" || busy === "gslides" ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : row.source_kind === "pdf" ? <FileText className="h-4 w-4 mr-1" /> : <Download className="h-4 w-4 mr-1" />}
            {row.source_kind === "pdf" ? "Rewrite sheet (Word)" : row.source_kind === "gslides" ? "Write to Google Slides" : "Download my deck (.pptx)"}
          </Button>
        </Card>
      </div>
    </div>
  );
}

function Preview({ pair, n }: { pair: { before: string; after: string }; n: number }) {
  const [after, setAfter] = useState(true);
  return (
    <div className="space-y-2">
      <div className="hidden sm:grid grid-cols-2 gap-2">
        <figure><img src={pair.before} alt={`Slide ${n} before`} className="w-full rounded border" loading="lazy" /><figcaption className="text-xs text-muted-foreground mt-1">Before</figcaption></figure>
        <figure><img src={pair.after} alt={`Slide ${n} with every change`} className="w-full rounded border" loading="lazy" /><figcaption className="text-xs text-muted-foreground mt-1">With every change</figcaption></figure>
      </div>
      <div className="sm:hidden space-y-1">
        <img src={after ? pair.after : pair.before} alt={`Slide ${n} ${after ? "with every change" : "before"}`} className="w-full rounded border" loading="lazy" />
        <Button size="sm" variant="ghost" className="h-10" onClick={() => setAfter((a) => !a)}><Eye className="h-4 w-4 mr-1" />{after ? "Show before" : "Show after"}</Button>
      </div>
    </div>
  );
}

function ChangeCard({ change: c, geometry, state, decision, onDecide }: {
  change: Change; geometry: Geometry | undefined; state: Status | "needs"; decision: Decision | undefined; onDecide: (d: Decision) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(stripMarkers(decision?.text ?? c.after));
  const fit = editing && c.kind !== "notes" ? fitNow(geometry, draft) : null;
  const shownText = state === "edited" && decision?.text ? decision.text : c.after;
  const needs = state === "needs" || ((state === "accepted" || state === "edited") && shownText.includes("[your number]"));
  return (
    <div className={cn("rounded-lg border p-3 space-y-2", state === "rejected" && "opacity-60", needs && "border-amber-500/50")} data-gee={needs ? "rewrite-numbers" : "rewrite-change"} data-testid="rewrite-change">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="font-bold uppercase tracking-wide">{KIND_LABEL[c.kind]}</span>
        {c.kind !== "notes" && <span>{c.lines} of {c.max_lines} line{c.max_lines === 1 ? "" : "s"}</span>}
        {c.flags.includes("vault_number") && <span className="rounded bg-blue-500/10 px-1.5 py-0.5 text-blue-700 dark:text-blue-300">number from your Vault</span>}
        {needs && <span data-gee="rewrite-numbers" className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-800 dark:text-amber-300"><AlertTriangle className="inline h-3 w-3 -mt-0.5 mr-0.5" />needs your number</span>}
      </div>
      {c.kind !== "notes" && c.before && <p className="text-sm text-muted-foreground line-through decoration-1 whitespace-pre-line">{stripMarkers(c.before)}</p>}
      {!editing ? (
        <p className="text-sm whitespace-pre-line">{emphasis(shownText).map((p, i) => (p.strong ? <b key={i}>{p.text}</b> : <span key={i}>{p.text}</span>))}</p>
      ) : (
        <div className="space-y-1">
          <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={Math.max(2, (geometry?.max_lines ?? 2) + 1)} className="text-sm" />
          {fit && <p className={cn("text-xs", fit.ok ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400")}>{fit.ok ? `Fits: ${fit.lines} of ${fit.max} line${fit.max === 1 ? "" : "s"}` : `Too long: ${fit.lines} lines, the box holds ${fit.max}. It may push into what's below.`}</p>}
        </div>
      )}
      {(c.finding || c.why) && <p className="text-xs text-muted-foreground">{c.why || c.finding}</p>}
      {c.sources?.length ? <p className="text-xs text-muted-foreground">From your Vault: {c.sources.map((s) => `${s.label}${s.note ? ` (${s.note})` : ""}`).join("; ")}</p> : null}
      <div className="flex flex-wrap gap-2">
        {!editing ? <>
          <Button size="sm" className="h-10" variant={state === "accepted" || state === "edited" ? "default" : "outline"} disabled={needs && state !== "edited" && shownText.includes("[your number]")}
            onClick={() => onDecide({ id: c.id, status: "accepted" })}><Check className="h-4 w-4 mr-1" />Use this</Button>
          <Button size="sm" className="h-10" variant="outline" onClick={() => { setDraft(stripMarkers(shownText)); setEditing(true); }}><PenLine className="h-4 w-4 mr-1" />{needs ? "Add the number" : "Edit"}</Button>
          <Button size="sm" className="h-10" variant={state === "rejected" ? "default" : "ghost"} onClick={() => onDecide({ id: c.id, status: "rejected" })}><X className="h-4 w-4 mr-1" />Keep mine</Button>
        </> : <>
          <Button size="sm" className="h-10" disabled={!draft.trim() || draft.includes("[your number]")} onClick={() => { onDecide({ id: c.id, status: "edited", text: reMark(c.after, draft.trim()) }); setEditing(false); }}>Save</Button>
          <Button size="sm" className="h-10" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
        </>}
      </div>
    </div>
  );
}

function DesignNotes({ row }: { row: RewriteRow }) {
  const notes = row.extras?.design_notes ?? [];
  if (!notes.length) return null;
  return (
    <Card className="p-4 space-y-2" data-testid="rewrite-design-notes">
      <p className="font-black text-sm">Design notes (nothing was changed)</p>
      <p className="text-xs text-muted-foreground">Your design is yours. These are things investors notice, if you want to look at them.</p>
      <ul className="text-sm space-y-1">{notes.map((n, i) => <li key={i}>{n.slide ? <b>Slide {n.slide}: </b> : null}{n.note}</li>)}</ul>
    </Card>
  );
}

function SkippedNote({ skipped }: { skipped: RewriteRow["extras"]["skipped"] }) {
  const [open, setOpen] = useState(false);
  const why = new Map<string, number>();
  for (const s of skipped) why.set(s.reason, (why.get(s.reason) ?? 0) + 1);
  return (
    <Card className="p-4 text-sm space-y-2">
      <button type="button" className="font-bold text-left min-h-[40px]" onClick={() => setOpen((o) => !o)}>
        {skipped.length} line{skipped.length === 1 ? " was" : "s were"} kept as you wrote {skipped.length === 1 ? "it" : "them"} {open ? "▴" : "▾"}
      </button>
      {open && <ul className="text-xs text-muted-foreground space-y-1">{[...why.entries()].map(([r, n]) => <li key={r}>{n} × the new words {REASON_LABEL[r] ?? r}</li>)}</ul>}
    </Card>
  );
}

// ── Google Slides: read the presentation, review it, then rewrite ──────────
function GoogleSlidesStart({ onReady, reopen }: { onReady: (review: DeckReviewRow, id: string, g: GModel) => void; reopen?: DeckReviewRow }) {
  const { toast } = useToast();
  const [link, setLink] = useState("");
  const [stage, setStage] = useState<DeckReviewRow["stage"]>(reopen?.stage ?? "seed");
  const [busy, setBusy] = useState(false);
  if (!GSLIDES_ON) {
    return (
      <Card className="p-6 text-center space-y-3">
        <p className="font-bold">Using Google Slides?</p>
        <p className="text-sm text-muted-foreground">In Google Slides choose File → Download → Microsoft PowerPoint (.pptx), then upload it to Deck Doctor. You'll get the same deck back, rewritten, to open in Google Slides again.</p>
        <Button asChild><Link to="/deck/review">Upload my deck</Link></Button>
      </Card>
    );
  }
  const go = async () => {
    const id = reopen?.source_path?.startsWith("gslides:") ? reopen.source_path.slice(8) : presentationId(link);
    if (!id) { toast({ title: "Paste the link to your Google Slides deck", variant: "destructive" }); return; }
    setBusy(true);
    try {
      const pres = await readPresentation(id);
      const g = toModel(pres);
      if (reopen) { onReady(reopen, id, g); return; }
      const r = await deckDoctor.review({
        title: (pres.title || "My deck").slice(0, 160), file_name: `${pres.title || "deck"}.gslides`, stage,
        slides: g.slides.map((s) => ({ ...s, portrait: g.model.slideH > g.model.slideW, thumb: null })), source_kind: "gslides", source_path: `gslides:${id}`,
      });
      if (!r.id) throw new Error("This doesn't look like a pitch deck.");
      const row = await deckDoctor.get(r.id);
      if (row) onReady(row, id, g);
    } catch (e) {
      toast({ title: "Couldn't open the presentation", description: e instanceof Error ? e.message : "", variant: "destructive" });
    } finally { setBusy(false); }
  };
  return (
    <Card className="p-5 space-y-3">
      <p className="font-black">{reopen ? "Open your Google Slides deck again" : "Rewrite a Google Slides deck"}</p>
      <p className="text-sm text-muted-foreground">Sign in with the Google account that can edit the deck. Deck Doctor reviews it, rewrites the words in place, and Google keeps the old version under File → Version history.</p>
      {!reopen && <Input placeholder="https://docs.google.com/presentation/d/…" value={link} onChange={(e) => setLink(e.target.value)} />}
      {!reopen && (
        <div className="grid grid-cols-3 gap-2">
          {(["pre_seed", "seed", "series_a"] as const).map((s) => (
            <button aria-pressed={stage === s} key={s} type="button" onClick={() => setStage(s)} className={cn("rounded-lg border p-2 text-sm font-bold min-h-[40px]", stage === s ? "border-primary bg-primary/5" : "")}>{s === "pre_seed" ? "Pre-seed" : s === "seed" ? "Seed" : "Series A"}</button>
          ))}
        </div>
      )}
      <Button className="w-full" disabled={busy} onClick={go}>{busy ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}{reopen ? "Open it" : "Review and rewrite"}</Button>
      {!reopen && <p className="text-xs text-muted-foreground text-center">The review uses 1 deck review; the rewrite 1 deck. Or <Link className="underline" to="/deck/review">upload a PowerPoint or PDF</Link>.</p>}
    </Card>
  );
}
