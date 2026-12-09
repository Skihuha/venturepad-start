import { beforeEach, describe, expect, it } from "vitest";
import { DNA_DRAFT_KEY, loadDraft, QUESTIONS } from "@/lib/founder-dna";

describe("Founder DNA draft from before the team and money questions", () => {
  beforeEach(() => localStorage.clear());

  it("keeps the answers and resumes at the first unanswered question", () => {
    const taps = { saturday: "a", unpaid: "b", launch: "c", offer: "a", savings: "b", cac: "a" };
    localStorage.setItem("vp-dna-draft-v2", JSON.stringify({ stage: "idea", tone: "roast", step: 8, taps, texts: { what: "We sell recycled plastic to builders in Nairobi.", paid: "Mama Wanjiku said she would buy." }, followups: {} }));
    const d = loadDraft();
    expect(d.taps).toEqual(taps);
    expect(QUESTIONS[d.step].id).toBe("money");
    expect(localStorage.getItem("vp-dna-draft-v2")).toBeNull();
    expect(JSON.parse(localStorage.getItem(DNA_DRAFT_KEY)!).step).toBe(d.step);
  });

  it("an old draft that hadn't started stays at the start", () => {
    localStorage.setItem("vp-dna-draft-v2", JSON.stringify({ stage: "mvp", step: 0 }));
    expect(loadDraft().step).toBe(0);
  });
});
