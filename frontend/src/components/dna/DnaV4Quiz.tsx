// ── Founder DNA v4 quiz ──────────────────────────────────────────────────────
// Investors back the founder before the product, so this reads the founder:
// intro → where the business is (stage, one proof question for that stage, raise
// status; prefilled from the profile and confirmed with one tap) → three chapters of
// everyday taps (option order shuffled per founder) and two short stories that MyGee
// plays back → an early read after each chapter → sign up (guests) → the report.
// The steps live in lib/dna-flow.ts; progress is kept on the device.
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, Award, Dna, Loader2, Lock, Mic, StopCircle } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { BuySheet } from "@/components/billing/BuySheet";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { trackEvent, trackFirstResult } from "@/lib/funnel";
import {
  clearV4Draft, DnaError, founderDna, junkReason, loadV4Draft, PROOF, questionsForV4, RAISE_STATUSES, saveV4Draft, shuffled, chapterRead, V4_STAGES,
  type DnaV4Draft, type DnaV4Report, type Tone, type V4Answer,
} from "@/lib/founder-dna";
import { answered, FLOW, fill, payloadOf, progressOf, resumeAt, type FlowStep } from "@/lib/dna-flow";
import { voiceAnswersOn, VoiceError } from "@/lib/gee-onboard";
import { signInWithGoogle } from "@/lib/google-auth";
import { emailReport } from "@/lib/email";
import { GLoading } from "@/components/g/GLoading";
import { GSpeechBubble } from "@/components/g/GSpeechBubble";
import { GAvatar } from "@/components/g/GAvatar";
import { G_DNA_V4, G_ONBOARD } from "@/content/g-copy";

const TONES: Array<{ id: Tone; label: string; sub: string }> = [
  { id: "honest", label: "Honest", sub: "Straight talk, like a good mentor." },
  { id: "roast", label: "Roast me", sub: "Funny, a bit savage. You asked for it." },
  { id: "gentle", label: "Gentle", sub: "Kind, still useful." },
];
const MAX_RECORDING_MS = 60_000;
const DONE = FLOW.length - 1;

/** Marks a guest's finished quiz so it is revealed (and emailed once) after sign-up. */
const markPending = () => { try { localStorage.setItem("vp-dna-pending", "1"); localStorage.setItem("vp-dna-email", "1"); } catch { /* private mode */ } };

