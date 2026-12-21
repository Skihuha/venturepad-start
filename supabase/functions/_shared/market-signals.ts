// ── Market Signals by role ────────────────────────────────────────────────────
// Pure calculations behind the Market Signals tab (MarketSignalsByRole.tsx).
// Input is the list of published deals we track; nothing here is invented: every
// number is counted from those deals, and a figure built from too few deals is
// left out (MIN_SAMPLE) rather than shown as if it were reliable.
// Served by cloud-routes `/market-intel/role-signals` (market-intel-cloud.ts).

export interface SignalDeal {
  company_id: string;
  stage: string | null;
  instrument: string | null;
  amount_usd: number | null;
  date_announced: string | null; // YYYY-MM-DD
  sectors: string[];
  countries: string[];            // ISO2
  investors: { id: string; slug: string | null; name: string }[];
}

export interface SignalProfile {
  sector?: string | null;
  country?: string | null; // ISO2
  stage?: string | null;
}

/** Fewer deals than this and we don't show a median, range or time-between-rounds. */
export const MIN_SAMPLE = 3;

const DAY = 86_400_000;
const STAGE_ORDER = ["Pre-Seed", "Seed", "Pre-Series A", "Series A", "Series B", "Series C", "Growth"];

const norm = (s: string) => s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();

/** Loose sector match: "Climate & energy" ~ "Climate & Energy", "Fintech" ~ "fintech". */
export function sectorMatches(tag: string, wanted: string | null | undefined): boolean {
  if (!wanted) return true;
  const a = norm(tag), b = norm(wanted);
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a) || a.split(" ")[0] === b.split(" ")[0];
}

/** Five buckets for the advisor stage mix, so the chart stays readable. */
export const STAGE_BUCKETS = ["Pre-Seed & Seed", "Series A", "Series B and later", "Debt, grants & other", "Undisclosed"] as const;
export function stageBucket(stage: string | null | undefined): (typeof STAGE_BUCKETS)[number] {
  const st = canonicalStage(stage);
  if (!st || /undisclosed|unknown/i.test(st)) return "Undisclosed";
  if (st === "Pre-Seed" || st === "Seed") return "Pre-Seed & Seed";
  if (st === "Pre-Series A" || st === "Series A") return "Series A";
  if (/^Series [B-Z]$/.test(st) || st === "Growth" || /ipo|pre-ipo|late/i.test(st)) return "Series B and later";
  return "Debt, grants & other";
}

/** Canonical stage name for grouping ("seed round" → "Seed"). Unknown stages pass through. */
export function canonicalStage(stage: string | null | undefined): string | null {
  if (!stage) return null;
  const s = norm(stage);
  if (s.startsWith("pre seed")) return "Pre-Seed";
  if (s.startsWith("pre series a")) return "Pre-Series A";
  if (s.startsWith("seed")) return "Seed";
  const m = s.match(/^series ([a-z])/);
  if (m) return `Series ${m[1].toUpperCase()}`;
  if (s.startsWith("growth") || s.startsWith("late")) return "Growth";
  return stage.trim();
}

function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return Math.round(sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo));
}

function ts(d: SignalDeal): number | null {
  if (!d.date_announced) return null;
  const t = Date.parse(d.date_announced);
  return Number.isFinite(t) ? t : null;
}

function within(d: SignalDeal, now: number, fromDaysAgo: number, toDaysAgo: number): boolean {
  const t = ts(d);
  return t != null && t <= now - toDaysAgo * DAY && t > now - fromDaysAgo * DAY;
}

const sum = (ds: SignalDeal[]) => ds.reduce((a, d) => a + (Number(d.amount_usd) || 0), 0);

function pctChange(now: number, before: number): number | null {
  if (!before) return null;
  return Math.round(((now - before) / before) * 100);
}

function quarterKey(t: number): string {
  const d = new Date(t);
  return `${d.getUTCFullYear()}-Q${Math.floor(d.getUTCMonth() / 3) + 1}`;
}

function lastQuarters(now: number, n: number): string[] {
  const d = new Date(now);
  let y = d.getUTCFullYear(), q = Math.floor(d.getUTCMonth() / 3);
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    out.unshift(`${y}-Q${q + 1}`);
    q -= 1;
    if (q < 0) { q = 3; y -= 1; }
  }
  return out;
}

function halfKey(t: number): string {
  const d = new Date(t);
  return `${d.getUTCFullYear()}-H${d.getUTCMonth() < 6 ? 1 : 2}`;
}

