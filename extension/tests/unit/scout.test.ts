import { describe, expect, it } from "vitest";
import { bigEnough, box, inPolygon, pageKind, usd } from "../../src/content/scout-core";

describe("pageKind", () => {
  it("finds a funding call from its words", () => {
    expect(pageKind("https://example.org/call", "Call for applications 2027", "Apply now. Eligibility: startups in Africa. Deadline 30 March. Grant of $50k.")).toBe("funding");
  });
  it("finds an investor's site", () => {
    expect(pageKind("https://fund.vc/", "Acme Ventures", "We invest in pre-seed and Series A founders. Our portfolio. Ticket size $250k to $2M. Pitch us.")).toBe("investor");
  });
  it("knows LinkedIn people and companies, and nothing else there", () => {
    expect(pageKind("https://www.linkedin.com/in/someone/", "", "")).toBe("linkedin_person");
    expect(pageKind("https://www.linkedin.com/company/acme-ventures/", "", "")).toBe("linkedin_company");
    expect(pageKind("https://www.linkedin.com/feed/", "", "apply deadline grant eligibility")).toBeNull();
  });
  it("stays away from search, mail and ordinary pages", () => {
    expect(pageKind("https://www.google.com/search?q=grant", "grant", "apply deadline eligibility grant accelerator")).toBeNull();
    expect(pageKind("https://news.example.com/story", "Weather", "Rain today in Nairobi.")).toBeNull();
    expect(pageKind("chrome://extensions", "", "")).toBeNull();
    expect(pageKind("not a url", "", "")).toBeNull();
  });
});

describe("circle geometry", () => {
  const sq = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }, { x: 0, y: 50 }, { x: 0, y: 10 }];
  it("tests points inside and outside", () => {
    expect(inPolygon({ x: 50, y: 50 }, sq)).toBe(true);
    expect(inPolygon({ x: 150, y: 50 }, sq)).toBe(false);
  });
  it("boxes the shape and ignores scribbles", () => {
    expect(box(sq)).toEqual({ left: 0, top: 0, right: 100, bottom: 100 });
    expect(bigEnough(sq)).toBe(true);
    expect(bigEnough([{ x: 0, y: 0 }, { x: 2, y: 2 }])).toBe(false);
  });
  it("formats dollars", () => {
    expect(usd(2_500_000)).toBe("$2.5M");
    expect(usd(250_000)).toBe("$250k");
  });
});