export function DnaV4Quiz({ signedIn, onReport }: { signedIn: boolean; onReport: (r: DnaV4Report) => void }) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [draft, setDraft] = useState<DnaV4Draft>(() => { const d = loadV4Draft(); return { ...d, step: resumeAt(d) }; });
  const [generating, setGenerating] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loadingLine, setLoadingLine] = useState(0);
  const update = (p: Partial<DnaV4Draft> | ((d: DnaV4Draft) => Partial<DnaV4Draft>)) =>
    setDraft((d) => { const n = { ...d, ...(typeof p === "function" ? p(d) : p) }; saveV4Draft(n); return n; });

  const step: FlowStep = FLOW[Math.min(draft.step, DONE)];
  const qs = useMemo(() => questionsForV4(draft.context.stage), [draft.context.stage]);
  const tapAnswers: V4Answer[] = useMemo(() => Object.entries(draft.taps).map(([key, choice]) => ({ key, choice })), [draft.taps]);

  // What the profile already knows, to confirm with one tap instead of asking again.
  const asked = useRef(false);
  useEffect(() => {
    if (!signedIn || asked.current || draft.context.stage || draft.context.raise) return;
    asked.current = true;
    founderDna.path().then(({ prefill }) => update((d) => ({
      context: { ...d.context, stage: d.context.stage ?? prefill.stage ?? null, raise: d.context.raise ?? prefill.raise ?? null },
      prefilled: { stage: !d.context.stage && !!prefill.stage, raise: !d.context.raise && !!prefill.raise },
    }))).catch(() => { /* ask instead */ });
  }, [signedIn]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (n: number) => { update({ step: Math.max(0, Math.min(n, DONE)) }); window.scrollTo?.({ top: 0 }); };
  const next = () => go(draft.step + 1);

  // Funnel: one event per chapter read and at the gate (props.v = 4 tells the versions apart).
  useEffect(() => {
    if (step.kind === "reveal") trackEvent("dna_chapter_done", { v: 4, chapter: step.chapter });
    if (step.kind === "done" && !signedIn) trackEvent("dna_gate_shown", { v: 4 });
  }, [draft.step]); // eslint-disable-line react-hooks/exhaustive-deps

  // Finished, signed in (or back from signing up): build the report.
  useEffect(() => {
    if (step.kind === "done" && signedIn && !generating && !failed) void generate();
  }, [step.kind, signedIn]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!generating) return;
    const h = setInterval(() => setLoadingLine((n) => (n + 1) % G_DNA_V4.loading.length), 1800);
    return () => clearInterval(h);
  }, [generating]);

  const [buyOpen, setBuyOpen] = useState(false);
  const restart = () => { clearV4Draft(); setFailed(false); setDraft(loadV4Draft()); };

  async function generate() {
    setGenerating(true); setFailed(false);
    try {
      const r = await founderDna.reportV4(payloadOf(draft));
      try { localStorage.removeItem("vp-dna-pending"); } catch { /* ignore */ }
      trackFirstResult("founder-dna");
      trackEvent("dna_done", { v: 4, score: r.readiness_score, archetype: r.type.id });
      clearV4Draft();
      setDraft(loadV4Draft());
      onReport(r);
      let emailIt = false;
      try { emailIt = localStorage.getItem("vp-dna-email") === "1"; localStorage.removeItem("vp-dna-email"); } catch { /* ignore */ }
      if (emailIt) emailReport("dna", r.session_id).then(() => toast({ title: "We've emailed you a copy of your report" })).catch(() => { /* the Email button still works */ });
      if (r.charged) toast({ title: "1 Founder DNA retake used" });
    } catch (e) {
      const err = e instanceof DnaError ? e : new DnaError((e as Error).message, "unavailable");
      if (err.code === "junk") {
        toast({ title: "Tell me a bit more", description: err.message, variant: "destructive" });
        go(FLOW.findIndex((s) => s.kind === "story"));
      } else if (err.code === "bank_outdated") {
        toast({ title: "The questions changed", description: "We updated Founder DNA since you started. It takes a few minutes to go again." });
        restart();
      } else if (err.code === "insufficient_credits") {
        setBuyOpen(true);
        setFailed(true);
      } else {
        toast({ title: "Couldn't build your report", description: err.message, variant: "destructive" });
        setFailed(true);
      }
    } finally {
      setGenerating(false);
    }
  }

  if (generating) {
    return <Card className="p-6 text-center"><GLoading immediate message={G_DNA_V4.loading[loadingLine]} /></Card>;
  }

  const progress = progressOf(draft);
  const chapter = step.kind === "tap" || step.kind === "story" ? qs.find((q) => q.key === step.key)?.chapter ?? 1 : null;

  return (
    <div className="space-y-5" data-testid="dna-v4">
      {step.kind !== "intro" && step.kind !== "done" && (
        <div className="space-y-1">
          <div className="flex justify-between text-xs font-bold text-muted-foreground">
            <span>{step.kind === "context" ? "Where you are" : step.kind === "reveal" ? fill(G_DNA_V4.chapterDone, { n: step.chapter }) : `Chapter ${chapter} of 3`}</span>
            <span>{progress}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-secondary overflow-hidden" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full bg-primary transition-all" style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}

      {step.kind === "intro" && (
        <div className="space-y-6" data-testid="dna-intro">
          <div className="text-center space-y-2">
            <Dna className="h-12 w-12 mx-auto text-primary" />
            <h1 className="text-3xl font-black tracking-tight">{G_DNA_V4.title}</h1>
            <p className="text-muted-foreground">{G_DNA_V4.introSub}</p>
          </div>
          <GSpeechBubble message={G_DNA_V4.intro} />
          <div className="space-y-2">
            <h2 className="text-sm font-black uppercase tracking-wide text-muted-foreground">How should MyGee talk to you?</h2>
            <div className="grid sm:grid-cols-3 gap-2" role="radiogroup" aria-label="How should MyGee talk to you?">
              {TONES.map((t) => (
                <button key={t.id} type="button" role="radio" aria-checked={draft.tone === t.id} onClick={() => update({ tone: t.id })}
                  className={cn("min-h-11 rounded-xl border-2 p-3 text-left transition-all", draft.tone === t.id ? "border-primary bg-primary/5" : "hover:border-primary/40")}>
                  <div className="font-black text-sm">{t.label}</div>
                  <div className="text-xs text-muted-foreground">{t.sub}</div>
                </button>
              ))}
            </div>
          </div>
          <Button size="lg" className="w-full min-h-11" data-testid="dna-start" onClick={() => { trackEvent("dna_started", { v: 4, signed_in: signedIn }); next(); }}>
            Let's go <ArrowRight className="h-4 w-4 ml-1" />
          </Button>
          {!signedIn && <p className="text-center text-xs text-muted-foreground">No sign-up needed to start. You'll sign up at the end to see your report.</p>}
        </div>
      )}

      {step.kind === "context" && (
        <ContextStep key={`${step.which}:${step.which !== "proof" && draft.prefilled[step.which] ? 1 : 0}`} which={step.which} draft={draft} update={update} onNext={() => {
          if (step.which === "raise") trackEvent("dna_context_done", { v: 4, stage: draft.context.stage ?? "" });
          next();
        }} />
      )}

      {step.kind === "tap" && (() => {
        const q = qs.find((x) => x.key === step.key)!;
        return (
          <Card className="p-5 sm:p-6 space-y-4" data-testid={`dna-q-${q.key}`}>
            <h2 className="text-xl font-black leading-snug">{q.text}</h2>
            {q.hint && <p className="text-xs text-muted-foreground">{q.hint}</p>}
            <div className="grid gap-2">
              {shuffled(q.choices ?? [], draft.seed, q.key).map((c) => (
                <button key={c.id} type="button" data-choice={c.id}
                  onClick={() => { update((d) => ({ taps: { ...d.taps, [q.key]: c.id } })); setTimeout(next, 180); }}
                  className={cn("min-h-11 rounded-xl border-2 p-3 text-left text-sm font-semibold transition-all hover:border-primary/50 hover:bg-primary/[0.03]", draft.taps[q.key] === c.id && "border-primary bg-primary/5")}>
                  {c.label}
                </button>
              ))}
            </div>
            <BackLink onClick={() => go(draft.step - 1)} />
          </Card>
        );
      })()}

      {step.kind === "story" && (
        <StoryStep key={step.key} qkey={step.key} draft={draft} update={update} text={qs.find((x) => x.key === step.key)!}
          onBack={() => go(draft.step - 1)} onNext={next} />
      )}

      {step.kind === "reveal" && (() => {
        const end = chapterRead(step.chapter, tapAnswers);
        const last = step.chapter === 3;
        return (
          <Card className="p-6 text-center space-y-3" data-testid="dna-reveal">
            <Award className="h-8 w-8 mx-auto text-primary" />
            <p className="text-xs font-black uppercase tracking-wide text-muted-foreground">{fill(G_DNA_V4.chapterDone, { n: step.chapter })}</p>
            <p className="text-xl font-black">{end ? G_DNA_V4.reveal[end] : G_DNA_V4.revealBalanced}</p>
            <p className="text-sm text-muted-foreground">{last ? "That's everything. Ready to see the founder investors will meet?" : "Keep going to see what that means in front of an investor."}</p>
            <Button className="min-h-11" onClick={next}>{last ? "Show me" : "Keep going"} <ArrowRight className="h-4 w-4 ml-1" /></Button>
          </Card>
        );
      })()}

      {step.kind === "done" && (
        <Card className="p-6 text-center space-y-3" data-testid="dna-gate">
          <Lock className="h-12 w-12 mx-auto text-muted-foreground" />
          <h2 className="text-xl font-black">{G_DNA_V4.gateTitle}</h2>
          {signedIn ? (
            <>
              <p className="text-sm text-muted-foreground">Something went wrong building it. Your answers are safe on this device.</p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button className="min-h-11" onClick={() => void generate()}>Try again</Button>
                <Button variant="outline" className="min-h-11" onClick={() => setBuyOpen(true)}>See packages</Button>
                <BuySheet open={buyOpen} need="dna" onClose={() => setBuyOpen(false)} onPaid={() => void generate()} />
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">{G_DNA_V4.gateBody}</p>
              <div className="space-y-2 max-w-xs mx-auto" data-testid="dna-signup">
                <Button className="w-full min-h-11" onClick={async () => {
                  markPending(); trackEvent("signup_step", { step: "dna_google", v: 4 });
                  const r = await signInWithGoogle();
                  if (r.error) toast({ title: "Google sign-in didn't start", description: r.error.message, variant: "destructive" });
                }}>Continue with Google</Button>
                <Button variant="outline" className="w-full min-h-11" onClick={() => { markPending(); navigate("/login?signup=1&from=agent0"); }}>Sign up with email</Button>
                <p className="text-xs text-muted-foreground">Already have an account? <button type="button" className="underline min-h-10" onClick={() => { markPending(); navigate("/login?from=agent0"); }}>Sign in</button></p>
              </div>
            </>
          )}
          <div className="flex justify-center gap-4">
            <button type="button" className="text-xs text-muted-foreground underline min-h-10" onClick={() => go(draft.step - 1)}>Change an answer</button>
            <button type="button" className="text-xs text-muted-foreground underline min-h-10" onClick={restart}>Start over</button>
          </div>
        </Card>
      )}
    </div>
  );
}

function BackLink({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="min-h-10 text-xs text-muted-foreground flex items-center gap-1" onClick={onClick}>
      <ArrowLeft className="h-3 w-3" />Back
    </button>
  );
}

type Update = (p: Partial<DnaV4Draft> | ((d: DnaV4Draft) => Partial<DnaV4Draft>)) => void;

// ── Where the business is: only what fits the stage ─────────────────────────
function ContextStep({ which, draft, update, onNext }: { which: "stage" | "proof" | "raise"; draft: DnaV4Draft; update: Update; onNext: () => void }) {
  const c = draft.context;
  const options = which === "stage" ? V4_STAGES : which === "raise" ? RAISE_STATUSES : c.stage ? PROOF[c.stage].choices : [];
  const current = which === "stage" ? c.stage : which === "raise" ? c.raise : c.proof;
  const prefilled = which !== "proof" && !!draft.prefilled[which] && !!current;
  const [confirming, setConfirming] = useState(prefilled);
  const title = which === "stage" ? "Where's the business today?" : which === "raise" ? "Where are you with raising?" : c.stage ? PROOF[c.stage].text : "";

  const pick = (id: string) => {
    update((d) => {
      const context = which === "stage"
        ? { ...d.context, stage: id as typeof c.stage, proof: d.context.stage === id ? d.context.proof : null }
        : which === "raise" ? { ...d.context, raise: id as typeof c.raise } : { ...d.context, proof: id };
      return { context, prefilled: { ...d.prefilled, [which]: false } };
    });
    setTimeout(onNext, 180);
  };

  if (which === "proof" && !c.stage) return null;
  return (
    <Card className="p-5 sm:p-6 space-y-4" data-testid={`dna-context-${which}`} data-gee="dna-context">
      {which === "stage" && <p className="text-sm text-muted-foreground">{G_DNA_V4.contextIntro}</p>}
      {confirming ? (
        <>
          <h2 className="text-xl font-black leading-snug">{fill(G_DNA_V4.confirm, { label: options.find((o) => o.id === current)?.label ?? "" })}</h2>
          <div className="flex flex-wrap gap-2">
            <Button className="min-h-11" onClick={() => { update((d) => ({ prefilled: { ...d.prefilled, [which]: false } })); onNext(); }}>Yes, still right</Button>
            <Button variant="outline" className="min-h-11" onClick={() => setConfirming(false)}>It's changed</Button>
          </div>
        </>
      ) : (
        <>
          <h2 className="text-xl font-black leading-snug">{title}</h2>
          <div className="grid gap-2">
            {options.map((o) => (
              <button key={o.id} type="button" onClick={() => pick(o.id)}
                className={cn("min-h-11 rounded-xl border-2 p-3 text-left text-sm font-semibold transition-all hover:border-primary/50", current === o.id && "border-primary bg-primary/5")}>
                {o.label}
              </button>
            ))}
          </div>
        </>
      )}
      {which !== "stage" && <BackLink onClick={() => update((d) => ({ step: d.step - 1 }))} />}
      {which === "stage" && <BackLink onClick={() => update({ step: 0 })} />}
    </Card>
  );
}

// ── A story in the founder's own words, typed or (phones) spoken ─────────────
function StoryStep({ qkey, draft, update, text: q, onBack, onNext }: {
  qkey: string; draft: DnaV4Draft; update: Update; text: { text: string; hint?: string; placeholder?: string }; onBack: () => void; onNext: () => void;
}) {
  const [text, setText] = useState(draft.stories[qkey] ?? "");
  const [nudge, setNudge] = useState("");
  const [reading, setReading] = useState(false);
  const [playback, setPlayback] = useState<string | null>(draft.playbacks[qkey] && draft.stories[qkey] === text ? draft.playbacks[qkey] : null);
  const [voice, setVoice] = useState<"off" | "listening" | "writing">("off");
  const rec = useRef<{ mr: MediaRecorder; stream: MediaStream; timer: number } | null>(null);
  const canSpeak = useRef(voiceAnswersOn()).current;
  useEffect(() => () => { const r = rec.current; if (r) { clearTimeout(r.timer); r.stream.getTracks().forEach((t) => t.stop()); } }, []);

  const stop = () => { const r = rec.current; if (r && r.mr.state !== "inactive") { clearTimeout(r.timer); r.mr.stop(); } };
  const start = async () => {
    setNudge("");
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { setNudge(G_ONBOARD.micBlocked); return; }
    const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported?.(t));
    const mr = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
    const chunks: Blob[] = [];
    mr.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
    mr.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      rec.current = null;
      const blob = new Blob(chunks, { type: mr.mimeType || "audio/webm" });
      if (blob.size < 2000) { setVoice("off"); setNudge(G_ONBOARD.noSpeech); return; }
      setVoice("writing");
      try {
        const said = await founderDna.transcribe(blob);
        if (said) setText((p) => (p ? `${p} ${said}` : said).slice(0, 1200));
        else setNudge(G_ONBOARD.noSpeech);
      } catch (e) {
        setNudge(e instanceof VoiceError || e instanceof DnaError ? e.message : G_ONBOARD.noSpeech);
      } finally { setVoice("off"); }
    };
    rec.current = { mr, stream, timer: window.setTimeout(stop, MAX_RECORDING_MS) };
    mr.start();
    setVoice("listening");
  };

  const submit = async () => {
    const t = text.trim();
    const why = junkReason(t);
    if (why) { setNudge(why); return; }
    update((d) => ({ stories: { ...d.stories, [qkey]: t } }));
    trackEvent("dna_story_done", { v: 4, key: qkey, words: t.split(/\s+/).length });
    setReading(true);
    const line = await founderDna.playback(qkey, t, draft.tone);
    setReading(false);
    const shown = line ?? G_DNA_V4.playbackFallback;
    update((d) => ({ playbacks: { ...d.playbacks, [qkey]: shown } }));
    setPlayback(shown);
  };

  return (
    <Card className="p-5 sm:p-6 space-y-4" data-testid={`dna-q-${qkey}`}>
      <p className="text-xs font-black uppercase tracking-wide text-muted-foreground">{G_DNA_V4.storyIntro}</p>
      <h2 className="text-xl font-black leading-snug">{q.text}</h2>
      {q.hint && <p className="text-xs text-muted-foreground">{q.hint}</p>}
      {playback ? (
        <div className="space-y-3">
          <blockquote className="rounded-lg border-l-4 border-l-primary bg-secondary/30 p-3 text-sm">“{text.trim()}”</blockquote>
          <GSpeechBubble message={playback} reaction="nod" announce testId="dna-playback" />
          <div className="flex flex-wrap gap-2">
            <Button className="min-h-11" onClick={onNext}>Keep going <ArrowRight className="h-4 w-4 ml-1" /></Button>
            <Button variant="ghost" className="min-h-11" onClick={() => setPlayback(null)}>Change my answer</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <Textarea aria-label="Your story" rows={5} value={text} placeholder={voice === "listening" ? G_ONBOARD.listening : q.placeholder}
            disabled={voice !== "off" || reading} onChange={(e) => { setText(e.target.value.slice(0, 1200)); if (nudge) setNudge(""); }} />
          {nudge && (
            <p className="flex items-start gap-2 text-sm font-semibold text-amber-600" role="alert">
              <GAvatar size="xs" reaction="tilt" reactionKey={nudge} className="mt-0.5" /><span>{nudge}</span>
            </p>
          )}
          <div className="flex items-center gap-2">
            <Button className="min-h-11" onClick={() => void submit()} disabled={reading || voice !== "off" || !text.trim()}>
              {reading ? <><Loader2 className="h-4 w-4 animate-spin mr-1" />MyGee is reading…</> : "Continue"}
            </Button>
            {canSpeak && (
              <button type="button" onClick={voice === "listening" ? stop : () => void start()} disabled={reading || voice === "writing"}
                aria-label={voice === "listening" ? G_ONBOARD.stop : G_ONBOARD.speak} aria-pressed={voice === "listening"} data-testid="dna-voice"
                className={cn("h-11 w-11 shrink-0 rounded-full border inline-flex items-center justify-center disabled:opacity-40",
                  voice === "listening" ? "border-destructive text-destructive bg-destructive/10" : "border-border")}>
                {voice === "writing" ? <Loader2 className="h-4 w-4 animate-spin" /> : voice === "listening" ? <StopCircle className="h-5 w-5" /> : <Mic className="h-4 w-4" />}
              </button>
            )}
          </div>
          {voice === "writing" && <p className="text-xs text-muted-foreground" aria-live="polite">{G_ONBOARD.transcribing}</p>}
        </div>
      )}
      {!playback && <BackLink onClick={onBack} />}
    </Card>
  );
}

/** For tests and the page: is a draft finished? */
export const v4DraftDone = (d: DnaV4Draft) => FLOW.every((s) => answered(d, s));
