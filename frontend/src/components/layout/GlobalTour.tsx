/**
 * GlobalTour — Element-Highlighting Platform Walkthrough
 *
 * Exactly like the onboarding screenshots: blue tooltip cards that highlight
 * specific UI elements (nav items, buttons) with Back/Next navigation and
 * dot progress indicators.
 *
 * Targets elements annotated with [data-tour="xxx"] in AppLayout + VentureChat.
 * Auto-triggers once per account (localStorage guard) after LayoutOnboarding and,
 * for founders, after the mandatory FeatureGate -- its step list is built from
 * whichever features the founder actually enabled, not a fixed list.
 */

import { useEffect, useState } from "react";
import Joyride, { CallBackProps, STATUS, Step, EVENTS, ACTIONS } from "react-joyride";
import { useTourStore } from "@/stores/tour-store";
import { useLocation } from "react-router-dom";
import { FEATURE_REGISTRY } from "@/lib/feature-registry";

// ═══════════════════════════════════════════════════════════════════
// FILE: GlobalTour.tsx
// PURPOSE: Joyride-powered platform walkthrough — highlights nav items and Vee button once per account
// KEY SECTIONS: (auto-generated — grep "SECTION:" to find line numbers)
//   • Tour storage key constant
//   • Step builder (buildTourSteps) -- built per-founder from enabled_features
//   • Joyride custom styles
//   • Component & callback handler
//   • Component return (Joyride render)
// EXTERNAL DEPS: react-joyride, useTourStore, react-router-dom location
// ═══════════════════════════════════════════════════════════════════

const TOUR_DONE_KEY = "vp_platform_tour_done";

// ── SECTION: Step Builder (buildTourSteps) ─────────────────────────────────────
// Each step targets a data-tour or CSS class that exists in AppLayout/VentureChat.
// placement: "auto" lets Joyride pick the best side based on element position.
// The step list is built per-founder from whichever features they actually
// enabled (frontend/src/lib/feature-registry.ts) -- a founder who turned off
// Vault never gets a "here's your Vault" step, and one who added Market Intel
// gets a step for it, using the registry's own label/description as copy.
// enabledFeatures == null (not yet resolved) fails OPEN, same as nav filtering.

/** Phones: the bottom tab bar instead of the desktop nav (hidden there). */
function phoneTourSteps(): Step[] {
  const step = (target: string, title: string, content: string): Step => ({ target, placement: "top", disableBeacon: true, title, content, spotlightClicks: false });
  return [
    { target: "body", placement: "center", disableBeacon: true, title: "Welcome to VenturePrep", content: "Everything you need is in the bar at the bottom of your screen. A quick look — under a minute." },
    step("[data-tour='m-tab-home']", "Home", "Your readiness score and the one thing to do next."),
    step("[data-tour='m-tab-agents']", "AI agents", "Deck Doctor, the Investor Simulator, the Deal Room, Founder DNA and the Investor Agent. Founder DNA is free — start there."),
    step("[data-tour='m-tab-funding']", "Funding", "Grants, accelerators and investor calls with real deadlines, checked daily."),
    step("[data-tour='m-tab-investors']", "Investors", "Who is actually investing in your sector and country."),
    step("[data-tour='m-tab-more']", "More", "Your Vault, advisors, packages, theme and a human on WhatsApp."),
    { target: "body", placement: "center", disableBeacon: true, title: "You're set", content: "Open Agents → Founder DNA to begin. It takes about six minutes." },
  ];
}

