import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));
import { veeGuestAnswer, VEE_GUEST_CHIPS } from "@/lib/vee";

describe("MyGee guest mode (no LLM, no storage)", () => {
  it("answers every suggested chip from the FAQ", () => {
    for (const chip of VEE_GUEST_CHIPS) {
      const r = veeGuestAnswer(chip);
      expect(r.guest).toBe(true);
      expect(r.reply.length).toBeGreaterThan(40);
      expect(r.reply).not.toMatch(/sign in and I'll use your profile/); // i.e. not the fallback
    }
  });
  it("routes specific topics to the right answer", () => {
    expect(veeGuestAnswer("how much does it cost?").reply).toMatch(/KES 100.*M-Pesa|M-Pesa.*KES 100/);
    expect(veeGuestAnswer("any grants open now?").reply).toMatch(/Opportunities/);
    expect(veeGuestAnswer("google login fails on my phone").reply).toMatch(/in-app browser/);
  });
  it("asks guests to sign in for anything personal", () => {
    const r = veeGuestAnswer("Review my cap table for my Series A");
    expect(r.suggest_sign_in).toBe(true);
    expect(r.reply).toMatch(/sign in/i);
  });
});
