import { useState, useEffect } from "react";
import {
  ArrowRight, ArrowLeft, X, Zap, Brain, Stethoscope, Wand2,
  Target, Building2, UserCheck, Coins, CheckCircle2, BookOpen,
  Lightbulb, Flame, Lock, Clock, TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useNavigate } from "react-router-dom";

const TOUR_KEY = "vp_onboarding_v3";

// ─── Step definitions ─────────────────────────────────────────────────────────

interface TourStep {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  icon: React.ElementType;
  gradient: string;
  iconColor: string;
  href?: string;
  cta?: string;
  tip: string;
  hack?: string;
  highlights?: { icon: React.ElementType; label: string; color: string }[];
}

const STEPS: TourStep[] = [
  {
    id: "welcome",
    title: "Welcome to VenturePrep",
    subtitle: "Africa's most powerful fundraising intelligence platform",
    description:
      "You just joined a platform built for one purpose: getting African founders investor-ready faster than any tool on the planet. Over the next few steps, we'll walk you through every weapon in your arsenal.",
    icon: Zap,
    gradient: "from-primary/20 to-primary/5",
    iconColor: "text-primary",
    tip: "Complete your Agent 0 Founder DNA assessment first — it unlocks personalised coaching across every other tool.",
    highlights: [
      { icon: Brain, label: "AI Coaching", color: "text-purple-500" },
      { icon: Target, label: "Investor Match", color: "text-emerald-500" },
      { icon: Stethoscope, label: "Deck Review", color: "text-blue-500" },
      { icon: Coins, label: "Free Credits", color: "text-amber-500" },
    ],
  },
  {
    id: "agent0",
    title: "Step 1 — Agent 0",
    subtitle: "Your Founder DNA Report",
    description:
      "Agent 0 is your first move. It runs a 15-question assessment mapped across 4 levels — Ignition, Build, Raise, and Legacy — then generates a deep psychological founder profile. You'll learn your archetype, your superpower, your blind spots, and which investors you're most aligned with.",
    icon: Brain,
    gradient: "from-purple-500/20 to-purple-500/5",
    iconColor: "text-purple-500",
    href: "/agent0",
    cta: "Take the Assessment",
    tip: "Investors don't just fund businesses — they fund founders. Your DNA Report becomes part of your fundraising thesis.",
    hack: "🧠 Hack: After completing Agent 0, share your archetype in investor meetings before your pitch. It signals self-awareness — one of the top signals VCs look for.",
    highlights: [
      { icon: Flame, label: "8 Archetypes", color: "text-orange-500" },
      { icon: TrendingUp, label: "Readiness Score", color: "text-emerald-500" },
      { icon: UserCheck, label: "Investor Match", color: "text-blue-500" },
      { icon: Lock, label: "Deep Profile", color: "text-purple-500" },
    ],
  },
  {
    id: "deck",
    title: "Step 2 — Deck Studio",
    subtitle: "Doctor + Architect",
    description:
      "Two tools in one. Deck Doctor analyses your existing pitch deck slide-by-slide — scoring narrative, market size framing, traction, team positioning, and ask structure. Deck Architect builds a new deck from scratch using your Agent 0 profile and a guided AI workflow.",
    icon: Stethoscope,
    gradient: "from-blue-500/20 to-blue-500/5",
    iconColor: "text-blue-500",
    href: "/deck/review",
    cta: "Upload My Deck",
    tip: "The #1 reason decks fail: weak problem framing. Deck Doctor identifies this in seconds and rewrites it for you.",
    hack: "🎯 Hack: Run your deck through Deck Doctor before every investor meeting — not just once. Use the score to track progress as you refine.",
    highlights: [
      { icon: Stethoscope, label: "Slide Analysis", color: "text-blue-500" },
      { icon: Wand2, label: "AI Rebuild", color: "text-violet-500" },
      { icon: CheckCircle2, label: "Investor Grade", color: "text-emerald-500" },
      { icon: Target, label: "Score 0–100", color: "text-amber-500" },
    ],
  },
  {
    id: "simulation",
    title: "Step 3 — Investor Simulation",
    subtitle: "Live AI Mock Meetings",
    description:
      "Practice real investor meetings with AI personas that respond dynamically to what you actually say — not scripted Q&A. Choose your investor type, set the meeting context, and get scored in real-time on clarity, conviction, and market command.",
    icon: Target,
    gradient: "from-emerald-500/20 to-emerald-500/5",
    iconColor: "text-emerald-500",
    href: "/simulation",
    cta: "Run a Simulation",
    tip: "Founders who simulate 3+ sessions before their first real meeting close rounds 2× faster on average.",
    hack: "⚡ Hack: Record your voice during simulations using your phone. Play it back and count how many times you say 'um' or 'basically'. Drop it to zero before your real meetings.",
    highlights: [
      { icon: Target, label: "Live Q&A", color: "text-emerald-500" },
      { icon: TrendingUp, label: "Real-time Score", color: "text-blue-500" },
      { icon: UserCheck, label: "VC Personas", color: "text-purple-500" },
      { icon: Flame, label: "Tough Follow-ups", color: "text-orange-500" },
    ],
  },
  {
    id: "investors",
    title: "Step 4 — Investor Database",
    subtitle: "40+ Live Investor Profiles",
    description:
      "Browse Africa's most up-to-date investor database — VCs, accelerators, angels, DFIs, and grants — filtered by your sector, stage, and country. Updated daily. Includes our Hidden Gems list: lesser-known funds with fewer applicants and higher acceptance rates.",
    icon: Building2,
    gradient: "from-violet-500/20 to-violet-500/5",
    iconColor: "text-violet-500",
    href: "/investors",
    cta: "Browse Investors",
    tip: "Filter by 'Hidden Gem' — these funds get far fewer applications than Sequoia and Y Combinator. Your acceptance odds are dramatically better.",
    hack: "💡 Hack: Don't just look at who's investing — look at their latest portfolio company announcements. If they just closed a deal in your sector, you're too late. If they haven't, you're perfectly timed.",
    highlights: [
      { icon: Building2, label: "40+ Investors", color: "text-violet-500" },
      { icon: CheckCircle2, label: "Daily Updates", color: "text-emerald-500" },
      { icon: Target, label: "Sector Match", color: "text-blue-500" },
      { icon: Zap, label: "Hidden Gems", color: "text-amber-500" },
    ],
  },
  {
    id: "advisors",
    title: "Step 5 — Expert Advisors",
    subtitle: "Real Humans When You Need Them",
    description:
      "When AI isn't enough, hire a verified advisor — former VCs, CFOs, operators, and deal lawyers — for a private deep-dive on your deck, financials, or pitch strategy. Every advisor is pre-vetted by VenturePrep. Delivered within 72 hours.",
    icon: UserCheck,
    gradient: "from-amber-500/20 to-amber-500/5",
    iconColor: "text-amber-500",
    href: "/advisors",
    cta: "Meet the Advisors",
    tip: "A former VC analyst reviewing your deck before your first meeting is worth more than 10 iterations alone.",
    hack: "🤝 Hack: Ask your advisor to play devil's advocate and find every reason to say no to your deal. The objections they raise are the exact objections you'll hear in the room.",
    highlights: [
      { icon: UserCheck, label: "Pre-vetted Experts", color: "text-amber-500" },
      { icon: Clock, label: "72hr Turnaround", color: "text-blue-500" },
      { icon: Lock, label: "Private Workspace", color: "text-purple-500" },
      { icon: CheckCircle2, label: "VC & CFO Grade", color: "text-emerald-500" },
    ],
  },
  {
    id: "prompts",
    title: "Step 6 — AI Prompt Library",
    subtitle: "Curated for Fundraising",
    description:
      "A constantly refreshed library of battle-tested AI prompts for every stage of your fundraise — from investor outreach to financial modelling to term sheet negotiation. Copy, customise, deploy in any AI tool. New prompts added weekly.",
    icon: BookOpen,
    gradient: "from-teal-500/20 to-teal-500/5",
    iconColor: "text-teal-500",
    href: "/prompts",
    cta: "Open Prompt Library",
    tip: "Save your most effective prompts as templates. A good prompt for your first investor update email will work for every investor update email.",
    hack: "✍️ Hack: Use the 'Investor Outreach' prompts and personalise the first two lines with something specific about the fund — a recent portfolio exit, a GP's tweet, their stated thesis. Generic cold emails get deleted.",
    highlights: [
      { icon: BookOpen, label: "Curated Prompts", color: "text-teal-500" },
      { icon: Zap, label: "Weekly Updates", color: "text-primary" },
      { icon: Target, label: "Fundraising Focus", color: "text-emerald-500" },
      { icon: Wand2, label: "Any AI Tool", color: "text-violet-500" },
    ],
  },
  {
    id: "credits",
    title: "Step 7 — Credits",
    subtitle: "Your Fuel — Free to Start",
    description:
      "Credits unlock the AI-powered tools. You start with free credits. Agent 0 is always free for new users. Top up anytime via Paystack — cards, bank transfer, and mobile money all supported. Credits never expire.",
    icon: Coins,
    gradient: "from-yellow-500/20 to-yellow-500/5",
    iconColor: "text-yellow-500",
    href: "/credits",
    cta: "View Credits",
    tip: "No credit card needed to start. Your free credits cover Agent 0, one deck review, and 2 simulation sessions.",
    hack: "🪙 Hack: Refer another founder using your invite link and earn 50 bonus credits per successful referral. 5 referrals = 250 credits, which covers a full month of intensive prep.",
    highlights: [
      { icon: Coins, label: "Free to Start", color: "text-yellow-500" },
      { icon: CheckCircle2, label: "Never Expire", color: "text-emerald-500" },
      { icon: Zap, label: "Paystack Pay", color: "text-primary" },
      { icon: TrendingUp, label: "Referral Bonus", color: "text-blue-500" },
    ],
  },
  {
    id: "ready",
    title: "You're Ready to Raise 🎉",
    subtitle: "The fastest path to your round",
    description:
      "That's the full VenturePrep arsenal. The founders who move fastest follow this sequence: Agent 0 → Deck Studio → 3 Simulations → Investor Outreach with matched investors. Most founders who do this close their first investor meeting within 90 days.",
    icon: CheckCircle2,
    gradient: "from-emerald-500/20 to-emerald-500/5",
    iconColor: "text-emerald-500",
    tip: "Before your first meeting: take Agent 0, run Deck Doctor, simulate 3 sessions. That's the prep that makes the difference.",
    hack: "🚀 The 1 Thing: Your most important first step is Agent 0. Everything else on VenturePrep gets better when the AI knows your founder type, sector, stage, and goals. Do it today.",
    highlights: [
      { icon: Brain, label: "Agent 0", color: "text-purple-500" },
      { icon: Stethoscope, label: "Deck Studio", color: "text-blue-500" },
      { icon: Target, label: "Simulate ×3", color: "text-emerald-500" },
      { icon: Building2, label: "Find Investors", color: "text-violet-500" },
    ],
  },
];

