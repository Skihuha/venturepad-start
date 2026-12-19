import { beforeEach, describe, expect, it } from "vitest";
import { linkLive, pdfName, rememberSharedReview, takeSharedReview } from "@/lib/report-links";

describe("coming back to a shared review after sign-up", () => {
  beforeEach(() => localStorage.clear());
  it("returns to the review once, with the download started", () => {
    rememberSharedReview("abcdefghijklmnopqrstuvwxyz012345");
    expect(takeSharedReview()).toBe("/r/abcdefghijklmnopqrstuvwxyz012345?download=1");
    expect(takeSharedReview()).toBeNull();
  });
  it("ignores bad tokens and old visits", () => {
    rememberSharedReview("../../evil");
    expect(takeSharedReview()).toBeNull();
    localStorage.setItem("vp-shared-review", JSON.stringify({ token: "abcdefghijklmnopqrstuvwxyz012345", at: Date.now() - 2 * 86_400_000 }));
    expect(takeSharedReview()).toBeNull();
  });
});

describe("share links", () => {
  it("are live until they expire or are switched off", () => {
    const now = Date.parse("2026-12-19T00:00:00Z");
    expect(linkLive({ expires_at: "2027-01-01T00:00:00Z", revoked_at: null }, now)).toBe(true);
    expect(linkLive({ expires_at: "2026-12-01T00:00:00Z", revoked_at: null }, now)).toBe(false);
    expect(linkLive({ expires_at: "2027-01-01T00:00:00Z", revoked_at: "2026-12-18T00:00:00Z" }, now)).toBe(false);
  });
  it("name the PDF after the deck", () => {
    expect(pdfName("Shamba / v2")).toBe("Shamba-v2-deck-review.pdf");
    expect(pdfName("")).toBe("deck-deck-review.pdf");
  });
});
