import { describe, expect, it } from "vitest";
import { AFRICA_TILES } from "@/components/market-intel/AfricaTileMap";

const AFRICAN_ISO2 = ("DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML " +
  "MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW").split(" ");

describe("Africa tile map layout", () => {
  it("has exactly one tile per African country", () => {
    const codes = AFRICA_TILES.map(([iso]) => iso);
    expect(new Set(codes).size).toBe(codes.length);
    expect([...codes].sort()).toEqual([...AFRICAN_ISO2].sort());
  });
  it("never puts two tiles in the same cell", () => {
    const cells = AFRICA_TILES.map(([, c, r]) => `${c},${r}`);
    expect(new Set(cells).size).toBe(cells.length);
  });
});
