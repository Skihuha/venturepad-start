/**
 * GlobalTour — Element-Highlighting Platform Walkthrough
 *
 * Exactly like the onboarding screenshots: blue tooltip cards that highlight
 * specific UI elements (nav items, buttons) with Back/Next navigation and
 * dot progress indicators.
 *
 * Targets elements annotated with [data-tour="xxx"] in AppLayout + VentureChat.
 * Auto-triggers once per account (localStorage guard) after LayoutOnboarding.
 */

import { useEffect, useState } from "react";
import Joyride, { CallBackProps, STATUS, Step, EVENTS, ACTIONS } from "react-joyride";
import { useTourStore } from "@/stores/tour-store";
import { useLocation } from "react-router-dom";

// ═══════════════════════════════════════════════════════════════════
// FILE: GlobalTour.tsx
// PURPOSE: Joyride-powered platform walkthrough — highlights nav items and Vee button once per account
// KEY SECTIONS: (auto-generated — grep "SECTION:" to find line numbers)
//   • Tour storage key constant
//   • Step definitions (platformSteps)
//   • Joyride custom styles
//   • Component & callback handler
//   • Component return (Joyride render)
// EXTERNAL DEPS: react-joyride, useTourStore, react-router-dom location
// ═══════════════════════════════════════════════════════════════════

const TOUR_DONE_KEY = "vp_platform_tour_done";

// ── SECTION: Step Definitions (platformSteps) ─────────────────────────────────
// Each step targets a data-tour or CSS class that exists in AppLayout/VentureChat.
// placement: "auto" lets Joyride pick the best side based on element position.

const platformSteps: Step[] = [
  {
    // Center overlay — no element required
    target:       "body",
    placement:    "center",
    disableBeacon: true,
    title:        "Welcome to VenturePrep",
    content:      "You're in the right place. This is your investor-readiness command centre. Let me show you the five things you need to know — it takes 60 seconds.",
  },
  {
    // Agents dropdown — has `.tour-journey-pulse` on the button in AppLayout
    target:       ".tour-journey-pulse",
    placement:    "auto",
    disableBeacon: true,
    title:        "Your AI Agents",
    content:      "These are your specialized AI tools — Agent 0 (Founder DNA), Deck Master, Investor Simulation, Pitch Master, and DIY King. Start with Agent 0. It's free and takes 7 minutes.",
    spotlightClicks: false,
  },
  {
    target:       "[data-tour='nav-dashboard']",
    placement:    "auto",
    disableBeacon: true,
    title:        "Your Dashboard",
    content:      "Your readiness score, top priority action, and DNA timeline all live here. Come back after every module — your score updates in real time.",
    spotlightClicks: false,
  },
  {
    target:       "[data-tour='nav-investors']",
    placement:    "auto",
    disableBeacon: true,
    title:        "Investor Database",
    content:      "40+ matched investors — VCs, angels, accelerators, and grants. Use the Hidden Gem filter to find funds with fewer applicants. Your DNA report personalises the matches.",
    spotlightClicks: false,
  },
  {
    target:       "[data-tour='nav-vault']",
    placement:    "auto",
    disableBeacon: true,
    title:        "Founder Vault",
    content:      "This is your startup's knowledge base. Fill in your identity, traction, and team — every AI agent reads it and becomes more specific to you. The fuller it is, the sharper your reports.",
    spotlightClicks: false,
  },
  {
    target:       "[data-tour='venture-chat']",
    placement:    "auto",
    disableBeacon: true,
    title:        "Vee — Your AI Co-Founder",
    content:      "This button opens Vee, your AI co-founder. Vee has memory across sessions, knows your stage, and can guide you through the platform or answer any fundraising question. She escalates to WhatsApp when you need a human.",
    spotlightClicks: false,
  },
  {
    // Final step — center overlay
    target:       "body",
    placement:    "center",
    disableBeacon: true,
    title:        "You're Set. Start with Agent 0.",
    content:      "Take the 7-minute Founder DNA Assessment. It's free, it's the most accurate founder profile you'll ever get, and it unlocks personalised recommendations across the whole platform.",
  },
];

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
  const { activeTour, run, stepIndex, setStepIndex, stopTour } = useTourStore();
  const location = useLocation();
  const [steps, setSteps] = useState<Step[]>([]);

  useEffect(() => {
    if (activeTour === "welcome") {
      setSteps(platformSteps);
    } else {
      setSteps([]);
    }
  }, [activeTour]);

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
