import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/vault-processing", () => ({ loadPdfJs: vi.fn() }));
vi.mock("@/lib/vault-api", () => ({ listPages: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));

import { docxText, fileText, xmlToText, DocTextError } from "@/lib/doc-text";
import { dealLine, formatTerm, summaryHtml } from "@/lib/deal-summary";
import { EMPTY_TERMS, type DealTerms } from "@/lib/deal-math";

// A real (deflated) .docx-shaped zip with two paragraphs, made with Python's zipfile.
const DOCX = "UEsDBBQAAAAIAO5Khl3HHBc8CgAAAAgAAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbLMJqSxILda3AwBQSwMEFAAAAAgA7kqGXe73Y2VnAAAArgAAABEAAAB3b3JkL2RvY3VtZW50LnhtbLMpt0rJTy7NTc0rsbMpt0rKT6kE0QUgoghElNh55pWlFpeAVFgpqJgaGOgYGBgoqCXmFlgrJCoYGagqpGQWJ+eX5pXY6IOUg8giMFmAbpJzYgFUDZBITNKHiKqY+mLRqQ9zjD6SCwFQSwECFAMUAAAACADuSoZdxxwXPAoAAAAIAAAAEwAAAAAAAAAAAAAAgAEAAAAAW0NvbnRlbnRfVHlwZXNdLnhtbFBLAQIUAxQAAAAIAO5Khl3u92NlZwAAAK4AAAARAAAAAAAAAAAAAACAATsAAAB3b3JkL2RvY3VtZW50LnhtbFBLBQYAAAAAAgACAIAAAADRAAAAAAA=";
const T = (t: Partial<DealTerms>): DealTerms => ({ ...EMPTY_TERMS, ...t });

describe("document text", () => {
  it("reads a .docx without a library", async () => {
    const text = await docxText(new Blob([Buffer.from(DOCX, "base64")]));
    expect(text).toBe("Investment: $500,000 & a 20% discount\nCap $5M");
  });
  it("rejects files that aren't Word documents", async () => {
    await expect(docxText(new Blob(["hello"]))).rejects.toBeInstanceOf(DocTextError);
    await expect(fileText(new File(["x"], "terms.doc"))).rejects.toThrow(/\.docx or PDF/);
    await expect(fileText(new File(["x"], "terms.png", { type: "image/png" }))).rejects.toThrow(/PDF/);
  });
  it("reads text files", async () => {
    expect(await fileText(new File(["A  b\n\n\n\nc"], "t.txt", { type: "text/plain" }))).toBe("A b\n\nc");
  });
  it("word xml", () => expect(xmlToText("<w:p><w:t>a &lt;b&gt;</w:t></w:p><w:p><w:t>c</w:t></w:p>")).toBe("a <b>\nc"));
});

describe("deal summary", () => {
  it("one line", () => {
    expect(dealLine(T({ amount: 250_000, valuation_cap: 2_500_000, discount_pct: 20, mfn: true }))).toBe("$250k SAFE · $2.5M post-money cap · 20% discount · MFN");
    expect(dealLine(T({ instrument: "equity", amount: 1_000_000, pre_money: 4_000_000, liq_pref_multiple: 1 }))).toBe("$1M Equity (priced round) · $4M pre-money · 1x non-participating preference");
  });
  it("formats terms", () => {
    expect(formatTerm("valuation_cap", 5_000_000, "KES")).toBe("KSh 5M");
    expect(formatTerm("mfn", false)).toBe("No");
    expect(formatTerm("anti_dilution", "full_ratchet")).toBe("Full ratchet");
    expect(formatTerm("discount_pct", null)).toBe("—");
  });
  it("printable page escapes what the founder typed and shows the numbers", () => {
    const html = summaryHtml({ title: "<script>x</script>", investor: "A&B Capital", terms: T({ instrument: "equity", amount: 1_000_000, pre_money: 4_000_000 }), cap: { founders: 100, investors: 0, pool: 0 }, exits: [10_000_000] });
    expect(html).not.toContain("<script>x");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("A&amp;B Capital");
    expect(html).toContain("80.0%"); // founders after a $1M on $4M pre
    expect(html).toContain("$8M"); // founders' share of a $10M sale
    expect(html).toMatch(/not legal or financial advice/);
  });
});
