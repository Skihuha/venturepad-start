import { describe, expect, it } from "vitest";
import { markIndex, shareText, visible, type Marked } from "@/lib/company-marks";

const m = (slug: string, mark: Marked["mark"]): Marked => ({ slug, name: slug, mark, note: null, updated_at: "", country: null, one_liner: null, last_round: null });

describe("company marks", () => {
  it("not a fit hides the company from Home lists; other marks keep it", () => {
    const idx = markIndex([m("a", "not_fit"), m("b", "saved"), m("c", "pipeline")]);
    expect(visible([{ slug: "a" }, { slug: "b" }, { slug: "c" }, { slug: "d" }], idx).map((r) => r.slug)).toEqual(["b", "c", "d"]);
    expect(visible([{ slug: "a" }], markIndex(undefined))).toHaveLength(1);
  });
  it("share links are full URLs", () => {
    expect(shareText("Acme", "/market-intelligence/company?id=acme", "https://x.test")).toEqual({ title: "Acme on VenturePrep", url: "https://x.test/market-intelligence/company?id=acme" });
  });
});