function buildTourSteps(enabledFeatures: string[] | null | undefined): Step[] {
  if (typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches) return phoneTourSteps();
  const isEnabled = (key: string) => enabledFeatures == null || enabledFeatures.includes(key);
  const navFeatures = FEATURE_REGISTRY.filter((f) => f.group === "nav" && f.key !== "dashboard");
  const hasAgents = enabledFeatures == null || FEATURE_REGISTRY.some((f) => f.group === "agents" && enabledFeatures.includes(f.key));
  const hasAgent0 = isEnabled("agent0");

  const steps: Step[] = [
    {
      // Center overlay — no element required
      target:       "body",
      placement:    "center",
      disableBeacon: true,
      title:        "Welcome to VenturePrep",
      content:      "You're in the right place. This is your investor-readiness command centre. Let me show you around — it takes less than a minute.",
    },
  ];

  if (hasAgents) {
    steps.push({
      // Agents dropdown — has `.tour-journey-pulse` on the button in AppLayout
      target:       ".tour-journey-pulse",
      placement:    "auto",
      disableBeacon: true,
      title:        "Your AI Agents",
      content:      "These are the specialized AI tools you enabled. Start with Agent 0 if it's in there — it's free and takes 7 minutes.",
      spotlightClicks: false,
    });
  }

  steps.push({
    target:       "[data-tour='nav-dashboard']",
    placement:    "auto",
    disableBeacon: true,
    title:        "Your Dashboard",
    content:      "Your readiness score, top priority action, and DNA timeline all live here. Come back after every module — your score updates in real time.",
    spotlightClicks: false,
  });

  for (const feature of navFeatures) {
    if (!isEnabled(feature.key)) continue;
    const slug = feature.label.toLowerCase().replace(/\s+/g, "-");
    steps.push({
      target:       `[data-tour='nav-${slug}']`,
      placement:    "auto",
      disableBeacon: true,
      title:        feature.label,
      content:      feature.description || "",
      spotlightClicks: false,
    });
  }

  steps.push({
    target:       "[data-tour='venture-chat']",
    placement:    "auto",
    disableBeacon: true,
    title:        "Vee — Your AI Co-Founder",
    content:      "This button opens Vee, your AI co-founder. Vee has memory across sessions, knows your stage, and can guide you through the platform or answer any fundraising question. She escalates to WhatsApp when you need a human.",
    spotlightClicks: false,
  });

  steps.push({
    // Only exists on /dashboard -- Joyride's own TARGET_NOT_FOUND handling
    // (see handleCallback below) already advances past a missing target
    // gracefully, so this is safe even if the tour somehow fires elsewhere.
    target:       "[data-tour='add-features-button']",
    placement:    "auto",
    disableBeacon: true,
    title:        "Add More, Anytime",
    content:      "This picked your starter set, not your ceiling. Come back here whenever you want — every agent, calculator, and tool in the full catalog is one click away, and you can remove anything too.",
    spotlightClicks: false,
  });

  steps.push({
    // Final step — center overlay
    target:       "body",
    placement:    "center",
    disableBeacon: true,
    title:        hasAgent0 ? "You're Set. Start with Agent 0." : "You're Set.",
    content:      hasAgent0
      ? "Take the 7-minute Founder DNA Assessment. It's free, it's the most accurate founder profile you'll ever get, and it unlocks personalised recommendations across the whole platform."
      : "Head to your Dashboard to get going — everything you enabled is one click away from there.",
  });

  return steps;
}

// ── SECTION: Joyride Custom Styles ───────────────────────────────────────────
const joyrideStyles = {
  options: {
    arrowColor:   "#1a56db",
    backgroundColor: "#1a56db",
    overlayColor: "rgba(0, 0, 0, 0.55)",
    primaryColor: "#ffffff",
    textColor:    "rgba(255,255,255,0.92)",
    zIndex:       10000,
    width:        340,
  },
  tooltip: {
    borderRadius: "14px",
    padding:      "22px 24px 18px",
  },
  tooltipTitle: {
    color:        "#ffffff",
    fontSize:     "16px",
    fontWeight:   "700",
    marginBottom: "8px",
    lineHeight:   "1.3",
  },
  tooltipContent: {
    color:      "rgba(255,255,255,0.88)",
    fontSize:   "13.5px",
    lineHeight: "1.65",
    padding:    0,
  },
  tooltipFooter: {
    marginTop: "18px",
  },
  buttonNext: {
    backgroundColor: "#ffffff",
    borderRadius:    "8px",
    color:           "#1a56db",
    fontWeight:      "700",
    fontSize:        "13px",
    padding:         "8px 18px",
  },
  buttonBack: {
    color:       "rgba(255,255,255,0.65)",
    fontSize:    "13px",
    marginRight: "8px",
  },
  buttonSkip: {
    color:    "rgba(255,255,255,0.5)",
    fontSize: "12px",
  },
  spotlight: {
    borderRadius: "10px",
  },
  beacon: {
    display: "none" as const,
  },
};

// ── SECTION: Component & Callback Handler ────────────────────────────────────

export default function GlobalTour() {
  const { activeTour, run, stepIndex, setStepIndex, stopTour, enabledFeatures } = useTourStore();
  const location = useLocation();
  const [steps, setSteps] = useState<Step[]>([]);

  useEffect(() => {
    if (activeTour === "welcome") {
      setSteps(buildTourSteps(enabledFeatures));
    } else {
      setSteps([]);
    }
  }, [activeTour, enabledFeatures]);

  const handleCallback = (data: CallBackProps) => {
    const { status, type, action, index } = data;

    if (type === EVENTS.STEP_AFTER || type === EVENTS.TARGET_NOT_FOUND) {
      // Move forward or backward
      const next = index + (action === ACTIONS.PREV ? -1 : 1);
      setStepIndex(next);
    }

    const finished = [STATUS.FINISHED, STATUS.SKIPPED].includes(status as any);
    if (finished) {
      localStorage.setItem(TOUR_DONE_KEY, "true");
      stopTour();
    }
  };

  // ── SECTION: Component Return (Joyride Render) ────────────────────────────────
  if (!run || steps.length === 0) return null;

  return (
    <Joyride
      callback={handleCallback}
      continuous
      run={run}
      scrollToFirstStep
      showProgress
      showSkipButton
      stepIndex={stepIndex}
      steps={steps}
      spotlightPadding={6}
      disableCloseOnEsc={false}
      disableOverlayClose={false}
      hideBackButton={false}
      styles={joyrideStyles}
      locale={{
        back:  "Back",
        close: "Done",
        last:  "Let's Go →",
        next:  "Next →",
        skip:  "Skip tour",
      }}
    />
  );
}

// ── Export key to allow AppLayout to check completion ─────────────────────────
export { TOUR_DONE_KEY };
