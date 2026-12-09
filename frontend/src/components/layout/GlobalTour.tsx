/**
 * GlobalTour — first-sign-in walkthrough, in VenturePrep's own colours.
 *
 * Highlights the real nav items (data-tour="…" in AppLayout, MobileTabBar and
 * VentureChat) one at a time. The card is our own design (TourTooltip below):
 * navy card, green accent, the feature's icon, a one-line "what it does", a
 * step counter with a progress bar, and a "Try it" button that opens the page.
 *
 * Auto-starts once per account (localStorage guard) after LayoutOnboarding and,
 * for founders, after the FeatureGate; "Tutorials" in the header replays it.
 * Steps differ by role (founder / advisor / investor) and by screen (phones
 * use the bottom tab bar). Founder steps skip features the founder switched off.
 */

import { useEffect, useMemo, useState } from "react";
import Joyride, { CallBackProps, STATUS, Step, EVENTS, ACTIONS, type TooltipRenderProps } from "react-joyride";
import { useNavigate } from "react-router-dom";
import { useTourStore } from "@/stores/tour-store";
import { useAuthStore } from "@/stores/auth-store";
import {
  HandWave, LayoutDashboard, Award, BarChart3, Database, MessageCircle, Dna, Menu, BookOpen, UserCheck, X, ArrowRight, ArrowLeft,
} from "@/components/icons";
import { cn } from "@/lib/utils";

const TOUR_DONE_KEY = "vp_platform_tour_done";

// ── SECTION: Steps ────────────────────────────────────────────────────────────
interface StepData { icon: React.ElementType; href?: string; tryLabel?: string }
type TourStep = Step & { data: StepData };

const isPhone = () => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;

function mk(target: string, title: string, content: string, data: StepData, center = false): TourStep {
  return {
    target: center ? "body" : target,
    placement: center ? "center" : isPhone() ? "top" : "auto",
    disableBeacon: true,
    spotlightClicks: false,
    title,
    content,
    data,
  };
}

const VEE = (phone: boolean) => mk("[data-tour='venture-chat']", "Vee, your AI co-founder",
  phone
    ? "Tap this any time to ask a fundraising question or how to do something here. Vee can hand you to a person on WhatsApp."
    : "Ask Vee any fundraising question, or how to do something here. Vee remembers your company and can hand you to a person on WhatsApp.",
  { icon: MessageCircle });

function founderSteps(enabled: string[] | null | undefined): TourStep[] {
  const on = (key: string) => enabled == null || enabled.includes(key);
  const phone = isPhone();
  const steps: TourStep[] = [
    mk("body", "Welcome to VenturePrep", "Everything you need to get investor-ready, in one place. Here's the quick tour: under a minute.", { icon: HandWave }, true),
  ];
  if (phone) {
    steps.push(
      mk("[data-tour='m-tab-home']", "Home", "Your readiness score and the one thing to do next.", { icon: LayoutDashboard }),
      mk("[data-tour='m-tab-agents']", "AI agents", "Founder DNA, Deck Doctor, the Investor Simulator, the Deal Room and the Investor Agent.", { icon: Dna }),
      mk("[data-tour='m-tab-funding']", "Funding", "Grants, accelerators and investor calls with real deadlines, plus companies like yours that raised.", { icon: Award, href: "/opportunities", tryLabel: "Open Funding" }),
      mk("[data-tour='m-tab-investors']", "Investors", "Market signals for your sector and country: who's investing, how much, and what's heating up.", { icon: BarChart3, href: "/market-intelligence", tryLabel: "Open signals" }),
      mk("[data-tour='m-tab-more']", "More", "Your Vault, advisors, events, packages and settings.", { icon: Menu }),
    );
  } else {
    steps.push(mk(".tour-journey-pulse", "Your AI agents", "Founder DNA, Deck Doctor, the Investor Simulator, the Deal Room and the Investor Agent. Each one reads what you've told the others.", { icon: Dna }));
    if (on("opportunities")) steps.push(mk("[data-tour='nav-opportunities']", "Funding calls", "Grants, accelerators and investor calls with real deadlines, checked daily. Plus companies like yours that raised.", { icon: Award, href: "/opportunities", tryLabel: "Open" }));
    if (on("market-intel")) steps.push(mk("[data-tour='nav-market-intel']", "Market Intel", "Market signals for your sector and country: who's investing, typical round sizes, and what's heating up.", { icon: BarChart3, href: "/market-intelligence", tryLabel: "Open" }));
    if (on("vault")) steps.push(mk("[data-tour='nav-vault']", "Your Vault", "Upload your deck and numbers once. Every agent reads them, and you can share a data room with investors.", { icon: Database, href: "/project", tryLabel: "Open" }));
  }
  steps.push(VEE(phone));
  steps.push(on("agent0")
    ? mk("body", "Start with Founder DNA", "It's free and takes about 6 minutes. It shapes the advice you get everywhere else. You can switch features on or off any time from your Dashboard.", { icon: Dna, href: "/agent0", tryLabel: "Start Founder DNA" }, true)
    : mk("body", "You're set", "Everything you switched on is in your menu. You can change that any time from your Dashboard.", { icon: LayoutDashboard }, true));
  return steps;
}

