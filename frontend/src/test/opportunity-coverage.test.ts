import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));
import { coversCountry, coversRegion } from "@/lib/opportunities-cloud";

describe("opportunity country coverage", () => {
  it("matches the country, its region, pan-Africa and global listings", () => {
    expect(coversCountry({ countries: ["KE"] }, "KE", "EAST_AFRICA")).toBe(true);
    expect(coversCountry({ countries: ["EAST_AFRICA"] }, "KE", "EAST_AFRICA")).toBe(true);
    expect(coversCountry({ countries: ["AFRICA"] }, "KE", "EAST_AFRICA")).toBe(true);
    expect(coversCountry({ countries: ["GLOBAL"] }, "KE", "EAST_AFRICA")).toBe(true);
    expect(coversCountry({ countries: [] }, "KE", "EAST_AFRICA")).toBe(true);
  });
  it("excludes other countries and doesn't treat the US as African", () => {
    expect(coversCountry({ countries: ["NG"] }, "KE", "EAST_AFRICA")).toBe(false);
    expect(coversCountry({ countries: ["WEST_AFRICA"] }, "KE", "EAST_AFRICA")).toBe(false);
    expect(coversCountry({ countries: ["AFRICA"] }, "US", "NORTH_AMERICA")).toBe(false);
  });
});

describe("coversRegion (East Africa / anywhere in Africa filter)", () => {
  const regionOf = (iso: string) => ({ KE: "EAST_AFRICA", UG: "EAST_AFRICA", NG: "WEST_AFRICA", ZA: "SOUTHERN_AFRICA" } as Record<string, string>)[iso] ?? null;
  it("East Africa takes EA countries, the region, pan-Africa and global", () => {
    expect(coversRegion({ countries: ["KE"] }, "EAST_AFRICA", regionOf)).toBe(true);
    expect(coversRegion({ countries: ["NG", "UG"] }, "EAST_AFRICA", regionOf)).toBe(true);
    expect(coversRegion({ countries: ["EAST_AFRICA"] }, "EAST_AFRICA", regionOf)).toBe(true);
    expect(coversRegion({ countries: ["AFRICA"] }, "EAST_AFRICA", regionOf)).toBe(true);
    expect(coversRegion({ countries: ["GLOBAL"] }, "EAST_AFRICA", regionOf)).toBe(true);
    expect(coversRegion({ countries: [] }, "EAST_AFRICA", regionOf)).toBe(true);
    expect(coversRegion({ countries: ["NG"] }, "EAST_AFRICA", regionOf)).toBe(false);
    expect(coversRegion({ countries: ["SOUTHERN_AFRICA"] }, "EAST_AFRICA", regionOf)).toBe(false);
  });
  it("anywhere in Africa takes any African country or region", () => {
    expect(coversRegion({ countries: ["NG"] }, "AFRICA", regionOf)).toBe(true);
    expect(coversRegion({ countries: ["SOUTHERN_AFRICA"] }, "AFRICA", regionOf)).toBe(true);
    expect(coversRegion({ countries: ["US"] }, "AFRICA", regionOf)).toBe(false);
  });
});
