// ── Founder DNA v4 report ────────────────────────────────────────────────────
// Investors back the founder before the product, so the report reads as a story
// about the founder, then turns it into a plan for the raise:
//   archetype → how you think (six traits, with "because you said") → in the investor
//   room (what they read, the question, how to answer, the strength) → your edge →
//   who completes you → investors who fit how you work → your stage → next 3 moves →
//   since last time → is this you?
import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, ArrowRight, CheckCircle2, Circle, Coins, Dna, Download, Handshake, HelpCircle, History, MessageCircle, RefreshCw, Star, ThumbsUp, Users } from "@/components/icons";
import { EmojiIcon, emojiIcon } from "@/components/icons/emoji-icon";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { trackEvent } from "@/lib/funnel";
import { founderDna, MONEY, TRAITS, V4_STAGES, type DnaV4Report, type PlanTool } from "@/lib/founder-dna";
import { fill } from "@/lib/dna-flow";
import { GSpeechBubble } from "@/components/g/GSpeechBubble";
import { GCelebrate } from "@/components/g/GCelebrate";
import { InvestorOptIn } from "@/components/investor/FounderInvestorCards";
import { EmailReportButton } from "@/components/email/EmailReportButton";
import { G_DNA_V4 } from "@/content/g-copy";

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
const fmt = (d: string) => new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** Opens MyGee chat with a question about one part of the report. */
function askGee(question: string) {
  window.dispatchEvent(new CustomEvent("vp:gee-ask", { detail: { question } }));
}

