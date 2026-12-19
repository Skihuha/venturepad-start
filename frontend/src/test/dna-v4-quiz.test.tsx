import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { PROOF, V4_STAGES, V4_TAPS, V4_STORIES } from "@/lib/founder-dna";

vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/lib/funnel", () => ({ trackEvent: vi.fn() }));
vi.mock("@/lib/google-auth", () => ({ signInWithGoogle: vi.fn(async () => ({})) }));
vi.mock("@/lib/email", () => ({ emailReport: vi.fn(async () => ({})) }));
const playback = vi.fn(async () => "You went to the people first.");
vi.mock("@/lib/founder-dna", async (orig) => {
  const m = await orig<typeof import("@/lib/founder-dna")>();
  return { ...m, founderDna: { ...m.founderDna, playback: (...a: unknown[]) => playback(...(a as [])), path: vi.fn(async () => ({ bank_version: 4, prefill: {} })) } };
});

import { DnaV4Quiz } from "@/components/dna/DnaV4Quiz";

describe("Founder DNA v4 quiz (guest)", () => {
  it("asks only the stage's proof question, plays back stories, and ends at sign-up", async () => {
    vi.useFakeTimers();
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
    localStorage.clear();
    render(<MemoryRouter><DnaV4Quiz signedIn={false} onReport={() => {}} /></MemoryRouter>);
    expect(screen.getByText(/Investors back the founder before the product/)).toBeTruthy();
    fireEvent.click(screen.getByTestId("dna-start"));
    const tap = async (label: string) => { fireEvent.click(screen.getByRole("button", { name: label })); await act(async () => { vi.advanceTimersByTime(200); }); };
    await tap(V4_STAGES.find((s) => s.id === "building")!.label);
    // Building: the proof question is about who has seen it, never users or revenue.
    expect(screen.getByText(PROOF.building.text)).toBeTruthy();
    expect(screen.queryByText(PROOF.mvp.text)).toBeNull();
    await tap(PROOF.building.choices[2].label);
    await tap("Not raising yet");
    let stories = 0;
    for (let i = 0; i < 40 && !screen.queryByTestId("dna-gate"); i++) {
      if (screen.queryByTestId("dna-reveal")) { fireEvent.click(screen.getByRole("button", { name: /Keep going|Show me/ })); continue; }
      const story = V4_STORIES.find((q) => screen.queryByTestId(`dna-q-${q.key}`));
      if (story) {
        fireEvent.change(screen.getByLabelText("Your story"), { target: { value: "I went to the market and asked twelve traders what broke first." } });
        await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Continue" })); });
        expect(screen.getByTestId("dna-playback").textContent).toContain("You went to the people first.");
        fireEvent.click(screen.getByRole("button", { name: /Keep going/ }));
        stories++;
        continue;
      }
      const q = V4_TAPS.find((x) => screen.queryByTestId(`dna-q-${x.key}`))!;
      const first = q.choices![0];
      fireEvent.click(document.querySelector(`[data-choice="${first.id}"]`)!);
      await act(async () => { vi.advanceTimersByTime(200); });
    }
    expect(stories).toBe(2);
    expect(screen.getByTestId("dna-gate").textContent).toContain("Sign up free");
    vi.useRealTimers();
  });
});
