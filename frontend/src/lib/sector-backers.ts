// ── "See who funds startups like mine" (homepage) ────────────────────────────
// Three real investors per sector from public_sector_backers(), the same for every
// visitor. After sign-up the founder lands on Investor Match, where theirs are.
import { supabase } from "@/lib/supabase";

export const BACKER_SECTORS = [
  { key: "fintech", label: "Fintech" }, { key: "health", label: "Health" }, { key: "agri", label: "Agriculture & food" },
  { key: "climate", label: "Climate & energy" }, { key: "logistics", label: "Logistics & mobility" }, { key: "education", label: "Education" },
  { key: "commerce", label: "E-commerce" }, { key: "software", label: "Software" },
] as const;
export type SectorKey = (typeof BACKER_SECTORS)[number]["key"];

export interface Backer {
  name: string; type: string; companies: string[] | null;
  latest: { company: string; month: string; url: string } | null;
}
export interface SectorBackers { sector: SectorKey; total: number; investors: Backer[] }

export async function loadSectorBackers(sector: SectorKey): Promise<SectorBackers> {
  const { data, error } = await supabase.rpc("public_sector_backers" as never, { _sector: sector } as never);
  if (error || !data) throw error ?? new Error("no data");
  return data as unknown as SectorBackers;
}

const TYPE: Record<string, string> = {
  vc: "Venture fund", cvc: "Corporate fund", accelerator: "Accelerator", angel_network: "Angel network", impact_fund: "Impact fund", family_office: "Family office",
};
export const backerType = (t: string) => TYPE[t] ?? "Investor";

/** "Djamo, Happy Pay and littlefish" */
export const nameList = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/** "2026-07" → "Jul 2026" */
export const roundWhen = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });

// ── After sign-up ────────────────────────────────────────────────────────────
const KEY = "vp-start-match";
export function rememberMatchStart() { try { localStorage.setItem(KEY, String(Date.now())); } catch { /* storage blocked */ } }
/** Where a new founder goes first if they signed up from the homepage's investors (once, within a day). */
export function takeMatchStart(): string | null {
  try {
    const at = Number(localStorage.getItem(KEY));
    localStorage.removeItem(KEY);
    return at && Date.now() - at < 86_400_000 ? "/investor-agent" : null;
  } catch { return null; }
}