// ── Output shapes ─────────────────────────────────────────────────────────────
export interface PeriodCompare { deals: number; amount_usd: number; prev_deals: number; prev_amount_usd: number; deals_change_pct: number | null; amount_change_pct: number | null }
export interface RoundSize { stage: string; deals: number; median_usd: number; p25_usd: number; p75_usd: number }
export interface ActiveInvestor { id: string; slug: string | null; name: string; deals: number }
export interface SectorMove { sector: string; deals: number; prev_deals: number; change_pct: number | null }
export interface RoundGap { from: string; to: string; companies: number; median_months: number }
export interface StageMix { sector: string; total: number; stages: { stage: string; share_pct: number; deals: number }[] }
export interface InstrumentPeriod { period: string; total: number; instruments: { instrument: string; deals: number }[] }
export interface QuietArea { name: string; deals_12m: number; deals_before: number }
export interface CoInvestPair { a: { id: string; slug: string | null; name: string }; b: { id: string; slug: string | null; name: string }; deals: number }
export interface SectorMomentum { sector: string; quarters: { quarter: string; deals: number; amount_usd: number }[]; change_pct: number | null }

export interface RoleSignals {
  generated_at: string;
  deals_considered: number;
  scope: { sector: string | null; country: string | null; stage: string | null; widened: boolean };
  founder: {
    your_market: PeriodCompare;
    round_sizes: RoundSize[];
    active_investors: ActiveInvestor[];
    heating: SectorMove[];
    cooling: SectorMove[];
    round_gaps: RoundGap[];
  };
  advisor: {
    stage_mix: StageMix[];
    instrument_trend: InstrumentPeriod[];
    quiet_sectors: QuietArea[];
    quiet_countries: QuietArea[];
  };
  investor: {
    co_investors: CoInvestPair[];
    momentum: SectorMomentum[];
    round_sizes_all: RoundSize[];
  };
}

function roundSizes(deals: SignalDeal[]): RoundSize[] {
  const by = new Map<string, number[]>();
  for (const d of deals) {
    const st = canonicalStage(d.stage);
    const amt = Number(d.amount_usd) || 0;
    // Equity stages only: "Undisclosed", debt and grants would blur the ranges.
    if (!st || !amt || !STAGE_ORDER.includes(st)) continue;
    by.set(st, [...(by.get(st) ?? []), amt]);
  }
  return [...by.entries()]
    .filter(([, v]) => v.length >= MIN_SAMPLE)
    .map(([stage, v]) => {
      const s = [...v].sort((a, b) => a - b);
      return { stage, deals: s.length, median_usd: quantile(s, 0.5), p25_usd: quantile(s, 0.25), p75_usd: quantile(s, 0.75) };
    })
    .sort((a, b) => stageRank(a.stage) - stageRank(b.stage));
}

function stageRank(s: string): number {
  const i = STAGE_ORDER.indexOf(s);
  return i === -1 ? 99 : i;
}

/** The founder's slice of the market; widened (country dropped, then sector) if it's empty. */
function scopeDeals(deals: SignalDeal[], p: SignalProfile) {
  const inSector = (d: SignalDeal) => !p.sector || d.sectors.some((s) => sectorMatches(s, p.sector));
  const inCountry = (d: SignalDeal) => !p.country || d.countries.includes(p.country);
  const exact = deals.filter((d) => inSector(d) && inCountry(d));
  if (exact.length || (!p.sector && !p.country)) return { deals: exact, sector: p.sector || null, country: p.country || null, widened: false };
  const sectorOnly = deals.filter(inSector);
  if (sectorOnly.length) return { deals: sectorOnly, sector: p.sector || null, country: null, widened: true };
  return { deals, sector: null, country: null, widened: true };
}