export function DnaV4ReportView({ report: r, onRetake }: { report: DnaV4Report; onRetake: () => void }) {
  const t = r.type;
  const stageLabel = V4_STAGES.find((s) => s.id === r.stage)?.label ?? "your stage";
  return (
    <div className="space-y-5" data-testid="dna-report" data-version="4">
      {/* The founder an investor meets */}
      <Card className="p-6 sm:p-8 text-center space-y-3 bg-gradient-to-br from-primary/10 via-card to-card border-primary/30">
        <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">{G_DNA_V4.reportOpener}</p>
        <EmojiIcon emoji={t.emoji} fallback={Dna} className="h-16 w-16 mx-auto text-primary" />
        <h1 className="text-3xl sm:text-4xl font-black tracking-tight" data-testid="dna-type">{t.name}</h1>
        <p className="text-base font-semibold">{t.hype}</p>
        {r.tone === "roast" && <p className="text-sm text-muted-foreground italic">{t.roast}</p>}
        {r.headline && r.headline !== t.hype && <p className="text-sm border-t pt-3 mt-3">“{r.headline}”</p>}
        <p className="text-xs text-muted-foreground">
          {r.traits.filter((x) => x.end).map((x) => x.label).join(" · ") || "Balanced on every trait"}
        </p>
        <div className="flex flex-wrap justify-center gap-2 pt-2">
          <Button size="sm" variant="outline" className="min-h-10" onClick={() => shareCard(r)}><Download className="h-4 w-4 mr-1" />Share card</Button>
          <Button size="sm" variant="ghost" className="min-h-10" onClick={onRetake}><RefreshCw className="h-4 w-4 mr-1" />Retake</Button>
        </div>
      </Card>

      {r.session_id && <EmailReportButton kind="dna" id={r.session_id} className="justify-end" />}

      {/* How you think */}
      <Card className="p-5 space-y-4" data-testid="dna-trait-bars" data-gee="dna-trait-bars">
        <div>
          <h2 className="font-black">How you think</h2>
          <p className="text-xs text-muted-foreground">Both ends of every trait are fine. What matters is knowing which way you lean.</p>
        </div>
        {r.traits.map((x) => {
          const tr = TRAITS[x.key];
          return (
            <div key={x.key} className="space-y-1" data-testid={`dna-trait-${x.key}`}>
              <div className="flex justify-between text-xs font-bold">
                <span className={cn(x.score <= -15 && "text-primary")}>{tr.low.label}</span>
                <span className="text-muted-foreground font-semibold">{tr.name}{x.confidence === "low" && x.end ? " · leaning" : ""}</span>
                <span className={cn(x.score >= 15 && "text-primary")}>{tr.high.label}</span>
              </div>
              <div className="relative h-2 rounded-full bg-secondary" role="img" aria-label={`${tr.name}: ${x.label}, ${x.score} on a scale from minus 100 to 100`}>
                <div className="absolute inset-y-0 left-1/2 w-px bg-border" />
                <div className="absolute top-1/2 -translate-y-1/2 h-4 w-4 rounded-full bg-primary border-2 border-background shadow" style={{ left: `calc(${(x.score + 100) / 2}% - 8px)` }} />
              </div>
              {x.because && <p className="text-xs text-muted-foreground">Because you'd pick: “{x.because}”</p>}
            </div>
          );
        })}
        {r.receipts.length > 0 && (
          <div className="space-y-2 border-t pt-3">
            <p className="text-xs font-black uppercase tracking-wide text-muted-foreground">From your stories</p>
            {r.receipts.map((x, i) => (
              <div key={i} className="rounded-lg border-l-4 border-l-primary bg-secondary/30 p-3 text-sm" data-testid="dna-receipt">
                <p className="font-semibold">“{x.quote}”</p>
                <p className="text-muted-foreground">{x.means}</p>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="relative">
        <GSpeechBubble message={G_DNA_V4.roomIntro} reaction="nod" announce testId="g-dna-complete" />
        <GCelebrate id={`dna:${r.session_id}`} />
      </div>

      {/* In the investor room */}
      <section className="space-y-3" data-testid="dna-investor-room" data-gee="dna-investor-room">
        <h2 className="font-black text-lg">In the investor room</h2>
        {r.room.length === 0 && (
          <Card className="p-4 text-sm">You're balanced on every trait, so no one side will jump out at an investor. Lead with your numbers and your story.</Card>
        )}
        {r.room.map((x) => {
          const tool = TOOL[x.tool as PlanTool];
          return (
            <Card key={x.trait} className="p-5 space-y-3" data-testid={`dna-room-${x.trait}`}>
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-black">{x.label} <span className="text-xs font-semibold text-muted-foreground">· {TRAITS[x.trait].name}</span></h3>
              </div>
              {x.personal && <p className="text-sm">{x.personal}</p>}
              <dl className="grid gap-2 text-sm">
                <div className="rounded-[8px] bg-amber-500/5 border border-amber-500/30 p-3"><dt className="text-xs font-black uppercase text-muted-foreground">What an investor may think</dt><dd className="font-semibold">“{x.reads}”</dd></div>
                <div className="rounded-[8px] bg-secondary/40 p-3"><dt className="text-xs font-black uppercase text-muted-foreground">The question you'll get</dt><dd>{x.question}</dd></div>
                <div className="rounded-[8px] bg-primary/5 border border-primary/20 p-3"><dt className="text-xs font-black uppercase text-muted-foreground">How to answer it</dt><dd>{x.counter}</dd></div>
                <div className="rounded-[8px] bg-emerald-500/5 border border-emerald-500/30 p-3"><dt className="text-xs font-black uppercase text-muted-foreground">The strength to lead with</dt><dd>{x.strength}</dd></div>
              </dl>
              <div className="flex flex-wrap gap-2">
                {tool && (
                  <Button size="sm" className="min-h-10" asChild>
                    <Link to={tool.href} onClick={() => trackEvent("dna_counter_clicked", { v: 4, trait: x.trait, tool: x.tool })}>{tool.label} <ArrowRight className="h-4 w-4 ml-1" /></Link>
                  </Button>
                )}
                <Button size="sm" variant="outline" className="min-h-10" onClick={() => askGee(fill(G_DNA_V4.askGeeQuestion, { reads: x.reads }))}>
                  <MessageCircle className="h-4 w-4 mr-1" />{G_DNA_V4.askGee}
                </Button>
              </div>
            </Card>
          );
        })}
      </section>

      {/* Your edge */}
      {r.edge.length > 0 && (
        <Card className="p-5 space-y-2" data-testid="dna-edge" data-gee="dna-edge">
          <h2 className="font-black flex items-center gap-2"><ThumbsUp className="h-4 w-4 text-emerald-600" />Your edge: lead with this</h2>
          <ul className="space-y-1.5 text-sm">{r.edge.map((e) => <li key={e} className="flex gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />{e}</li>)}</ul>
        </Card>
      )}

      {/* Who completes you · investors who fit */}
      <div className="grid sm:grid-cols-2 gap-3">
        <Card className="p-5 space-y-2" data-testid="dna-cofounder">
          <h2 className="font-black flex items-center gap-2"><Users className="h-4 w-4 text-primary" />Who completes you</h2>
          <p className="text-sm"><EmojiIcon emoji={r.cofounder.emoji} className="inline-block h-4 w-4 mr-1 -mt-0.5 align-middle text-primary" /><b>{r.cofounder.name}</b>: {r.cofounder.hype}</p>
          <p className="text-xs text-muted-foreground">A co-founder or first hire like this covers the side investors will probe.</p>
        </Card>
        <Card className="p-5 space-y-2" data-testid="dna-investor-fit">
          <h2 className="font-black flex items-center gap-2"><Handshake className="h-4 w-4 text-primary" />Investors who fit how you work</h2>
          <p className="text-sm">{r.investor_fit}</p>
          <Button size="sm" variant="outline" className="min-h-10" asChild><Link to="/investor-agent">Find them in Investor Match</Link></Button>
        </Card>
      </div>

      {/* Your stage, in plain words */}
      <Card className="p-5 space-y-3" data-testid="dna-checklist">
        <div className="flex items-start justify-between gap-3">
          <div><h2 className="font-black">Your stage, in plain words</h2><p className="text-xs text-muted-foreground">Stage: {stageLabel}</p></div>
          <div className="text-right shrink-0">
            <div className="text-2xl font-black">{Math.round(r.readiness_score)}<span className="text-sm text-muted-foreground font-bold">/100</span></div>
            <div className="text-xs text-muted-foreground font-bold uppercase">Ready for your stage</div>
          </div>
        </div>
        <ul className="space-y-2">
          {r.context_check.items.map((c) => (
            <li key={c.id} className="flex gap-2.5 text-sm" data-testid={`dna-check-${c.id}`}>
              {c.status === "yes" ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" /> : c.status === "partly" ? <AlertCircle className="h-5 w-5 shrink-0 text-amber-500" /> : <Circle className="h-5 w-5 shrink-0 text-muted-foreground/50" />}
              <span className={cn("font-semibold", c.status === "no" && "text-muted-foreground")}>{c.label}{c.status === "partly" && <span className="font-normal text-amber-600"> · partly</span>}</span>
            </li>
          ))}
        </ul>
        {r.raise && (
          <div className="rounded-[8px] border p-3 space-y-1.5 text-sm" data-testid="dna-raise">
            <p className="font-black flex items-center gap-2"><Coins className="h-4 w-4 text-primary" />{r.raise.ready ? "You can start with " : "What fits you now: "}{MONEY[r.raise.money]?.label ?? r.raise.money}</p>
            <p>{r.raise.why}</p>
            <p className="text-muted-foreground"><b>First: </b>{r.raise.before}</p>
            {!!r.funding_calls?.length && (
              <div className="space-y-1.5 pt-1">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Open now and a fit for you</p>
                {r.funding_calls.map((c) => (
                  <Link key={c.id} to="/opportunities" className="flex items-center justify-between gap-2 min-h-11 rounded-[8px] border p-2.5 hover:border-accent/40">
                    <span className="min-w-0"><span className="block font-semibold truncate">{c.title}</span><span className="block text-xs text-muted-foreground truncate">{[c.organization, c.amount_display].filter(Boolean).join(" · ")}</span></span>
                    <span className="text-xs text-muted-foreground shrink-0">{c.is_rolling ? "Rolling" : c.deadline ? `Closes ${new Date(c.deadline).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : ""}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Next 3 moves */}
      <Card className="p-5 space-y-3" data-testid="dna-moves" data-gee="dna-moves">
        <h2 className="font-black">Your next {r.moves.length === 1 ? "move" : `${r.moves.length} moves`}</h2>
        <ol className="space-y-2">
          {r.moves.map((m, i) => (
            <li key={i} className="flex items-start gap-3 text-sm">
              <span className="h-6 w-6 shrink-0 rounded-full bg-primary/10 text-primary font-black text-xs flex items-center justify-center">{i + 1}</span>
              <span className="flex-1">{m.text}<span className="block text-xs text-muted-foreground">For: {TRAITS[m.trait].name}</span></span>
              {TOOL[m.tool] && <Button size="sm" variant="outline" className="min-h-10" asChild><Link to={TOOL[m.tool]!.href} onClick={() => trackEvent("dna_counter_clicked", { v: 4, trait: m.trait, tool: m.tool })}>{TOOL[m.tool]!.label}</Link></Button>}
            </li>
          ))}
        </ol>
        <p className="text-xs text-muted-foreground">These are on your Home page as to-dos. Tick them off, then retake to see what moved.</p>
        {!!r.investor_questions.length && (
          <Button size="sm" asChild className="min-h-10"><Link to="/simulation"><HelpCircle className="h-4 w-4 mr-1" />Practise these questions in the Pitch Simulator</Link></Button>
        )}
      </Card>

      {r.since && (
        <Card className="p-4 text-sm flex gap-3" data-testid="dna-since">
          <History className="h-5 w-5 text-primary shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">Since {r.since.at ? fmt(r.since.at) : "last time"}</p>
            {r.since.moved.length
              ? <ul className="text-muted-foreground">{r.since.moved.map((m) => <li key={m.trait}>{TRAITS[m.trait].name}: {m.from} → {m.to}</li>)}</ul>
              : <p className="text-muted-foreground">No trait moved by 10 or more. That's normal: people change slowly.</p>}
          </div>
        </Card>
      )}

      <IsThisYou sessionId={r.session_id} />
      <InvestorOptIn context="dna" />
    </div>
  );
}

function IsThisYou({ sessionId }: { sessionId: string }) {
  const [rating, setRating] = useState(0);
  const [state, setState] = useState<"idle" | "saving" | "done" | "error">("idle");
  if (!sessionId) return null;
  const pick = async (n: number) => {
    setRating(n); setState("saving");
    trackEvent("dna_is_this_you", { v: 4, rating: n });
    try { await founderDna.rate(sessionId, n); setState("done"); } catch { setState("error"); }
  };
  return (
    <Card className="p-5 space-y-2 text-center" data-testid="dna-is-this-you" data-gee="dna-is-this-you">
      <h2 className="font-black">{G_DNA_V4.isThisYou}</h2>
      <div className="flex justify-center gap-1" role="radiogroup" aria-label={G_DNA_V4.isThisYou}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} of 5`} disabled={state === "saving"}
            onClick={() => pick(n)} className="h-11 w-11 inline-flex items-center justify-center rounded-full hover:bg-secondary">
            <Star className={cn("h-6 w-6", n <= rating ? "text-amber-500 fill-amber-500" : "text-muted-foreground")} />
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {state === "done" ? G_DNA_V4.thanks : state === "error" ? "Couldn't save that. Try again in a moment." : "1 = not me at all, 5 = that's exactly me"}
      </p>
    </Card>
  );
}

/** A 1080×1350 image of the archetype and the traits (no answers, no business data). */
function shareCard(r: DnaV4Report) {
  const c = document.createElement("canvas");
  c.width = 1080; c.height = 1350;
  const x = c.getContext("2d");
  if (!x) return;
  const g = x.createLinearGradient(0, 0, 1080, 1350);
  g.addColorStop(0, "#0b1210"); g.addColorStop(1, "#1d2b16");
  x.fillStyle = g; x.fillRect(0, 0, 1080, 1350);
  x.textAlign = "center";
  x.fillStyle = "#7ED957"; x.font = "bold 34px system-ui, sans-serif"; x.fillText("THE FOUNDER INVESTORS WILL MEET", 540, 150);
  const glyph = (emojiIcon(r.type.emoji) ?? Dna).glyph;
  if (glyph) {
    const size = 180, k = size / Math.max(glyph.w, glyph.h);
    x.save(); x.translate(540 - size / 2, 220); x.scale(k, k); x.fillStyle = "#7ED957"; x.fill(new Path2D(glyph.d)); x.restore();
  }
  x.fillStyle = "#ffffff"; x.font = "bold 80px system-ui, sans-serif"; x.fillText(r.type.name, 540, 520);
  x.font = "38px system-ui, sans-serif"; x.fillStyle = "#d4d4d4"; x.fillText(r.type.hype.length > 60 ? `${r.type.hype.slice(0, 57)}…` : r.type.hype, 540, 590);
  // Six trait bars
  r.traits.forEach((t, i) => {
    const y = 700 + i * 80, tr = TRAITS[t.key];
    x.font = "bold 28px system-ui, sans-serif";
    x.textAlign = "left"; x.fillStyle = t.score <= -15 ? "#7ED957" : "#a3a3a3"; x.fillText(tr.low.label, 140, y);
    x.textAlign = "right"; x.fillStyle = t.score >= 15 ? "#7ED957" : "#a3a3a3"; x.fillText(tr.high.label, 940, y);
    x.fillStyle = "#334033"; x.fillRect(140, y + 18, 800, 10);
    x.fillStyle = "#7ED957"; x.beginPath(); x.arc(140 + ((t.score + 100) / 200) * 800, y + 23, 16, 0, Math.PI * 2); x.fill();
  });
  x.textAlign = "center"; x.fillStyle = "#7ED957"; x.font = "bold 34px system-ui, sans-serif"; x.fillText("What kind of founder are you? VenturePrep", 540, 1270);
  const name = `founder-dna-${r.type.id}.png`;
  const fallback = () => { const a = document.createElement("a"); a.download = name; a.href = c.toDataURL("image/png"); a.click(); };
  c.toBlob((blob) => {
    if (!blob) return fallback();
    const file = new File([blob], name, { type: "image/png" });
    const text = `Investors will meet "${r.type.name}". What kind of founder are you? ${window.location.origin}/agent0`;
    if (navigator.canShare?.({ files: [file] })) navigator.share({ files: [file], text }).catch(() => { /* closed */ });
    else fallback();
  }, "image/png");
}
