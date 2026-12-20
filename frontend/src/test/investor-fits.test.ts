import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fitChips, gapLine, kindSections, thesisLine, type Fit } from "@/lib/investor-fits";
import { THESIS_WORDS, thesisSpace } from "@/lib/investor-home";
import { INVESTOR_TYPES, THESIS_STAGE_DEALS, investorKind, keywordList, stagesFromSignup } from "@/lib/thesis-options";

const fit = (why: string): Fit => ({ score: 5, sector: "Fintech", place: "KE", stage: "Seed", stage_estimated: false, no_lead: true, share: 25, small: false, why });

describe("thesis fits", () => {
  it("reasons become chips; the missing lead is flagged", () => {
    expect(fitChips(fit("Fintech · Kenya · Seed · the article names no lead"))).toEqual([
      { text: "Fintech", flag: false }, { text: "Kenya", flag: false }, { text: "Seed", flag: false }, { text: "the article names no lead", flag: true },
    ]);
  });
  it("thesis_fit writes the flag text fitChips looks for", () => {
    expect(v2).toContain("'the article names no lead'");
  });
  it("each kind gets its sections", () => {
    expect(kindSections("angel").slice(0, 2)).toEqual(["early", "picks"]);
    expect(kindSections("cvc")[0]).toBe("strategic");
    expect(kindSections("dfi")).toContain("dfi");
    expect(kindSections(undefined)).toEqual(["rounds", "raised", "funds", "strategic"]);
  });

  // thesis_terms_of (SQL) maps precise stages and investor types as lib/thesis-options.ts does.
  const v2 = readFileSync(join(__dirname, "../../../supabase/migrations/20261231420000_thesis_v2.sql"), "utf8");
  it("precise stages map to the same deal stages in SQL", () => {
    for (const [key, stages] of Object.entries(THESIS_STAGE_DEALS)) expect(v2, key).toContain(`WHEN '${key}' THEN ARRAY[${stages.map((s) => `'${s}'`).join(", ")}]`);
  });
  it("investor types read the same in SQL and TS", () => {
    for (const t of INVESTOR_TYPES) {
      const k = t.replace(/[^a-zA-Z]/g, "").toLowerCase();
      expect(v2, t).toContain(`WHEN '${k}' THEN '${investorKind(t)}'`);
    }
  });
  it("sign-up stages become precise stages covering the same rounds", () => {
    expect(stagesFromSignup(["Series A+"])).toEqual(["series_a", "series_b", "series_c_plus", "growth"]);
    expect(stagesFromSignup(["Idea Stage", "MVP", "Seed"])).toEqual(["pre_seed", "seed"]);
    const deals = (keys: string[]) => [...new Set(keys.flatMap((k) => THESIS_STAGE_DEALS[k]))].sort();
    expect(deals(stagesFromSignup(["Series A+"]))).toEqual([...THESIS_WORDS.STAGE.series_a].sort());
  });
  it("Your market uses precise stages when set", () => {
    expect(thesisSpace({ target_stages: ["Series A+"], thesis_stages: ["series_a"] }).stages).toEqual(["Series A", "Pre-Series B"]);
    expect(thesisSpace({ target_stages: ["Series A+"] }).stages).toContain("Growth");
  });
  it("keywords: comma separated, distinct, at most 10", () => {
    expect(keywordList("Payments, cold chain,, payments, x")).toEqual(["payments", "cold chain"]);
    expect(keywordList(Array.from({ length: 12 }, (_, i) => `w${i}`).join(","))).toHaveLength(10);
  });
  it("time between rounds only when there is data", () => {
    expect(gapLine(null)).toBeNull();
    expect(gapLine({ pairs: 0, p25: null, median: null, p75: null })).toBeNull();
    expect(gapLine({ pairs: 133, p25: 9, median: 17, p75: 26 })).toBe("In our records, a company's next round came a median 17 months after the one before (middle half: 9–26 months), from 133 pairs of rounds.");
  });
  it("thesis line says All of Africa when no place is set", () => {
    expect(thesisLine({ sector_labels: ["Fintech"], stage_labels: ["Seed"], place_labels: [], cheque_min: null, cheque_max: null })).toBe("Fintech · Seed · All of Africa");
  });

  // thesis_terms (SQL) must read the thesis words the way lib/investor-home.ts does.
  const sql = readFileSync(join(__dirname, "../../../supabase/migrations/20261231390000_thesis_alerts.sql"), "utf8");
  it("every place word maps to the same code in SQL", () => {
    for (const [word, code] of Object.entries(THESIS_WORDS.PLACE)) {
      const inSql = sql.includes(`('${word.replace(/'/g, "''")}', '${code}')`);
      expect(inSql, word).toBe(code !== null);
    }
  });
  it("every stage word and stage maps the same in SQL", () => {
    for (const [label, key] of Object.entries(THESIS_WORDS.STAGE_LABEL)) expect(sql, label).toContain(`WHEN '${label}' THEN '${key}'`);
    for (const [key, stages] of Object.entries(THESIS_WORDS.STAGE)) expect(sql, key).toContain(`WHEN '${key}' THEN ARRAY[${stages.map((s) => `'${s}'`).join(", ")}]`);
  });
  it("sector words left out in TS are left out in SQL", () => {
    const skipped = Object.entries(THESIS_WORDS.SECTOR).filter(([, v]) => v === null).map(([k]) => k.toLowerCase().replace(/[^a-z]/g, ""));
    for (const k of skipped) expect(sql).toMatch(new RegExp(`WHEN k IN \\([^)]*'${k}'[^)]*\\) THEN NULL`));
  });
});
