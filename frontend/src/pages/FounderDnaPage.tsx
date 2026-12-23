// ── Founder DNA (/agent0) ────────────────────────────────────────────────────
// Two versions while they are compared (admin setting dna_v4_share; ?dna=v3|v4 forces
// one): v4 (components/dna/DnaV4Quiz.tsx) reads the founder on six traits and shows
// how investors will read them; v3, below, is the stage checklist quiz.
// Any saved report opens in the view for its own version (DnaReportSwitch).
//
// v3: an 8-minute quiz: quick taps that set three dials (Builder↔Seller, Careful↔Bold,
// Gut↔Data) and five written answers that MyGee reads, checks and quotes back.
// Progress is kept on the device, so a visitor can take it signed out and sign in
// to reveal their Founder Type. ?report=<session id> opens a saved report.
import { trackEvent, trackFirstResult } from "@/lib/funnel";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { dnaArm, type DnaV4Report } from "@/lib/founder-dna";
import { ArrowLeft, ArrowRight, Loader2, Award, Dna, Lock } from "@/components/icons";
import { EmojiIcon } from "@/components/icons/emoji-icon";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import {
  clearDraft, dialsFrom, DnaError, founderDna, junkReason, LEVELS, loadDraft, QUESTIONS, questionsFor, saveDraft, STAGES,
  type DnaDraft, type DnaReport, type Tone,
} from "@/lib/founder-dna";
import { DnaReportView, LegacyReportView } from "@/components/dna/DnaReportView";
import { DnaV4ReportView } from "@/components/dna/DnaV4ReportView";
import { DnaV4Quiz } from "@/components/dna/DnaV4Quiz";
import { EmailReportButton } from "@/components/email/EmailReportButton";
import { signInWithGoogle } from "@/lib/google-auth";
import { emailReport } from "@/lib/email";
import { GLoading } from "@/components/g/GLoading";
import { GSpeechBubble } from "@/components/g/GSpeechBubble";
import { GAvatar } from "@/components/g/GAvatar";
import { G_LOADING_COPY, G_TOOL_INTRO } from "@/content/g-copy";

type Screen = "intro" | "quiz" | "teaser" | "gate" | "generating" | "report";

const TONES: Array<{ id: Tone; label: string; sub: string; emoji: string }> = [
  { id: "roast", label: "Roast me", sub: "Funny, cheeky, a bit savage. You asked for it.", emoji: "🔥" },
  { id: "honest", label: "Honest", sub: "Straight talk, like a good mentor.", emoji: "🎯" },
  { id: "gentle", label: "Gentle", sub: "Kind, encouraging, still useful.", emoji: "🌱" },
];
const LOADING = G_LOADING_COPY.dnaSteps;

/** A saved report in the view made for its version (v4, v2/v3 checklist, or older). */
export function DnaReportSwitch({ report, onRetake }: { report: Record<string, unknown>; onRetake: () => void }) {
  useEffect(() => { trackEvent("dna_report_viewed", { v: Number(report.version ?? 1) }); }, [report.session_id]); // eslint-disable-line react-hooks/exhaustive-deps
  const v = Number(report.version);
  if (v === 4) return <DnaV4ReportView report={report as unknown as DnaV4Report} onRetake={onRetake} />;
  if (v === 2 || v === 3) {
    return (
      <>
        {typeof report.session_id === "string" && <EmailReportButton kind="dna" id={report.session_id} className="mb-4 justify-end" />}
        <DnaReportView report={report as unknown as DnaReport} onRetake={onRetake} />
      </>
    );
  }
  return <LegacyReportView report={report} onRetake={onRetake} />;
}

export default function FounderDnaPage() {
  const [params] = useSearchParams();
  const forced = params.get("dna");
  const [arm, setArm] = useState<"v3" | "v4" | null>(null);
  useEffect(() => { let on = true; dnaArm(forced).then((a) => { if (on) setArm(a); }).catch(() => on && setArm("v3")); return () => { on = false; }; }, [forced]);
  // A saved report opens whatever version this device is on.
  if (params.get("report")) return <DnaV3Page />;
  if (!arm) return <div className="max-w-2xl mx-auto py-16 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  return arm === "v4" ? <DnaV4Page /> : <DnaV3Page />;
}

