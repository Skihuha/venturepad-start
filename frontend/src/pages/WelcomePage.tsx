// ── /welcome: MyGee says hello on a first visit ───────────────────────────────
// Opened by the homepage's Start buttons once per device for signed-out visitors
// (useStartHref). Two short screens: MyGee arrives large, settles into a card with a
// little confetti and says who MyGee is; then "have we met before?" sends new
// founders to the free Founder DNA check and returning ones to log in.
// Skip is always one tap away. Signed-in founders never see it.
import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { ArrowLeft, ArrowRight } from "@/components/icons";
import { VenturePrepLogo } from "@/components/ui/VenturePrepLogo";
import { GCharacter } from "@/components/g/GCharacter";
import { GAvatar } from "@/components/g/GAvatar";
import { GCelebrate } from "@/components/g/GCelebrate";
import { SavannaPattern } from "@/components/landing/SavannaPattern";
import { CTA_PRIMARY, CTA_SECONDARY, WELCOME_SEEN_KEY } from "@/components/landing/landing-ui";
import { G_WELCOME } from "@/content/g-copy";
import { useAuthStore } from "@/stores/auth-store";
import { trackEvent } from "@/lib/funnel";

const H = G_WELCOME.hello;
const F = G_WELCOME.fork;

export default function WelcomePage() {
  const user = useAuthStore((s) => s.user);
  const [step, setStep] = useState<"hello" | "fork">("hello");

  useEffect(() => {
    try { localStorage.setItem(WELCOME_SEEN_KEY, "1"); } catch { /* storage blocked */ }
    trackEvent("welcome_open", {});
  }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [step]);

  if (user) return <Navigate to="/dashboard" replace />;

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-background text-foreground">
      <SavannaPattern className="opacity-[0.05] dark:opacity-[0.06]" />
      <div aria-hidden className="pointer-events-none absolute inset-0"
        style={{ background: "radial-gradient(70% 45% at 50% 0%, hsl(var(--accent) / 0.12), transparent 70%)" }} />

      <header className="relative flex items-center justify-between px-4 py-3 max-w-xl mx-auto">
        <Link to="/" aria-label="VenturePrep home" className="flex items-center min-h-[44px]"><VenturePrepLogo size="sm" /></Link>
        <Link to="/agent0" className="inline-flex items-center min-h-[44px] px-2 text-sm font-semibold text-muted-foreground hover:text-foreground"
          onClick={() => trackEvent("welcome_skip", { step })}>Skip</Link>
      </header>

      <main id="main" tabIndex={-1} className="outline-none relative px-4 pb-16 max-w-xl mx-auto">
        {step === "hello" ? (
          <section aria-labelledby="welcome-title" className="relative mt-2 rounded-3xl border border-border/60 bg-card/90 backdrop-blur-sm p-6 sm:p-8 text-center shadow-sm">
            {/* MyGee arrives big, then settles; confetti as MyGee lands. */}
            <div className="relative flex justify-center">
              <GCharacter pose="acknowledging" size="md" className="g-arrive h-44 sm:h-52" animation="idle" title={H.artLabel} />
              <GCelebrate id="welcome-hello" delayMs={850} />
            </div>
            <h1 id="welcome-title" className="g-rise mt-4 text-3xl sm:text-4xl font-extrabold tracking-tight" style={{ animationDelay: "1s" }}>{H.heading}</h1>
            <div className="g-rise mt-4 space-y-3 text-base sm:text-lg text-muted-foreground leading-relaxed" style={{ animationDelay: "1.15s" }}>
              {H.lines.map((l) => <p key={l}>{l}</p>)}
            </div>
            <p className="g-rise mt-5 text-lg font-bold text-accent" style={{ animationDelay: "1.3s" }}>{H.question}</p>
            <div className="g-rise mt-6 flex flex-col gap-3" style={{ animationDelay: "1.4s" }}>
              <button type="button" className={`${CTA_PRIMARY} w-full`} onClick={() => { setStep("fork"); trackEvent("welcome_begin", {}); }} data-testid="welcome-begin">
                {H.cta} <ArrowRight className="h-5 w-5" />
              </button>
              <Link to="/agent0" className="inline-flex items-center justify-center min-h-[44px] text-sm font-semibold text-muted-foreground hover:text-foreground underline-offset-2 hover:underline">{H.skip}</Link>
            </div>
          </section>
        ) : (
          <section aria-labelledby="fork-title" className="g-rise mt-2 space-y-4">
            {/* MyGee asks; the two answers are big cards. */}
            <div className="flex items-start gap-3">
              <GAvatar size="lg" facing className="mt-1" />
              <div className="relative flex-1 rounded-2xl rounded-tl-sm border border-border/60 bg-card p-5 shadow-sm">
                <h1 id="fork-title" className="text-2xl font-extrabold leading-tight">{F.heading}</h1>
                <p className="mt-2 text-muted-foreground">{F.body}</p>
              </div>
            </div>

            <div className="rounded-2xl border-2 border-accent/50 bg-card p-5 shadow-sm">
              <div className="flex items-start gap-3">
                <span aria-hidden className="text-2xl leading-none mt-0.5">🌱</span>
                <div className="min-w-0">
                  <h2 className="text-xl font-extrabold">{F.newTitle}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{F.newBody}</p>
                </div>
              </div>
              <Link to="/agent0" className={`${CTA_PRIMARY} w-full mt-4`} onClick={() => trackEvent("welcome_choice", { choice: "new" })} data-testid="welcome-new">
                {F.newCta} <ArrowRight className="h-5 w-5" />
              </Link>
              <Link to="/login?signup=1" className="mt-2 flex items-center justify-center min-h-[44px] text-sm font-semibold text-muted-foreground hover:text-foreground hover:underline underline-offset-2">{F.newAlt}</Link>
            </div>

            <div className="rounded-2xl border border-border/70 bg-card p-5 shadow-sm">
              <div className="flex items-start gap-3">
                <span aria-hidden className="text-2xl leading-none mt-0.5">👋</span>
                <div className="min-w-0">
                  <h2 className="text-xl font-extrabold">{F.backTitle}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{F.backBody}</p>
                </div>
              </div>
              <Link to="/login" className={`${CTA_SECONDARY} w-full mt-4`} onClick={() => trackEvent("welcome_choice", { choice: "back" })} data-testid="welcome-back">
                {F.backCta}
              </Link>
            </div>

            <button type="button" onClick={() => setStep("hello")} className="mx-auto flex items-center gap-1.5 min-h-[44px] px-3 text-sm font-semibold text-muted-foreground hover:text-foreground">
              <ArrowLeft className="h-4 w-4" /> {F.back}
            </button>
          </section>
        )}
      </main>
    </div>
  );
}
