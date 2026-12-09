// ── The Founder DNA report: the type, the receipts, the plan ────────────────
import { Link } from "react-router-dom";
import { AlertTriangle, Download, RefreshCw, ThumbsUp, HelpCircle, Flame, EmojiIcon, emojiIcon, Dna } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { dialPct, type DnaReport } from "@/lib/founder-dna";

const TOOL: Record<string, { label: string; href: string }> = {
  deck: { label: "Deck Doctor", href: "/deck/review" },
  simulation: { label: "Investor Simulation", href: "/simulation" },
  deal: { label: "Deal Room", href: "/term-sheet" },
  vault: { label: "Vault", href: "/project" },
};
const DIALS: Array<{ key: "build" | "risk" | "decide"; left: string; right: string }> = [
  { key: "build", left: "Builder", right: "Seller" },
  { key: "risk", left: "Careful", right: "Bold" },
  { key: "decide", left: "Gut", right: "Data" },
];

export function DnaReportView({ report: r, onRetake }: { report: DnaReport; onRetake: () => void }) {
  const t = r.type;
  const strengths = r.receipts.filter((x) => x.kind === "strength");
  const risks = r.receipts.filter((x) => x.kind === "risk");
  const questionOf = (id: string) => r.answers?.texts?.find((x) => x.id === id)?.question;

  return (
    <div className="space-y-5" data-testid="dna-report">
      {/* The type */}
      <Card className="p-6 sm:p-8 text-center space-y-3 bg-gradient-to-br from-primary/10 via-card to-card border-primary/30">
        <p className="text-[11px] font-black uppercase tracking-widest text-muted-foreground">Your Founder Type</p>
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

      {/* Dials + score */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-black">Your three dials</h2>
          <div className="text-right"><div className="text-2xl font-black">{Math.round(r.readiness_score)}</div><div className="text-[10px] text-muted-foreground font-bold uppercase">Investor-ready</div></div>
        </div>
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
        <p className="text-[11px] text-muted-foreground">Investor-ready reads how specific your answers were — names, numbers, dates — and whether they hang together.</p>
      </Card>

      {!r.ai && (
        <Card className="p-4 text-sm border-amber-500/40 bg-amber-500/5">
          Vee couldn't read your written answers in depth just now, so this report shows your type without receipts. You weren't charged. Retake later for the full read.
        </Card>
      )}

      {/* Receipts */}
      {strengths.length > 0 && (
        <Section title="Your superpowers — with receipts" icon={<ThumbsUp className="h-4 w-4 text-emerald-600" />}>
          {strengths.map((x, i) => <ReceiptCard key={i} quote={x.quote} means={x.means} question={questionOf(x.question_id)} good />)}
        </Section>
      )}
      {risks.length > 0 && (
        <Section title="Your blind spots — with receipts" icon={<AlertTriangle className="h-4 w-4 text-amber-600" />}>
          {risks.map((x, i) => <ReceiptCard key={i} quote={x.quote} means={x.means} fix={x.fix} question={questionOf(x.question_id)} />)}
        </Section>
      )}
      {r.contradictions.length > 0 && (
        <Section title="Wait, which one is it?" icon={<HelpCircle className="h-4 w-4 text-primary" />}>
          {r.contradictions.map((c, i) => (
            <div key={i} className="rounded-lg border p-3 text-sm space-y-1">
              <p>You said <b>“{c.a}”</b> … and also <b>“{c.b}”</b>.</p>
              <p className="text-muted-foreground">{c.why}</p>
            </div>
          ))}
        </Section>
      )}
      {r.investor_hears && (
        <Card className="p-5 space-y-1"><h2 className="font-black">What an investor will hear</h2><p className="text-sm">{r.investor_hears}</p></Card>
      )}

      {/* The type, in full */}
      <div className="grid sm:grid-cols-2 gap-3">
        <Card className="p-4 space-y-2"><h3 className="font-black text-sm">{t.name}s are great at</h3><ul className="list-disc pl-4 text-sm space-y-1">{t.strengths.map((s) => <li key={s}>{s}</li>)}</ul></Card>
        <Card className="p-4 space-y-2"><h3 className="font-black text-sm">…and tend to trip over</h3><ul className="list-disc pl-4 text-sm space-y-1">{t.risks.map((s) => <li key={s}>{s}</li>)}</ul></Card>
        <Card className="p-4 space-y-1"><h3 className="font-black text-sm">Investors who'll get you</h3><p className="text-sm">{t.investor_fit}</p></Card>
        <Card className="p-4 space-y-1"><h3 className="font-black text-sm">The co-founder you need</h3><p className="text-sm"><EmojiIcon emoji={t.cofounder.emoji} className="inline-block h-4 w-4 mr-1.5 -mt-0.5 align-middle text-primary" /><b>{t.cofounder.name}</b> — your opposite on every dial.</p></Card>
      </div>

      {/* Plan */}
      <Card className="p-5 space-y-3">
        <h2 className="font-black">Your next 2 weeks</h2>
        <ol className="space-y-2">
          {r.plan.map((p, i) => (
            <li key={i} className="flex items-start gap-3 text-sm">
              <span className="h-6 w-6 shrink-0 rounded-full bg-primary/10 text-primary font-black text-xs flex items-center justify-center">{i + 1}</span>
              <span className="flex-1">{p.action}</span>
              {TOOL[p.tool] && <Button size="sm" variant="outline" asChild><Link to={TOOL[p.tool].href}>{TOOL[p.tool].label}</Link></Button>}
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return <Card className="p-5 space-y-3"><h2 className="font-black flex items-center gap-2">{icon}{title}</h2>{children}</Card>;
}

function ReceiptCard({ quote, means, fix, question, good }: { quote: string; means: string; fix?: string; question?: string; good?: boolean }) {
  return (
    <div className={cn("rounded-lg border-l-4 bg-secondary/30 p-3 text-sm space-y-1", good ? "border-l-emerald-500" : "border-l-amber-500")} data-testid="dna-receipt">
      <p><span className="text-[10px] font-black uppercase text-muted-foreground">You said</span>{question && <span className="text-[10px] text-muted-foreground"> · {question}</span>}</p>
      <p className="font-semibold">“{quote}”</p>
      <p><span className="text-[10px] font-black uppercase text-muted-foreground">What that means </span>{means}</p>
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
        <p className="text-[11px] font-black uppercase tracking-widest text-muted-foreground">Your earlier Founder DNA</p>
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