function advisorSteps(): TourStep[] {
  const phone = isPhone();
  return [
    mk("body", "Welcome to VenturePrep", "Here's where you'll work with founders. A quick tour: under a minute.", { icon: HandWave }, true),
    ...(phone ? [] : [
      mk("[data-tour='nav-my-panel']", "Your panel", "Founder requests, active jobs and what you've delivered.", { icon: UserCheck, href: "/advisor/panel", tryLabel: "Open" }),
      mk("[data-tour='nav-insights']", "Insights", "Write articles founders read in the app.", { icon: BookOpen, href: "/advisor/panel?tab=insights", tryLabel: "Open" }),
      mk("[data-tour='nav-market-signals']", "Market Signals", "Stage mix, instrument trends and sectors gone quiet. Share any signal with a founder or write about it.", { icon: BarChart3, href: "/market-intelligence", tryLabel: "Open" }),
    ]),
    VEE(phone),
    mk("body", "You're set", "Finish your profile so founders can find and book you.", { icon: UserCheck, href: "/advisor/panel?tab=profile", tryLabel: "Finish profile" }, true),
  ];
}

function investorSteps(): TourStep[] {
  const phone = isPhone();
  return [
    mk("body", "Welcome to VenturePrep", "Market signals on African startup funding, and founders getting ready to raise. A quick tour.", { icon: HandWave }, true),
    ...(phone ? [] : [
      mk("[data-tour='nav-dashboard']", "Your dashboard", "Your home on VenturePrep.", { icon: LayoutDashboard }),
      mk("[data-tour='nav-market-signals']", "Market Signals", "Sector momentum, who invests together, round sizes, and how many investor-ready founders there are.", { icon: BarChart3, href: "/market-intelligence", tryLabel: "Open" }),
    ]),
    VEE(phone),
    mk("body", "You're set", "Open Market Signals to see where deals are happening.", { icon: BarChart3, href: "/market-intelligence", tryLabel: "Open Market Signals" }, true),
  ];
}

function buildTourSteps(role: string | undefined, enabled: string[] | null | undefined): TourStep[] {
  if (role === "advisor") return advisorSteps();
  if (role === "investor") return investorSteps();
  return founderSteps(enabled);
}

