import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fitChips, gapLine, thesisLine, type Fit } from "@/lib/investor-fits";
import { THESIS_WORDS } from "@/lib/investor-home";

const fit = (why: string): Fit => ({ score: 5, sector: "Fintech", place: "KE", stage: "Seed", stage_estimated: false, no_lead: true, share: 25, small: false, why });

describe("thesis fits", () => {
  it("reasons become chips; no lead named is flagged", () => {
    expect(fitChips(fit("Fintech · Kenya · Seed · no lead named"))).toEqual([
      { text: "Fintech", flag: false }, { text: "Kenya", flag: false }, { text: "Seed", flag: false }, { text: "no lead named", flag: true },
    ]);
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
