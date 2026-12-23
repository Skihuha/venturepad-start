// ── The Founder DNA report ───────────────────────────────────────────────────
// Order, for a founder deciding what to do next:
//   type → since last time → ready for your stage (checklist) → should you raise now
//   (+ open funding calls) → strengths and blind spots, with their own words →
//   questions investors will ask (→ Simulator) → what an investor hears → 2-week plan →
//   save answers to the Vault → about your type (dials, traits, co-founder).
import { useState } from "react";
import { InvestorOptIn } from "@/components/investor/FounderInvestorCards";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowRight, CheckCircle2, Circle, Download, Dna, History, AlertCircle, RefreshCw, Save, ThumbsUp, Flame, HelpCircle, Coins, ChevronDown } from "@/components/icons";
import { EmojiIcon, emojiIcon } from "@/components/icons/emoji-icon";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { dialPct, MONEY, STAGES, type DnaReport, type PlanTool } from "@/lib/founder-dna";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { GSpeechBubble } from "@/components/g/GSpeechBubble";
import { GCelebrate } from "@/components/g/GCelebrate";
import { G_RESULTS } from "@/content/g-copy";

const TOOL: Partial<Record<PlanTool, { label: string; href: string }>> = {
  deck: { label: "Deck Doctor", href: "/deck/review" },
  simulation: { label: "Pitch Simulator", href: "/simulation" },
  deal: { label: "Deal Room", href: "/term-sheet" },
  vault: { label: "Founder Vault", href: "/project" },
  investor_agent: { label: "Investor Match", href: "/investor-agent" },
  funding: { label: "Funding calls", href: "/opportunities" },
  tracker: { label: "Investor tracker", href: "/crm" },
  events: { label: "Events", href: "/sessions" },
};
const DIALS: Array<{ key: "build" | "risk" | "decide"; left: string; right: string }> = [
  { key: "build", left: "Builder", right: "Seller" },
  { key: "risk", left: "Careful", right: "Bold" },
  { key: "decide", left: "Gut", right: "Data" },
];
const fmt = (d: string) => new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export function DnaReportView({ report: r, onRetake }: { report: DnaReport; onRetake: () => void }) {
  const t = r.type;
  const strengths = r.receipts.filter((x) => x.kind === "strength");
  const risks = r.receipts.filter((x) => x.kind === "risk");
  const questionOf = (id: string) => r.answers?.texts?.find((x) => x.id === id)?.question;
  const stageLabel = STAGES.find((s) => s.id === r.stage)?.label ?? "your stage";
  const checklist = r.checklist ?? [];
  const byChecklist = r.score_basis === "checklist" && checklist.length > 0;
  const since = r.since;

  return (
    <div className="space-y-5" data-testid="dna-report">
      {/* The type */}
      <Card className="p-6 sm:p-8 text-center space-y-3 bg-gradient-to-br from-primary/10 via-card to-card border-primary/30">
        <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Your Founder Type</p>
        <EmojiIcon emoji={t.emoji} fallback={Dna} className="h-16 w-16 mx-auto text-primary" />
        <h1 className="text-3xl sm:text-4xl font-black tracking-tight" data-testid="dna-type">{t.name}</h1>
        <p className="text-base font-semibold">{t.hype}</p>
        {r.tone !== "gentle" && <p className="text-sm text-muted-foreground italic"><Flame className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle text-orange-500" />{t.roast}</p>}
        {r.headline && r.headline !== t.hype && <p className="text-sm border-t pt-3 mt-3">“{r.headline}”</p>}
        <div className="flex flex-wrap justify-center gap-2 pt-2">
          <Button size="sm" variant="outline" onClick={() => downloadCard(r)}><Download className="h-4 w-4 mr-1" />Share card</Button>
          <Button size="sm" variant="ghost" onClick={onRetake}><RefreshCw className="h-4 w-4 mr-1" />Retake</Button>
        </div>
      </Card>

      {/* Since last time */}
      {since && (
        <Card className="p-4 text-sm flex gap-3" data-testid="dna-since">
          <History className="h-5 w-5 text-primary shrink-0 mt-0.5" />
          {since.older_scoring ? (
            <p>Your last Founder DNA ({fmt(since.at)}) was scored the old way, so the numbers can't be compared. From now on, each retake shows what moved.</p>
          ) : (
            <div className="space-y-1">
              <p className="font-bold">Since {fmt(since.at)}: {since.prev_score} → {Math.round(r.readiness_score)}
                {(since.fixes_total ?? 0) > 0 && <span className="font-normal text-muted-foreground"> · {since.fixes_done} of {since.fixes_total} blind spots fixed</span>}</p>
              {!!since.now_yes?.length && <p className="text-muted-foreground">Now ticked: {since.now_yes.join(" · ")}</p>}
            </div>
          )}
        </Card>
      )}

      {!r.ai && (
        <Card className="p-4 text-sm border-amber-500/40 bg-amber-500/5">
          MyGee couldn't read your written answers in depth just now, so this report shows your type without the checklist or receipts. You weren't charged. Retake later for the full read.
        </Card>
      )}

      {/* Ready for your stage: the checklist */}
      <Card className="p-5 space-y-3" data-testid="dna-checklist">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-black">{byChecklist ? "What investors at your stage check" : "How specific your answers were"}</h2>
            <p className="text-xs text-muted-foreground">Stage: {stageLabel}</p>
          </div>
          <div className="text-right shrink-0">
            <div className="text-2xl font-black">{Math.round(r.readiness_score)}<span className="text-sm text-muted-foreground font-bold">/100</span></div>
            <div className="text-xs text-muted-foreground font-bold uppercase">{byChecklist ? "Ready for your stage" : r.version === 3 ? "Answer clarity" : "Investor-ready"}</div>
          </div>
        </div>
        {byChecklist ? (
          <ul className="space-y-2">
            {checklist.map((c) => (
              <li key={c.id} className="flex gap-2.5 text-sm" data-testid={`dna-check-${c.id}`}>
                {c.status === "yes" ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                  : c.status === "partly" ? <AlertCircle className="h-5 w-5 shrink-0 text-amber-500" />
                  : <Circle className="h-5 w-5 shrink-0 text-muted-foreground/50" />}
                <div className="min-w-0">
                  <p className={cn("font-semibold", c.status === "no" && "text-muted-foreground")}>{c.label}{c.status === "partly" && <span className="font-normal text-amber-600"> · partly</span>}</p>
                  {c.quote && <p className="text-xs text-muted-foreground">You said: “{c.quote}”</p>}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">This reads how specific your written answers were: names, numbers, dates.</p>
        )}
        {byChecklist && <p className="text-xs text-muted-foreground">Ticked only from your own words. A full tick is 2 points, “partly” is 1.</p>}
      </Card>

      {/* Should you raise now? */}
      {r.raise && (
        <Card className={cn("p-5 space-y-3 border-2", r.raise.ready ? "border-emerald-500/40" : "border-amber-500/40")} data-testid="dna-raise">
          <h2 className="font-black flex items-center gap-2"><Coins className="h-5 w-5 text-primary" />Should you raise now?</h2>
          <p className="text-lg font-black">{r.raise.ready ? "Yes — start with " : "Not yet. What fits you now: "}{MONEY[r.raise.money]?.label ?? r.raise.money}</p>
          <p className="text-sm">{r.raise.why}</p>
          {r.raise.before && <p className="text-sm rounded-[8px] bg-primary/5 border border-primary/20 p-3"><b>Before you ask anyone for money: </b>{r.raise.before}</p>}
          {!!r.funding_calls?.length && (
            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Open now and a fit for you</p>
              {r.funding_calls.map((c) => (
                <Link key={c.id} to="/opportunities" className="flex items-center justify-between gap-2 min-h-11 rounded-[8px] border p-2.5 text-sm hover:border-accent/40">
                  <span className="min-w-0">
                    <span className="block font-semibold truncate">{c.title}</span>
                    <span className="block text-xs text-muted-foreground truncate">{[c.organization, c.amount_display].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="text-xs text-muted-foreground shrink-0">{c.is_rolling ? "Rolling" : c.deadline ? `Closes ${new Date(c.deadline).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : ""}</span>
                </Link>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {(r.raise.money === "angels" || r.raise.money === "seed_vc")
              ? <Button size="sm" asChild><Link to="/investor-agent">Find investors who fit <ArrowRight className="h-4 w-4 ml-1" /></Link></Button>
              : <Button size="sm" asChild><Link to="/opportunities">See all funding calls <ArrowRight className="h-4 w-4 ml-1" /></Link></Button>}
          </div>
        </Card>
      )}

      {/* MyGee walks in only now, with the real result: blind spots if there are any. */}
      <div className="relative">
        <GSpeechBubble message={risks.length > 0 ? G_RESULTS.dnaComplete : G_RESULTS.dnaNoRisks} reaction="nod" announce testId="g-dna-complete" />
        {/* A finished Founder DNA is a real milestone: confetti once per report. */}
        <GCelebrate id={`dna:${r.session_id}`} />
      </div>

      {/* Receipts */}
      {strengths.length > 0 && (
        <Section title="Your superpowers — with receipts" icon={<ThumbsUp className="h-4 w-4 text-emerald-600" />}>
          {strengths.map((x, i) => <ReceiptCard key={i} quote={x.quote} means={x.means} question={questionOf(x.question_id)} good />)}
        </Section>
      )}
      {risks.length > 0 && (
        <Section title="Your blind spots — with receipts" icon={<AlertTriangle className="h-4 w-4 text-amber-600" />}>
          {risks.map((x, i) => <ReceiptCard key={i} quote={x.quote} means={x.means} fix={x.fix} question={questionOf(x.question_id)} />)}
          {r.version === 3 && risks.some((x) => x.fix) && <p className="text-xs text-muted-foreground">These fixes are on your Home page as to-dos. Tick them off, then retake to see what moved.</p>}
        </Section>
      )}

      {/* Questions investors will ask */}
      {!!r.investor_questions?.length && (
        <Card className="p-5 space-y-3" data-testid="dna-questions">
          <h2 className="font-black flex items-center gap-2"><HelpCircle className="h-4 w-4 text-primary" />Questions investors will ask you</h2>
          <ol className="space-y-2">
            {r.investor_questions.map((q, i) => (
              <li key={i} className="flex gap-3 text-sm"><span className="h-6 w-6 shrink-0 rounded-full bg-primary/10 text-primary font-black text-xs flex items-center justify-center">{i + 1}</span><span className="flex-1">{q}</span></li>
            ))}
          </ol>
          <Button size="sm" asChild><Link to="/simulation">Practise them in the Pitch Simulator <ArrowRight className="h-4 w-4 ml-1" /></Link></Button>
          <p className="text-xs text-muted-foreground">Your practice investor will have these questions too.</p>
        </Card>
      )}

      {r.investor_hears && (
        <Card className="p-5 space-y-1"><h2 className="font-black">What an investor will hear</h2><p className="text-sm">{r.investor_hears}</p></Card>
      )}

      {/* Plan */}
      <Card className="p-5 space-y-3">
        <h2 className="font-black">Your next 2 weeks</h2>
        <ol className="space-y-2">
          {r.plan.map((p, i) => (
            <li key={i} className="flex items-start gap-3 text-sm">
              <span className="h-6 w-6 shrink-0 rounded-full bg-primary/10 text-primary font-black text-xs flex items-center justify-center">{i + 1}</span>
              <span className="flex-1">{p.action}</span>
              {TOOL[p.tool] && <Button size="sm" variant="outline" asChild><Link to={TOOL[p.tool]!.href}>{TOOL[p.tool]!.label}</Link></Button>}
            </li>
          ))}
        </ol>
      </Card>

      {r.version === 3 && <SaveToVault report={r} />}
      <InvestorOptIn context="dna" />

      {/* About your type: dials, traits, co-founder (folded away) */}
      <AboutType report={r} />
    </div>
  );
}

/** Copies what they wrote into the Founder Vault, only into fields that are still empty. */
function SaveToVault({ report: r }: { report: DnaReport }) {
  const { toast } = useToast();
  const [state, setState] = useState<"idle" | "saving" | "done">("idle");
  const answer = (id: string) => r.answers?.texts?.find((x) => x.id === id)?.answer?.trim() ?? "";
  const fields: Array<[string, string, string]> = [
    ["solution", "What you do", answer("what")],
    ["team", "Your team", answer("team")],
    ["use_of_funds", "What the money is for", answer("money")],
  ].filter(([, , v]) => v) as Array<[string, string, string]>;
  if (!fields.length) return null;

  const save = async () => {
    setState("saving");
    try {
      const cur = await apiClient.get<{ dna?: Record<string, unknown> }>("/vault/identity");
      const dna = { ...(cur?.dna ?? {}) };
      const saved: string[] = [], kept: string[] = [];
      for (const [key, label, value] of fields) {
        if (typeof dna[key] === "string" && (dna[key] as string).trim()) kept.push(label);
        else { dna[key] = value; saved.push(label); }
      }
      if (saved.length) await apiClient.post("/vault/identity", { dna });
      setState("done");
      toast({
        title: saved.length ? `Saved to your Founder Vault: ${saved.join(", ")}` : "Your Vault already had these",
        description: kept.length ? `Kept what you'd already written for: ${kept.join(", ")}.` : "Deck Doctor, the Simulator and the Investor Match start from it.",
      });
    } catch {
      setState("idle");
      toast({ title: "Couldn't save to your Vault", description: "Try again in a moment.", variant: "destructive" });
    }
  };
  return (
    <Card className="p-5 space-y-2" data-testid="dna-save-vault">
      <h2 className="font-black">Use these answers everywhere</h2>
      <p className="text-sm text-muted-foreground">Save {fields.map(([, l]) => l.toLowerCase()).join(", ")} to your Founder Vault, so Deck Doctor, the Simulator and the Investor Match start from what you wrote. Anything you've already written there is kept.</p>
      <Button size="sm" onClick={save} disabled={state !== "idle"}>
        <Save className="h-4 w-4 mr-1" />{state === "done" ? "Saved" : state === "saving" ? "Saving…" : "Save to my Founder Vault"}
      </Button>
    </Card>
  );
}

function AboutType({ report: r }: { report: DnaReport }) {
  const [open, setOpen] = useState(false);
  const t = r.type;
  return (
    <Card className="p-0 overflow-hidden" data-testid="dna-about-type">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 min-h-12 px-5 text-left font-black">
        About {t.name}: your dials and traits
        <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="px-5 pb-5 space-y-4">
          {DIALS.map((d) => {
            const v = dialPct(r.dials[d.key]);
            return (
              <div key={d.key} className="space-y-1">
                <div className="flex justify-between text-xs font-bold"><span className={cn(v <= 0 && "text-primary")}>{d.left}</span><span className={cn(v > 0 && "text-primary")}>{d.right}</span></div>
                <div className="relative h-2 rounded-full bg-secondary">
                  <div className="absolute top-1/2 -translate-y-1/2 h-4 w-4 rounded-full bg-primary border-2 border-background shadow" style={{ left: `calc(${(v + 100) / 2}% - 8px)` }} />
                </div>
              </div>
            );
          })}
          <div className="grid sm:grid-cols-2 gap-3 text-sm">
            <div><p className="font-bold mb-1">Usually great at</p><ul className="list-disc pl-4 space-y-0.5">{t.strengths.map((s) => <li key={s}>{s}</li>)}</ul></div>
            <div><p className="font-bold mb-1">Usually trips over</p><ul className="list-disc pl-4 space-y-0.5">{t.risks.map((s) => <li key={s}>{s}</li>)}</ul></div>
          </div>
          <p className="text-sm"><b>The co-founder who completes you:</b> <EmojiIcon emoji={t.cofounder.emoji} className="inline-block h-4 w-4 mx-1 -mt-0.5 align-middle text-primary" />{t.cofounder.name}, your opposite on every dial.</p>
        </div>
      )}
    </Card>
  );
}

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return <Card className="p-5 space-y-3"><h2 className="font-black flex items-center gap-2">{icon}{title}</h2>{children}</Card>;
}

function ReceiptCard({ quote, means, fix, question, good }: { quote: string; means: string; fix?: string; question?: string; good?: boolean }) {
  return (
    <div className={cn("rounded-lg border-l-4 bg-secondary/30 p-3 text-sm space-y-1", good ? "border-l-emerald-500" : "border-l-amber-500")} data-testid="dna-receipt">
      <p><span className="text-xs font-black uppercase text-muted-foreground">You said</span>{question && <span className="text-xs text-muted-foreground"> · {question}</span>}</p>
      <p className="font-semibold">“{quote}”</p>
      <p><span className="text-xs font-black uppercase text-muted-foreground">What that means </span>{means}</p>
      {fix && <p className="text-primary font-semibold">→ {fix}</p>}
    </div>
  );
}

/** A 1080×1350 PNG of the type, for WhatsApp status / LinkedIn. */
function downloadCard(r: DnaReport) {
  const c = document.createElement("canvas");
  c.width = 1080; c.height = 1350;
  const x = c.getContext("2d");
  if (!x) return;
  const g = x.createLinearGradient(0, 0, 1080, 1350);
  g.addColorStop(0, "#0b1210"); g.addColorStop(1, "#1d2b16");
  x.fillStyle = g; x.fillRect(0, 0, 1080, 1350);
  x.textAlign = "center";
  x.fillStyle = "#7ED957"; x.font = "bold 36px system-ui, sans-serif"; x.fillText("MY FOUNDER TYPE", 540, 170);
  // The founder type's icon, drawn from the same glyph the page shows.
  const glyph = (emojiIcon(r.type.emoji) ?? Dna).glyph;
  if (glyph) {
    const size = 200, k = size / Math.max(glyph.w, glyph.h);
    x.save(); x.translate(540 - size / 2, 270); x.scale(k, k);
    x.fillStyle = "#7ED957"; x.fill(new Path2D(glyph.d)); x.restore();
  }
  x.fillStyle = "#ffffff"; x.font = "bold 84px system-ui, sans-serif"; x.fillText(r.type.name, 540, 620);
  x.font = "40px system-ui, sans-serif"; x.fillStyle = "#d4d4d4";
  wrap(x, r.type.hype, 540, 720, 900, 54);
  x.fillStyle = "#a3a3a3"; x.font = "italic 34px system-ui, sans-serif";
  wrap(x, r.type.roast, 540, 900, 900, 48);
  x.fillStyle = "#7ED957"; x.font = "bold 34px system-ui, sans-serif"; x.fillText("Find yours on VenturePrep", 540, 1240);
  const name = `founder-type-${r.type.id}.png`;
  const fallback = () => {
    const a = document.createElement("a");
    a.download = name;
    a.href = c.toDataURL("image/png");
    a.click();
  };
  // Phones: open the share sheet (WhatsApp status, LinkedIn…) with the image.
  c.toBlob((blob) => {
    if (!blob) return fallback();
    const file = new File([blob], name, { type: "image/png" });
    const text = `I'm "${r.type.name}". What kind of founder are you? ${window.location.origin}/agent0`;
    if (navigator.canShare?.({ files: [file] })) {
      navigator.share({ files: [file], text }).catch(() => { /* closed the sheet */ });
    } else fallback();
  }, "image/png");
}
function wrap(x: CanvasRenderingContext2D, text: string, cx: number, y: number, max: number, lh: number) {
  let line = "";
  for (const w of text.split(" ")) {
    const test = line ? `${line} ${w}` : w;
    if (x.measureText(test).width > max && line) { x.fillText(line, cx, y); line = w; y += lh; } else line = test;
  }
  if (line) x.fillText(line, cx, y);
}

/** Reports from before December 2026 (six archetypes, no receipts). */
export function LegacyReportView({ report: r, onRetake }: { report: Record<string, unknown>; onRetake: () => void }) {
  const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => (typeof x === "string" ? x : (x as { title?: string; description?: string })?.title ?? (x as { description?: string })?.description ?? "")).filter(Boolean) : []);
  return (
    <div className="space-y-4" data-testid="dna-legacy">
      <Card className="p-6 text-center space-y-2">
        <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Your earlier Founder DNA</p>
        <h1 className="text-3xl font-black">{String(r.archetype ?? "Founder")}</h1>
        {r.archetype_tag ? <p className="text-muted-foreground">{String(r.archetype_tag)}</p> : null}
      </Card>
      <div className="grid sm:grid-cols-2 gap-3">
        <Card className="p-4"><h3 className="font-black text-sm mb-1">Strengths</h3><ul className="list-disc pl-4 text-sm">{list(r.strengths).slice(0, 5).map((s) => <li key={s}>{s}</li>)}</ul></Card>
        <Card className="p-4"><h3 className="font-black text-sm mb-1">Blind spots</h3><ul className="list-disc pl-4 text-sm">{list(r.weaknesses ?? r.blind_spots).slice(0, 5).map((s) => <li key={s}>{s}</li>)}</ul></Card>
      </div>
      <Card className="p-5 text-center space-y-2 border-primary/40">
        <p className="font-black">Founder DNA got a glow-up</p>
        <p className="text-sm text-muted-foreground">New questions, a Founder Type, and a report that quotes your own words back to you. First one's free.</p>
        <Button onClick={onRetake}>Find my Founder Type</Button>
      </Card>
    </div>
  );
}