// ─── Component ────────────────────────────────────────────────────────────────

interface OnboardingTourProps {
  onComplete: () => void;
}

export function OnboardingTour({ onComplete }: OnboardingTourProps) {
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  const [leaving, setLeaving] = useState(false);
  const navigate = useNavigate();

  const current = STEPS[step];
  const isLast = step === STEPS.length - 1;
  const Icon = current.icon;
  const progress = ((step + 1) / STEPS.length) * 100;

  const goNext = () => {
    if (isLast) { dismiss(); return; }
    setDirection("forward");
    setStep(s => s + 1);
  };

  const goBack = () => {
    if (step === 0) return;
    setDirection("back");
    setStep(s => s - 1);
  };

  const dismiss = () => {
    setLeaving(true);
    setTimeout(() => {
      localStorage.setItem(TOUR_KEY, "done");
      onComplete();
    }, 350);
  };

  const goToCta = () => {
    if (current.href) {
      localStorage.setItem(TOUR_KEY, "done");
      onComplete();
      navigate(current.href);
    }
  };

  return (
    <div
      className={cn(
        "fixed inset-0 z-[300] flex items-center justify-center p-4 transition-opacity duration-350",
        leaving ? "opacity-0 pointer-events-none" : "opacity-100"
      )}
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/80 backdrop-blur-md"
        onClick={dismiss}
      />

      {/* Card */}
      <div
        className={cn(
          "relative w-full max-w-2xl bg-card border border-border rounded-3xl shadow-none overflow-hidden",
          "transition-all duration-350",
          leaving ? "scale-95 opacity-0" : "scale-100 opacity-100",
        )}
        style={{ maxHeight: "90vh", overflowY: "auto" }}
      >
        {/* Top progress bar */}
        <div className="h-1 w-full bg-muted sticky top-0 z-10">
          <div
            className="h-full bg-primary transition-all duration-500 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>

        {/* Hero gradient banner */}
        <div className={cn("w-full h-2 bg-gradient-to-r", current.gradient)} />

        {/* Close */}
        <button
          onClick={dismiss}
          className="absolute top-4 right-4 p-2 rounded-[8px] text-muted-foreground hover:text-foreground hover:bg-muted transition-colors z-10"
          aria-label="Skip tour"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="p-8 space-y-6">
          {/* Step header */}
          <div className="flex items-start gap-5">
            <div className={cn("h-16 w-16 rounded-[8px] flex items-center justify-center shrink-0 bg-gradient-to-br", current.gradient, "border border-border/50")}>
              <Icon className={cn("h-8 w-8", current.iconColor)} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-1">
                {step + 1} / {STEPS.length}
              </p>
              <h2 className="font-sans text-2xl font-black leading-tight">{current.title}</h2>
              <p className={cn("text-sm font-semibold mt-0.5", current.iconColor)}>{current.subtitle}</p>
            </div>
          </div>

          {/* Step dots */}
          <div className="flex items-center gap-1.5">
            {STEPS.map((_, i) => (
              <button
                key={i}
                onClick={() => { setDirection(i > step ? "forward" : "back"); setStep(i); }}
                className={cn(
                  "rounded-full transition-all duration-300 focus:outline-none",
                  i === step ? "w-8 h-2 bg-primary" : i < step ? "w-4 h-2 bg-primary/40" : "w-2 h-2 bg-muted",
                )}
                aria-label={`Go to step ${i + 1}`}
              />
            ))}
          </div>

          {/* Description */}
          <p className="text-base text-foreground/80 leading-relaxed">{current.description}</p>

          {/* Highlights grid */}
          {current.highlights && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {current.highlights.map(h => (
                <div key={h.label} className="flex flex-col items-center gap-2 p-3 rounded-[8px] bg-muted/50 border border-border/50 text-center">
                  <h.icon className={cn("h-5 w-5", h.color)} />
                  <span className="text-xs font-semibold text-foreground">{h.label}</span>
                </div>
              ))}
            </div>
          )}

          {/* Tip */}
          <div className="p-4 rounded-[8px] bg-primary/5 border border-primary/20 flex gap-3">
            <Lightbulb className="h-4 w-4 text-primary shrink-0 mt-0.5" />
            <p className="text-sm text-foreground/80 leading-relaxed">
              <span className="font-bold text-primary">Pro tip: </span>{current.tip}
            </p>
          </div>

          {/* Hack */}
          {current.hack && (
            <div className="p-4 rounded-[8px] bg-amber-500/5 border border-amber-500/20 flex gap-3">
              <Flame className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
              <p className="text-sm text-foreground/80 leading-relaxed">
                <span className="font-bold text-amber-500">Founder Hack: </span>
                {current.hack.replace(/^[^:]+:\s*/u, "")}
              </p>
            </div>
          )}
        </div>

        {/* Footer nav */}
        <div className="px-8 pb-8 flex flex-col sm:flex-row items-center gap-3">
          <button
            className="text-xs text-muted-foreground hover:text-foreground transition-colors order-last sm:order-first shrink-0"
            onClick={dismiss}
          >
            Skip tour
          </button>

          <div className="flex gap-2 flex-1 justify-end w-full sm:w-auto">
            {step > 0 && (
              <Button variant="outline" size="sm" onClick={goBack} className="h-10 gap-1.5 px-4">
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </Button>
            )}

            {current.href && current.cta && !isLast && (
              <Button variant="outline" size="sm" onClick={goToCta} className={cn("h-10 gap-1.5 px-4", current.iconColor)}>
                {current.cta}
              </Button>
            )}

            <Button
              size="sm"
              onClick={goNext}
              className="h-10 gap-1.5 min-w-[120px]"
            >
              {isLast ? "Get Started" : "Next"}
              {!isLast && <ArrowRight className="h-3.5 w-3.5" />}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useOnboardingTour(isFounder: boolean) {
  const [showTour, setShowTour] = useState(false);

  useEffect(() => {
    if (!isFounder) return;
    const t = setTimeout(() => {
      if (!localStorage.getItem(TOUR_KEY)) {
        setShowTour(true);
      }
    }, 800);
    return () => clearTimeout(t);
  }, [isFounder]);

  const completeTour = () => setShowTour(false);
  return { showTour, completeTour };
}
