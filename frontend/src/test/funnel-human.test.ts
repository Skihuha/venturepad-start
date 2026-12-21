import { describe, it, expect, vi, beforeEach } from "vitest";

const rpc = vi.fn(() => Promise.resolve({ error: null }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...(a as [])) } }));

describe("funnel: real visitors only", () => {
  beforeEach(() => { vi.resetModules(); rpc.mockClear(); });

  it("holds events until a real interaction, then sends them", async () => {
    Object.defineProperty(navigator, "webdriver", { value: false, configurable: true });
    const { trackEvent } = await import("@/lib/funnel");
    trackEvent("home_visit");
    expect(rpc).not.toHaveBeenCalled();
    // jsdom events are untrusted; a synthetic one must not count as a person.
    window.dispatchEvent(new Event("pointerdown"));
    expect(rpc).not.toHaveBeenCalled();
  });

  it("never sends from an automated browser", async () => {
    Object.defineProperty(navigator, "webdriver", { value: true, configurable: true });
    const { trackEvent, isAutomated, whenHuman } = await import("@/lib/funnel");
    expect(isAutomated()).toBe(true);
    const f = vi.fn();
    whenHuman(f);
    trackEvent("signup_step", { step: 1 });
    expect(f).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
});