function DnaV4Page() {
  const user = useAuthStore((s) => s.user);
  const [, setParams] = useSearchParams();
  const [latest, setLatest] = useState<Record<string, unknown> | null>(null);
  useEffect(() => { if (user) founderDna.latest().then(setLatest).catch(() => {}); }, [user]);
  // The finished report opens through ?report=, like any saved one (and survives a refresh).
  const show = (r: DnaV4Report) => setParams({ report: r.session_id }, { replace: true });
  return (
    <div className="max-w-2xl mx-auto py-6 px-4 space-y-5" data-testid="dna-page">
      {latest && (
        <Card className="p-4 flex items-center gap-3">
          <EmojiIcon emoji={(latest.type as { emoji?: string } | undefined)?.emoji} fallback={Dna} className="h-7 w-7 text-primary shrink-0" />
          <div className="flex-1 text-sm"><b>Last time you were {String(latest.archetype ?? "")}</b></div>
          <Button size="sm" variant="outline" className="min-h-10" onClick={() => setParams({ report: String(latest.session_id) })}>See report</Button>
        </Card>
      )}
      <DnaV4Quiz signedIn={!!user} onReport={show} />
    </div>
  );
}

function DnaV3Page() {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  const { toast } = useToast();
  const [params, setParams] = useSearchParams();
  const [draft, setDraft] = useState<DnaDraft>(() => loadDraft());
  const [screen, setScreen] = useState<Screen>(() => (loadDraft().step >= QUESTIONS.length ? "gate" : loadDraft().step > 0 ? "quiz" : "intro"));
  const [report, setReport] = useState<DnaReport | Record<string, unknown> | null>(null);
  const [latest, setLatest] = useState<Record<string, unknown> | null>(null);
  const [text, setText] = useState("");
  const [nudge, setNudge] = useState("");
  const [follow, setFollow] = useState<{ qid: string; question: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [loadingLine, setLoadingLine] = useState(0);

  const update = (p: Partial<DnaDraft>) => setDraft((d) => { const n = { ...d, ...p }; saveDraft(n); return n; });
  // Same questions and dials for everyone; the words fit the founder's stage.
  const QS = useMemo(() => questionsFor(draft.stage), [draft.stage]);
  const q = QS[Math.min(draft.step, QS.length - 1)];
  const level = LEVELS.find((l) => l.level === q.level)!;

  // A saved report from the dashboard link, or the founder's latest one.
  const reportId = params.get("report");
  useEffect(() => {
    if (reportId) {
      founderDna.load(reportId).then((r) => { if (r) { setReport(r); setScreen("report"); } }).catch(() => {});
    } else if (user) {
      founderDna.latest().then(setLatest).catch(() => {});
    }
  }, [reportId, user]);

  // Back from signing in with a finished quiz: reveal.
  useEffect(() => {
    if (user && screen === "gate" && !reportId) generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  useEffect(() => {
    if (screen !== "generating") return;
    const h = setInterval(() => setLoadingLine((n) => (n + 1) % LOADING.length), 1800);
    return () => clearInterval(h);
  }, [screen]);

  useEffect(() => { setText(q.kind === "text" ? draft.texts[q.id] ?? "" : ""); setNudge(""); setFollow(null); }, [draft.step]); // eslint-disable-line react-hooks/exhaustive-deps

  const next = () => {
    const step = draft.step + 1;
    if (draft.step === 0) trackEvent("dna_started", { signed_in: !!user });
    const endOfLevel = step >= QS.length || QS[step].level !== q.level;
    update({ step });
    setScreen(endOfLevel ? "teaser" : "quiz");
  };

  const tap = (choiceId: string) => { update({ taps: { ...draft.taps, [q.id]: choiceId } }); setTimeout(next, 180); };

  const submitText = async () => {
    const t = text.trim();
    const local = junkReason(t, { short: !!follow }); // a follow-up may be just a number
    if (local) { setNudge(local); return; }
    if (follow) { update({ followups: { ...draft.followups, [q.id]: { question: follow.question, answer: t } } }); next(); return; }
    update({ texts: { ...draft.texts, [q.id]: t } });
    if (!user) { next(); return; }
    setChecking(true);
    try {
      const r = await founderDna.followup(q.id, t, draft.tone, draft.stage ?? "idea");
      if (r.nudge) { setNudge(r.nudge); return; }
      if (r.followup) { setFollow({ qid: q.id, question: r.followup }); setText(""); return; }
      next();
    } catch { next(); } finally { setChecking(false); }
  };

  const payload = () => ({
    stage: draft.stage!, tone: draft.tone,
    answers: QS.map((x) => (x.kind === "tap" ? { question_id: x.id, choice_id: draft.taps[x.id] } : { question_id: x.id, text: draft.texts[x.id] ?? "" })).filter((a) => a.choice_id || a.text !== undefined),
    followups: Object.entries(draft.followups).map(([question_id, f]) => ({ question_id, ...f })),
  });

  // Guests sign up to see the report; it is also emailed to them once, right after.
  const markPending = () => { localStorage.setItem("vp-dna-pending", "1"); localStorage.setItem("vp-dna-email", "1"); };

  const generate = async () => {
    if (!user) { localStorage.setItem("vp-dna-pending", "1"); setScreen("gate"); return; }
    if (!draft.stage) { setScreen("intro"); return; }
    setScreen("generating");
    try {
      const r = await founderDna.report(payload());
      localStorage.removeItem("vp-dna-pending");
      trackFirstResult("founder-dna");
      trackEvent("dna_done", { score: typeof (r as any).score === "number" ? (r as any).score : null });
      clearDraft();
      setDraft(loadDraft());
      setReport(r);
      setScreen("report");
      setParams({ report: r.session_id }, { replace: true });
      if (localStorage.getItem("vp-dna-email") === "1") {
        localStorage.removeItem("vp-dna-email");
        emailReport("dna", r.session_id).then(() => toast({ title: "We've emailed you a copy of your report" })).catch(() => { /* the Email button on the report still works */ });
      }
      if (r.charged) toast({ title: "1 Founder DNA retake used from your package" });
    } catch (e) {
      const err = e instanceof DnaError ? e : new DnaError((e as Error).message, "unavailable");
      toast({ title: err.code === "junk" ? "Not so fast" : "Couldn't build your report", description: err.message, variant: "destructive" });
      if (err.code === "junk") { update({ step: QS.findIndex((x) => x.kind === "text") }); setScreen("quiz"); }
      else setScreen("gate");
    }
  };

  const restart = () => { clearDraft(); setDraft(loadDraft()); setReport(null); setParams({}, { replace: true }); setScreen("intro"); };

  const progress = Math.round((Math.min(draft.step, QS.length) / QS.length) * 100);
  const levelDials = useMemo(() => dialsFrom(Object.entries(draft.taps).map(([question_id, choice_id]) => ({ question_id, choice_id }))), [draft.taps]);

  // ── Screens ────────────────────────────────────────────────────────────────
  if (screen === "report" && report) {
    return (
      <div className="max-w-3xl mx-auto py-6 px-4">
        <DnaReportSwitch report={report as Record<string, unknown>} onRetake={restart} />
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto py-6 px-4 space-y-5" data-testid="dna-page">
      {screen === "intro" && (
        <div className="space-y-6">
          <div className="text-center space-y-2">
            <Dna className="h-12 w-12 mx-auto text-primary" />
            <h1 className="text-3xl font-black tracking-tight">What kind of founder are you, really?</h1>
            <p className="text-muted-foreground">14 questions, about 8 minutes. MyGee reads every word you write, quotes it back to you, and tells you whether to raise now. Investors will read you just as closely.</p>
          </div>
          {/* Signed-in founders get MyGee's line in the tool intro above; guests get it here. */}
          {!user && G_TOOL_INTRO["founder-dna"] && <GSpeechBubble message={G_TOOL_INTRO["founder-dna"]} />}
          {latest && (
            <Card className="p-4 flex items-center gap-3">
              <EmojiIcon emoji={(latest.type as { emoji?: string } | undefined)?.emoji} fallback={Dna} className="h-7 w-7 text-primary shrink-0" />
              <div className="flex-1 text-sm"><b>Last time you were {String(latest.archetype ?? "")}</b></div>
              <Button size="sm" variant="outline" onClick={() => { setReport(latest); setScreen("report"); }}>See report</Button>
            </Card>
          )}
          <div className="space-y-2">
            <h2 className="text-sm font-black uppercase tracking-wide text-muted-foreground">Where's your startup today?</h2>
            <div className="grid sm:grid-cols-2 gap-2">
              {STAGES.map((s) => (
                <button aria-pressed={draft.stage === s.id} key={s.id} type="button" onClick={() => update({ stage: s.id })}
                  className={cn("rounded-xl border-2 p-3 text-left text-sm font-bold transition-all", draft.stage === s.id ? "border-primary bg-primary/5" : "hover:border-primary/40")}>
                  <EmojiIcon emoji={s.emoji} className="inline-block h-5 w-5 mr-2 -mt-0.5 align-middle text-primary" />{s.label}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <h2 className="text-sm font-black uppercase tracking-wide text-muted-foreground">How should MyGee talk to you?</h2>
            <div className="grid sm:grid-cols-3 gap-2">
              {TONES.map((t) => (
                <button aria-pressed={draft.tone === t.id} key={t.id} type="button" onClick={() => update({ tone: t.id })}
                  className={cn("rounded-xl border-2 p-3 text-left transition-all", draft.tone === t.id ? "border-primary bg-primary/5" : "hover:border-primary/40")}>
                  <div className="font-black text-sm"><EmojiIcon emoji={t.emoji} className="inline-block h-4 w-4 mr-1.5 -mt-0.5 align-middle text-primary" />{t.label}</div>
                  <div className="text-xs text-muted-foreground">{t.sub}</div>
                </button>
              ))}
            </div>
          </div>
          <Button size="lg" className="w-full" disabled={!draft.stage} onClick={() => { update({ step: 0 }); setScreen("quiz"); }}>
            Let's go <ArrowRight className="h-4 w-4 ml-1" />
          </Button>
          {!user && <p className="text-center text-xs text-muted-foreground">No sign-up needed to start. You'll sign in at the end to reveal your type.</p>}
        </div>
      )}

      {(screen === "quiz" || screen === "teaser") && (
        <div className="space-y-1">
          <div className="flex justify-between text-xs font-bold text-muted-foreground">
            <span>Level {level.level} of 3 · {level.title}</span><span>{progress}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-secondary overflow-hidden"><div className="h-full bg-primary transition-all" style={{ width: `${progress}%` }} /></div>
        </div>
      )}

      {screen === "quiz" && (
        <Card className="p-5 sm:p-6 space-y-4" data-testid={`dna-q-${q.id}`}>
          <h2 className="text-xl font-black leading-snug">{follow ? <><span className="text-primary">MyGee asks:</span> {follow.question}</> : q.text}</h2>
          {!follow && q.hint && <p className="text-xs text-muted-foreground">{q.hint}</p>}
          {q.kind === "tap" ? (
            <div className="grid gap-2">
              {q.choices!.map((c) => (
                <button key={c.id} type="button" onClick={() => tap(c.id)}
                  className={cn("rounded-xl border-2 p-3 text-left text-sm font-semibold flex items-center gap-3 transition-all hover:border-primary/50 hover:bg-primary/[0.03]", draft.taps[q.id] === c.id && "border-primary bg-primary/5")}>
                  <EmojiIcon emoji={c.emoji} className="h-6 w-6 shrink-0 text-primary" />{c.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              <Textarea aria-label="Your answer" rows={4} autoFocus value={text} placeholder={follow ? "A number or a few words is fine" : q.placeholder}
                onChange={(e) => { setText(e.target.value); if (nudge) setNudge(""); }} />
              {nudge && (
                <p className="flex items-start gap-2 text-sm font-semibold text-amber-600" role="alert">
                  <GAvatar size="xs" reaction="tilt" reactionKey={nudge} className="mt-0.5" /><span>{nudge}</span>
                </p>
              )}
              <div className="flex gap-2">
                <Button onClick={submitText} disabled={checking || !text.trim()}>
                  {checking ? <><Loader2 className="h-4 w-4 animate-spin mr-1" />MyGee is reading…</> : "Continue"}
                </Button>
                {follow && <Button variant="ghost" onClick={next}>Skip</Button>}
              </div>
            </div>
          )}
          {draft.step > 0 && !follow && (
            <button type="button" className="text-xs text-muted-foreground flex items-center gap-1" onClick={() => update({ step: draft.step - 1 })}>
              <ArrowLeft className="h-3 w-3" />Back
            </button>
          )}
        </Card>
      )}

      {screen === "teaser" && (() => {
        const done = LEVELS.find((l) => l.level === QS[draft.step - 1].level)!;
        const v = levelDials[done.dial];
        const line = done.dial === "build" ? done.teaser[v > 0 ? 1 : 0] : done.dial === "risk" ? done.teaser[v < 0 ? 0 : 1] : done.teaser[v < 0 ? 0 : 1];
        const last = draft.step >= QS.length;
        return (
          <Card className="p-6 text-center space-y-3" data-testid="dna-teaser">
            <Award className="h-8 w-8 mx-auto text-primary" />
            <p className="text-xs font-black uppercase tracking-wide text-muted-foreground">Level {done.level} done · {done.title}</p>
            <p className="text-xl font-black">{line}</p>
            <p className="text-sm text-muted-foreground">{last ? "That's everything. Ready to meet yourself?" : `${3 - done.level} more level${done.level === 2 ? "" : "s"} to find out what that costs you.`}</p>
            <Button onClick={() => (last ? generate() : setScreen("quiz"))}>{last ? "Reveal my Founder Type" : "Keep going"} <ArrowRight className="h-4 w-4 ml-1" /></Button>
          </Card>
        );
      })()}

      {screen === "gate" && (
        <Card className="p-6 text-center space-y-3" data-testid="dna-gate">
          <Lock className="h-12 w-12 mx-auto text-muted-foreground" />
          <h2 className="text-xl font-black">Your Founder Type is ready.</h2>
          <p className="text-sm text-muted-foreground">{user
            ? "Something went wrong building it. Your answers are safe — try again."
            : "Sign up free to reveal it — we'll email you a copy too. Your answers are saved on this device, so nothing is lost."}</p>
          {user
            ? <Button onClick={generate}>Try again</Button>
            : (
              <div className="space-y-2 max-w-xs mx-auto" data-testid="dna-signup">
                <Button className="w-full min-h-[44px]" onClick={async () => {
                  markPending(); trackEvent("signup_step", { step: "dna_google" });
                  const r = await signInWithGoogle();
                  if (r.error) toast({ title: "Google sign-in didn't start", description: r.error.message, variant: "destructive" });
                }}>Continue with Google</Button>
                <Button variant="outline" className="w-full min-h-[44px]" onClick={() => { markPending(); navigate("/login?signup=1&from=agent0"); }}>
                  Sign up with email
                </Button>
                <p className="text-xs text-muted-foreground">Already have an account? <button type="button" className="underline min-h-[40px]" onClick={() => { markPending(); navigate("/login?from=agent0"); }}>Sign in</button></p>
              </div>
            )}
          <button type="button" className="block mx-auto text-xs text-muted-foreground underline" onClick={restart}>Start over</button>
        </Card>
      )}

      {screen === "generating" && (
        <Card className="p-6 text-center">
          {/* Building a report takes a while, so MyGee runs from the start. No percentage: we don't know it. */}
          <GLoading immediate message={LOADING[loadingLine]} />
        </Card>
      )}
    </div>
  );
}