export function computeRoleSignals(all: SignalDeal[], profile: SignalProfile = {}, nowMs = Date.now()): RoleSignals {
  const deals = all.filter((d) => ts(d) != null);
  const scope = scopeDeals(deals, profile);
  const mine = scope.deals;

  // ── Founder ──
  const cur = mine.filter((d) => within(d, nowMs, 365, 0));
  const prev = mine.filter((d) => within(d, nowMs, 730, 365));
  const your_market: PeriodCompare = {
    deals: cur.length, amount_usd: sum(cur), prev_deals: prev.length, prev_amount_usd: sum(prev),
    deals_change_pct: pctChange(cur.length, prev.length), amount_change_pct: pctChange(sum(cur), sum(prev)),
  };

  // Round sizes for my sector (all countries: country slices are usually too thin).
  const sectorDeals = profile.sector ? deals.filter((d) => d.sectors.some((s) => sectorMatches(s, profile.sector))) : deals;
  const round_sizes = roundSizes(sectorDeals.filter((d) => within(d, nowMs, 365 * 3, 0)));

  const invCount = new Map<string, ActiveInvestor>();
  for (const d of mine.filter((x) => within(x, nowMs, 183, 0))) {
    for (const i of d.investors) {
      const row = invCount.get(i.id) ?? { id: i.id, slug: i.slug, name: i.name, deals: 0 };
      row.deals += 1;
      invCount.set(i.id, row);
    }
  }
  const active_investors = [...invCount.values()].sort((a, b) => b.deals - a.deals || a.name.localeCompare(b.name)).slice(0, 8);

  const moves = new Map<string, SectorMove>();
  for (const d of deals) {
    const recent = within(d, nowMs, 183, 0), before = within(d, nowMs, 366, 183);
    if (!recent && !before) continue;
    for (const s of d.sectors) {
      const row = moves.get(s) ?? { sector: s, deals: 0, prev_deals: 0, change_pct: null };
      if (recent) row.deals += 1; else row.prev_deals += 1;
      moves.set(s, row);
    }
  }
  const moveList = [...moves.values()]
    .filter((m) => m.deals + m.prev_deals >= MIN_SAMPLE)
    .map((m) => ({ ...m, change_pct: pctChange(m.deals, m.prev_deals) }));
  const heating = moveList.filter((m) => m.deals > m.prev_deals)
    .sort((a, b) => (b.deals - b.prev_deals) - (a.deals - a.prev_deals)).slice(0, 5);
  const cooling = moveList.filter((m) => m.deals < m.prev_deals)
    .sort((a, b) => (a.deals - a.prev_deals) - (b.deals - b.prev_deals)).slice(0, 5);

  // Time between rounds: consecutive dated rounds of the same company.
  const byCompany = new Map<string, SignalDeal[]>();
  for (const d of deals) byCompany.set(d.company_id, [...(byCompany.get(d.company_id) ?? []), d]);
  const gaps = new Map<string, number[]>();
  for (const rows of byCompany.values()) {
    const sorted = rows.filter((r) => canonicalStage(r.stage) && STAGE_ORDER.includes(canonicalStage(r.stage)!))
      .sort((a, b) => ts(a)! - ts(b)!);
    for (let i = 1; i < sorted.length; i++) {
      const from = canonicalStage(sorted[i - 1].stage)!, to = canonicalStage(sorted[i].stage)!;
      if (stageRank(to) <= stageRank(from)) continue;
      const key = `${from}→${to}`;
      gaps.set(key, [...(gaps.get(key) ?? []), (ts(sorted[i])! - ts(sorted[i - 1])!) / (30.44 * DAY)]);
    }
  }
  const round_gaps: RoundGap[] = [...gaps.entries()]
    .filter(([, v]) => v.length >= MIN_SAMPLE)
    .map(([k, v]) => {
      const [from, to] = k.split("→");
      const s = [...v].sort((a, b) => a - b);
      return { from, to, companies: s.length, median_months: Math.round(quantile(s.map((x) => x * 10), 0.5) / 10) };
    })
    .sort((a, b) => stageRank(a.from) - stageRank(b.from) || stageRank(a.to) - stageRank(b.to));

  // ── Advisor ──
  const last3y = deals.filter((d) => within(d, nowMs, 365 * 3, 0));
  const mixBy = new Map<string, Map<string, number>>();
  const sectorTotals = new Map<string, number>();
  for (const d of last3y) {
    const st = stageBucket(d.stage);
    for (const s of d.sectors) {
      const m = mixBy.get(s) ?? new Map<string, number>();
      m.set(st, (m.get(st) || 0) + 1);
      mixBy.set(s, m);
      sectorTotals.set(s, (sectorTotals.get(s) || 0) + 1);
    }
  }
  const stage_mix: StageMix[] = [...sectorTotals.entries()]
    .filter(([, n]) => n >= MIN_SAMPLE)
    .sort((a, b) => b[1] - a[1]).slice(0, 8)
    .map(([sector, total]) => ({
      sector, total,
      stages: [...(mixBy.get(sector) ?? new Map()).entries()]
        .map(([stage, n]) => ({ stage, deals: n, share_pct: Math.round((n / total) * 100) }))
        .sort((a, b) => STAGE_BUCKETS.indexOf(a.stage as any) - STAGE_BUCKETS.indexOf(b.stage as any)),
    }));

  const instBy = new Map<string, Map<string, number>>();
  for (const d of last3y) {
    const k = halfKey(ts(d)!);
    const m = instBy.get(k) ?? new Map<string, number>();
    const inst = (d.instrument || "Undisclosed").trim();
    const label = inst.toLowerCase() === "safe" ? "SAFE" : inst.charAt(0).toUpperCase() + inst.slice(1);
    m.set(label, (m.get(label) || 0) + 1);
    instBy.set(k, m);
  }
  const instrument_trend: InstrumentPeriod[] = [...instBy.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([period, m]) => ({
      period, total: [...m.values()].reduce((a, b) => a + b, 0),
      instruments: [...m.entries()].map(([instrument, n]) => ({ instrument, deals: n })).sort((a, b) => b.deals - a.deals),
    }));

  const quiet = (key: (d: SignalDeal) => string[]): QuietArea[] => {
    const rows = new Map<string, QuietArea>();
    for (const d of deals) {
      const recent = within(d, nowMs, 365, 0);
      for (const k of key(d)) {
        const r = rows.get(k) ?? { name: k, deals_12m: 0, deals_before: 0 };
        if (recent) r.deals_12m += 1; else r.deals_before += 1;
        rows.set(k, r);
      }
    }
    // Places that used to see deals but now see few: the gap an advisor can point at.
    return [...rows.values()]
      .filter((r) => r.deals_before >= MIN_SAMPLE && r.deals_12m <= Math.max(1, Math.floor(r.deals_before / 4)))
      .sort((a, b) => a.deals_12m - b.deals_12m || b.deals_before - a.deals_before)
      .slice(0, 6);
  };
  const quiet_sectors = quiet((d) => d.sectors);
  const quiet_countries = quiet((d) => d.countries);

  // ── Investor ──
  const pairs = new Map<string, CoInvestPair>();
  for (const d of deals.filter((x) => within(x, nowMs, 365 * 3, 0))) {
    const inv = [...new Map(d.investors.map((i) => [i.id, i])).values()].sort((a, b) => a.id.localeCompare(b.id));
    for (let i = 0; i < inv.length; i++) for (let j = i + 1; j < inv.length; j++) {
      const key = `${inv[i].id}|${inv[j].id}`;
      const row = pairs.get(key) ?? { a: inv[i], b: inv[j], deals: 0 };
      row.deals += 1;
      pairs.set(key, row);
    }
  }
  const co_investors = [...pairs.values()].filter((p) => p.deals >= 2)
    .sort((a, b) => b.deals - a.deals || a.a.name.localeCompare(b.a.name)).slice(0, 10);

  const quarters = lastQuarters(nowMs, 4);
  const qBy = new Map<string, Map<string, { deals: number; amount_usd: number }>>();
  for (const d of deals) {
    const q = quarterKey(ts(d)!);
    if (!quarters.includes(q)) continue;
    for (const s of d.sectors) {
      const m = qBy.get(s) ?? new Map();
      const r = m.get(q) ?? { deals: 0, amount_usd: 0 };
      r.deals += 1; r.amount_usd += Number(d.amount_usd) || 0;
      m.set(q, r);
      qBy.set(s, m);
    }
  }
  const momentum: SectorMomentum[] = [...qBy.entries()]
    .map(([sector, m]) => {
      const qs = quarters.map((quarter) => ({ quarter, ...(m.get(quarter) ?? { deals: 0, amount_usd: 0 }) }));
      const firstHalf = qs[0].deals + qs[1].deals, secondHalf = qs[2].deals + qs[3].deals;
      return { sector, quarters: qs, change_pct: pctChange(secondHalf, firstHalf), total: firstHalf + secondHalf };
    })
    .filter((r) => r.total >= MIN_SAMPLE)
    .sort((a, b) => b.total - a.total).slice(0, 8)
    .map(({ total: _t, ...r }) => r);

  return {
    generated_at: new Date(nowMs).toISOString(),
    deals_considered: deals.length,
    scope: { sector: scope.sector, country: scope.country, stage: profile.stage || null, widened: scope.widened },
    founder: { your_market, round_sizes, active_investors, heating, cooling, round_gaps },
    advisor: { stage_mix, instrument_trend, quiet_sectors, quiet_countries },
    investor: { co_investors, momentum, round_sizes_all: roundSizes(last3y) },
  };
}

/** Short human line for a percentage change ("up 40%", "down 12%", "flat", "none before"). */
export function describeChange(pct: number | null, prevCount = 1): string {
  if (pct == null) return prevCount === 0 ? "none before" : "—";
  if (pct === 0) return "flat";
  return pct > 0 ? `up ${pct}%` : `down ${Math.abs(pct)}%`;
}
