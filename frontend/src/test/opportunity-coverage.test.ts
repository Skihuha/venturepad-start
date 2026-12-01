import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));
import { coversCountry } from "@/lib/opportunities-cloud";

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