// ── SECTION: Tooltip (our own design) ─────────────────────────────────────────
function makeTooltip(onTry: (href: string) => void) {
  return function TourTooltip({ step, index, size, isLastStep, backProps, primaryProps, skipProps, tooltipProps }: TooltipRenderProps) {
    const data = (step.data ?? {}) as StepData;
    const Icon = data.icon ?? HandWave;
    const pct = Math.round(((index + 1) / size) * 100);
    return (
      <div
        {...tooltipProps}
        className="w-[min(360px,calc(100vw-24px))] rounded-[16px] bg-[#0F1419] text-white border border-white/10 shadow-2xl overflow-hidden"
        data-testid="tour-tooltip"
      >
        <div className="h-1 bg-white/10" aria-hidden>
          <div className="h-1 bg-accent transition-all duration-300" style={{ width: `${pct}%` }} />
        </div>
        <div className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="h-10 w-10 rounded-[10px] bg-accent text-[#0F1419] flex items-center justify-center shrink-0">
              <Icon className="h-5 w-5" />
            </div>
            <div className="flex items-center gap-1 -mr-2 -mt-2">
              <span className="text-[11px] font-semibold text-white/50 tabular-nums">{index + 1} of {size}</span>
              <button {...skipProps} className="h-10 w-10 flex items-center justify-center rounded-full text-white/60 hover:text-white hover:bg-white/10" aria-label="Skip tour" title="Skip tour">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          {step.title && <h3 className="mt-3 text-base font-bold leading-snug">{step.title}</h3>}
          <div className="mt-1.5 text-[13.5px] leading-relaxed text-white/75">{step.content}</div>
          <div className="mt-5 flex items-center gap-2">
            {index > 0 ? (
              <button {...backProps} className="h-10 px-3 -ml-3 rounded-[8px] text-sm font-semibold text-white/60 hover:text-white flex items-center gap-1" aria-label="Back">
                <ArrowLeft className="h-4 w-4" /> Back
              </button>
            ) : (
              <button {...skipProps} className="h-10 px-3 -ml-3 rounded-[8px] text-sm font-semibold text-white/60 hover:text-white">Skip</button>
            )}
            <div className="flex-1" />
            {data.href && (
              <button type="button" onClick={() => onTry(data.href!)} className={cn(
                "h-10 px-3 rounded-[8px] text-sm font-semibold border border-white/20 hover:bg-white/10",
                isLastStep && "hidden",
              )}>
                {data.tryLabel ?? "Try it"}
              </button>
            )}
            <button
              {...primaryProps}
              onClick={isLastStep && data.href ? () => onTry(data.href!) : primaryProps.onClick}
              className="h-10 px-4 rounded-[8px] bg-accent text-[#0F1419] text-sm font-bold flex items-center gap-1.5 hover:brightness-95"
              data-testid="tour-next"
            >
              {isLastStep ? (data.tryLabel ?? "Done") : "Next"} {!isLastStep && <ArrowRight className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>
    );
  };
}

// ── SECTION: Component & Callback Handler ────────────────────────────────────
export default function GlobalTour() {
  const { activeTour, run, stepIndex, setStepIndex, stopTour, enabledFeatures } = useTourStore();
  const role = useAuthStore((s) => s.user?.role);
  const navigate = useNavigate();
  const [steps, setSteps] = useState<TourStep[]>([]);

  useEffect(() => {
    setSteps(activeTour === "welcome" ? buildTourSteps(role, enabledFeatures) : []);
  }, [activeTour, enabledFeatures, role]);

  const finish = () => {
    localStorage.setItem(TOUR_DONE_KEY, "true");
    stopTour();
  };

  const handleCallback = (data: CallBackProps) => {
    const { status, type, action, index } = data;
    if (type === EVENTS.STEP_AFTER || type === EVENTS.TARGET_NOT_FOUND) {
      setStepIndex(index + (action === ACTIONS.PREV ? -1 : 1));
    }
    if (([STATUS.FINISHED, STATUS.SKIPPED] as string[]).includes(status)) finish();
  };

  // "Try it" ends the tour and opens the page; Tutorials in the header replays it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const Tooltip = useMemo(() => makeTooltip((href) => { finish(); navigate(href); }), [navigate]);

  if (!run || steps.length === 0) return null;

  return (
    <Joyride
      callback={handleCallback}
      continuous
      run={run}
      scrollToFirstStep
      stepIndex={stepIndex}
      steps={steps}
      spotlightPadding={6}
      disableCloseOnEsc={false}
      disableOverlayClose={false}
      tooltipComponent={Tooltip}
      floaterProps={{ hideArrow: false, styles: { arrow: { color: "#0F1419" } } }}
      styles={{
        options: { arrowColor: "#0F1419", overlayColor: "rgba(15, 20, 25, 0.6)", zIndex: 10000 },
        spotlight: { borderRadius: "12px" },
      }}
    />
  );
}

// ── Export key to allow AppLayout to check completion ─────────────────────────
export { TOUR_DONE_KEY };
