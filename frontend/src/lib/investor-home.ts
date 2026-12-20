// ── Investor Home: the investor's thesis as Market filters ───────────────────
// The thesis is saved with sign-up's words (lib/signup-options.ts: "Agtech", "Seed",
// "East Africa", "Kenya"); the Market filters use the deals' words ("Agritech", stage names,
// region keys, ISO country codes). A thesis value with no match (Hardware / IoT, Global) is
// left out, never guessed. Home lets the investor switch between their sectors and places.
import type { Filters } from "@/lib/market-explorer";
import { THESIS_STAGES, THESIS_STAGE_DEALS } from "@/lib/thesis-options";

const SECTOR: Record<string, string | null> = {
  Agtech: "Agritech", "Climate/Cleantech": "Climate & Energy", "SaaS / B2B": "Enterprise & SaaS",
  "Media & Entertainment": "Media", "Hardware / IoT": null, "Social Enterprise": null, Other: null,
};
const STAGE: Record<string, string[]> = {
  idea: ["Pre-Seed"], mvp: ["Pre-Seed"], seed: ["Seed", "Pre-Series A"],
  series_a: ["Series A", "Pre-Series B", "Series B", "Pre-Series C", "Series C", "Series D+", "Growth"],
};
const STAGE_LABEL: Record<string, string> = { "Idea Stage": "idea", MVP: "mvp", Seed: "seed", "Series A+": "series_a" };
const PLACE: Record<string, string | null> = {
  "East Africa": "EAST_AFRICA", "West Africa": "WEST_AFRICA", "Southern Africa": "SOUTHERN_AFRICA", "North Africa": "NORTH_AFRICA",
  "Central Africa": "CENTRAL_AFRICA", "Pan-Africa": null, "Global / Diaspora": null, "Other Africa": null,
  Nigeria: "NG", Kenya: "KE", Ghana: "GH", "South Africa": "ZA", Ethiopia: "ET", Uganda: "UG", Tanzania: "TZ", Rwanda: "RW",
  Senegal: "SN", Egypt: "EG", Morocco: "MA", "Côte d'Ivoire": "CI", Cameroon: "CM", Zimbabwe: "ZW", Mozambique: "MZ", Zambia: "ZM",
};

/** The word lists, for the test that keeps thesis_terms (SQL) equal to them. */
export const THESIS_WORDS = { SECTOR, STAGE, STAGE_LABEL, PLACE };

export interface Option { label: string; value: string }
export interface ThesisSpace { sectors: Option[]; places: Option[]; stages: string[]; stageLabels: string[] }

export function thesisSpace(t: { target_sectors?: string[] | null; target_stages?: string[] | null; target_geographies?: string[] | null; thesis_stages?: string[] | null } | null | undefined): ThesisSpace {
  const uniq = (xs: Option[]) => xs.filter((x, i) => xs.findIndex((y) => y.value === x.value) === i);
  const sectors = uniq((t?.target_sectors ?? []).flatMap((s) => {
    const v = s in SECTOR ? SECTOR[s] : s;
    return v ? [{ label: s, value: v }] : [];
  }));
  const places = uniq((t?.target_geographies ?? []).flatMap((g) => (PLACE[g] ? [{ label: g, value: PLACE[g]! }] : [])));
  // Precise stages (thesis v2) win over the four sign-up stages.
  const precise = THESIS_STAGES.filter((s) => t?.thesis_stages?.includes(s.value));
  if (precise.length) {
    return { sectors, places, stages: [...new Set(precise.flatMap((s) => THESIS_STAGE_DEALS[s.value]))], stageLabels: precise.map((s) => s.label) };
  }
  const keys = (t?.target_stages ?? []).map((s) => STAGE_LABEL[s] ?? s).filter((k) => STAGE[k]);
  const stages = [...new Set(keys.flatMap((k) => STAGE[k]))];
  const labels: Record<string, string> = { idea: "Idea", mvp: "MVP", seed: "Seed", series_a: "Series A+" };
  return { sectors, places, stages, stageLabels: [...new Set(keys.map((k) => labels[k]))] };
}

/** The filters Home uses: the picked sector and place, and every thesis stage. */
export function homeFilters(space: ThesisSpace, sector: string | null, place: string | null): Filters {
  const f: Filters = {};
  if (sector) f.sector = sector;
  if (place) f.country = place;
  if (space.stages.length) f.stage = space.stages;
  return f;
}
