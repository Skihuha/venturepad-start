import { describe, expect, it, vi, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { GCharacter } from "@/components/g/GCharacter";
import { GLoading, loadingPhase } from "@/components/g/GLoading";
import { GSpeechBubble } from "@/components/g/GSpeechBubble";
import { GReaction } from "@/components/g/GReaction";
import { guideForPath } from "@/components/g/GGuidePanel";
import { G_PERSONA } from "@/config/g-persona";
import { G_GUIDE, G_LANDING, G_REACTION_TEXT, G_TOOL_INTRO } from "@/content/g-copy";
import * as copy from "@/content/g-copy";

afterEach(() => vi.useRealTimers());

describe("MyGee persona and copy", () => {
  it("is always called MyGee", () => {
    expect(G_PERSONA.name).toBe("MyGee");
    expect(G_PERSONA.pronunciation).toBe("MyGee");
    expect(G_PERSONA.tagline).toBe("See further. Prepare better. Move smarter.");
  });
  it("never promises outcomes", () => {
    const all = JSON.stringify(copy, (_k, v) => (typeof v === "function" ? String(v) : v)).toLowerCase();
    for (const bad of ["guarantee you", "will get funded", "guaranteed", "100%", "secure funding"]) expect(all).not.toContain(bad);
  });
  it("says what founders get in the headline, and has the Meet MyGee lines", () => {
    expect(`${G_LANDING.hero.headline} ${G_LANDING.hero.headlineAccent}`).toBe("Everything between you and closing the round.");
    expect(G_LANDING.meetG.heading).toBe("Meet MyGee. Your co-founder.");
    expect(G_TOOL_INTRO["deck-doctor"]).toMatch(/the way an investor would/);
  });
});

describe("GCharacter", () => {
  it("is decorative unless titled", () => {
    const { container, rerender } = render(<GCharacter />);
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    rerender(<GCharacter title="MyGee standing" />);
    expect(screen.getByRole("img", { name: "MyGee standing" })).toBeTruthy();
  });
  it("shows a still standing pose instead of running when motion is reduced", () => {
    const { container } = render(<GCharacter pose="running" reducedMotion />);
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("data-pose")).toBe("standing");
    expect(svg.getAttribute("class")).toContain("g-still");
    expect(svg.getAttribute("class")).not.toContain("g-anim-run");
  });
  it("faces the visitor (two eyes) when acknowledging", () => {
    const { container } = render(<GCharacter pose="acknowledging" />);
    expect(container.querySelectorAll(".g-eye")).toHaveLength(2);
  });
});

describe("GLoading", () => {
  it("picks the phase from elapsed time", () => {
    expect(loadingPhase(100)).toBe("quiet");
    expect(loadingPhase(900)).toBe("compact");
    expect(loadingPhase(3000)).toBe("animated");
    expect(loadingPhase(6000)).toBe("long");
  });
  it("stays quiet first, then shows MyGee, then real progress only", () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<GLoading message="Reviewing your deck." />);
    expect(screen.getByRole("status").className).toContain("sr-only");
    act(() => { vi.advanceTimersByTime(6000); });
    expect(container.querySelector("[data-phase=long]")).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
    rerender(<GLoading message="Reading your slides." progress={{ done: 3, total: 12 }} />);
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("3");
    expect(screen.getByText("3 of 12")).toBeTruthy();
  });
});

describe("speech, reactions and guidance", () => {
  it("dismisses and announces", () => {
    const onDismiss = vi.fn();
    render(<GSpeechBubble message="Hello" dismissible onDismiss={onDismiss} announce />);
    expect(screen.getByRole("status")).toBeTruthy();
    screen.getByRole("button", { name: /dismiss/i }).click();
    expect(onDismiss).toHaveBeenCalled();
  });
  it("reacts with text", () => {
    render(<GReaction event="assessment_complete" />);
    expect(screen.getByText(G_REACTION_TEXT.assessment_complete)).toBeTruthy();
  });
  it("finds guidance for the current screen", () => {
    expect(guideForPath("/deck/review")).toBe(G_GUIDE["deck-doctor"]);
    expect(guideForPath("/dashboard")).toBe(G_GUIDE.home);
    expect(guideForPath("/somewhere-else")).toBe(G_GUIDE.general);
  });
});

describe("GCelebrate", () => {
  const motion = (reduce: boolean) => {
    window.matchMedia = ((q: string) => ({
      matches: reduce && q.includes("reduce"), media: q, onchange: null,
      addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  };
  afterEach(() => localStorage.clear());

  it("plays once per achievement on this device", async () => {
    motion(false);
    const { GCelebrate } = await import("@/components/g/GCelebrate");
    const first = render(<GCelebrate id="test-once" />);
    expect(first.container.querySelector('[data-testid="g-celebrate"]')).not.toBeNull();
    first.unmount();
    const again = render(<GCelebrate id="test-once" />);
    expect(again.container.querySelector('[data-testid="g-celebrate"]')).toBeNull();
  });
  it("shows nothing when reduced motion is asked for", async () => {
    motion(true);
    const { GCelebrate } = await import("@/components/g/GCelebrate");
    const { container } = render(<GCelebrate id="test-reduced" />);
    expect(container.querySelector('[data-testid="g-celebrate"]')).toBeNull();
  });
});
