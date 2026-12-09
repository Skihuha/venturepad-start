// ── Deal flow: opted-in founders ranked against an investor's thesis ─────────
// Pure functions (tested in dealflow-core_test.ts). Founders are anonymous here:
// only structured facts and server-owned scores, never names, quotes or links.
import { regionOf, sectorTerms, toCountryCode } from "./investor-match.ts";

export interface Thesis {
  sectors: string[]; stages: string[]; geographies: string[];
  check_min: number | null; check_max: number | null;
}

export interface FounderCard {
  key: string;                    // founder_profiles.id (opaque to the investor)
  sector: string | null; sub_vertical: string | null; stage: string | null; country: string | null;
  business_model: string | null; revenue: string | null; raise_usd: number | null;
  readiness: number | null;       // compute_readiness (DNA 20 + deck 40 + sim 40)
  dna_score: number | null;       // Founder DNA stage checklist score
  deck_health: number | null;     // latest Deck Doctor health
  sim_best: number | null;        // best Investor Simulator score
  proof: string[];                // checklist items ticked "yes" (labels only)
  active_at: string | null;
}

export interface Ranked { card: FounderCard; score: number; reasons: string[] }

/** Sign-up stage words → idea | mvp | seed | series_a. */
export function normStage(raw: string | null | undefined): string {
  const s = String(raw ?? "").toLowerCase();
  if (/series|growth|scale/.test(s)) return "series_a";
  if (/seed/.test(s) && !/pre/.test(s)) return "seed";
  if (/mvp|prototype|pre[- ]?seed/.test(s)) return "mvp";
  if (/idea|concept/.test(s)) return "idea";
  return s;
}
const STAGE_LABEL: Record<string, string> = { idea: "Idea", mvp: "MVP", seed: "Seed", series_a: "Series A+" };
export const stageLabel = (s: string | null) => STAGE_LABEL[normStage(s)] ?? (s || "Not stated");

const REGION_NAME: Record<string, string> = { "east africa": "EAST_AFRICA", "west africa": "WEST_AFRICA", "southern africa": "SOUTHERN_AFRICA", "north africa": "NORTH_AFRICA" };
/** Does a thesis geography (a country name or region) cover this country? */
export function geoCovers(geo: string, country: string | null): boolean {
  const g = geo.toLowerCase().trim();
  if (/pan[- ]?africa|global|diaspora|anywhere|africa$/.test(g) && !REGION_NAME[g]) return true;
  const code = toCountryCode(country);
  if (!code) return false;
  if (REGION_NAME[g]) return regionOf(code)[0] === REGION_NAME[g];
  return toCountryCode(geo) === code;
}

function sectorFits(thesis: string[], card: FounderCard): boolean {
  const mine = `${card.sector ?? ""} ${card.sub_vertical ?? ""}`.toLowerCase();
  if (!mine.trim()) return false;
  return thesis.some((t) => {
    const tl = t.toLowerCase();
    if (tl === (card.sector ?? "").toLowerCase()) return true;
    return sectorTerms(t).some((term) => term.length >= 3 && mine.includes(term.trim()));
  });
}

const usd = (n: number) => n >= 1e6 ? `US$${+(n / 1e6).toFixed(1)}M` : `US$${Math.round(n / 1e3)}k`;

export function rankFounder(t: Thesis, c: FounderCard): Ranked | null {
  const reasons: string[] = [];
  let score = 0;
  if (t.sectors.length) {
    if (!sectorFits(t.sectors, c)) return null;      // sector is the one hard filter
    score += 35; reasons.push(`${c.sector}${c.sub_vertical ? ` · ${c.sub_vertical}` : ""} — in your thesis`);
  }
  const st = normStage(c.stage);
  if (t.stages.length) {
    if (t.stages.map(normStage).includes(st)) { score += 20; reasons.push(`${stageLabel(st)} — a stage you invest at`); }
    else score -= 10;
  }
  if (t.geographies.length) {
    if (t.geographies.some((g) => geoCovers(g, c.country))) { score += 20; reasons.push(`Based in ${c.country}`); }
    else score -= 10;
  }
  if (c.raise_usd && (t.check_min || t.check_max)) {
    const lo = t.check_min ?? 0, hi = t.check_max ?? Infinity;
    if (c.raise_usd >= lo && c.raise_usd <= hi * 5) { score += 10; reasons.push(`Raising ${usd(c.raise_usd)} — your cheque fits`); }
  }
  // Evidence they've done the work (server-owned scores).
  const r = c.readiness ?? 0;
  score += Math.round(Math.min(r, 100) * 0.15);
  if (c.dna_score !== null && c.dna_score >= 60) reasons.push(`Founder DNA: ${c.dna_score}/100 on the ${stageLabel(st)} checklist`);
  if (c.deck_health !== null && c.deck_health >= 60) reasons.push(`Deck reviewed: ${c.deck_health}/100`);
  if (c.sim_best !== null && c.sim_best >= 60) reasons.push(`Practised investor meetings: best ${c.sim_best}/100`);
  return { card: c, score: Math.max(0, Math.min(100, score)), reasons };
}

export function rankFounders(t: Thesis, cards: FounderCard[]): Ranked[] {
  return cards.map((c) => rankFounder(t, c)).filter((x): x is Ranked => !!x)
    .sort((a, b) => b.score - a.score || String(b.card.active_at ?? "").localeCompare(String(a.card.active_at ?? "")));
}

export const INTROS_PER_WEEK = 20;

const FREE_MAIL = /@(gmail|yahoo|outlook|hotmail|icloud|aol|proton(mail)?|live|msn|ymail|gmx|zoho)\./i;
/** A fund claim is approved straight away when the person's email is on the fund's own domain. */
export function domainMatches(email: string, website: string | null, domain: string | null): boolean {
  if (!email || FREE_MAIL.test(email)) return false;
  const mail = email.split("@")[1]?.toLowerCase() ?? "";
  const hosts = [domain, website].filter(Boolean).map((u) => {
    try { return new URL(/^https?:\/\//i.test(String(u)) ? String(u) : `https://${u}`).host.replace(/^www\./, "").toLowerCase(); } catch { return ""; }
  }).filter(Boolean);
  return hosts.some((h) => mail === h || mail.endsWith(`.${h}`));
}
