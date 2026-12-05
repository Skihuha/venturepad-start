// ── What a data room should contain, by stage ────────────────────────────────
// Each slot is a named drop zone in the room builder ("Upload your cap table"),
// so founders upload against a need instead of into an empty bucket.
// African-market items (registry docs, tax clearance, licences, data protection)
// are included because local and international investors both ask for them.

export type RoomStage = "pre_seed" | "seed" | "series_a";

export interface ChecklistItem {
  key: string;
  label: string;
  folder: string;
  why: string;
  stages: RoomStage[];       // stages where it's expected
  critical?: boolean;        // investors usually won't proceed without it
}

export const ROOM_STAGES: { id: RoomStage; label: string }[] = [
  { id: "pre_seed", label: "Pre-seed" },
  { id: "seed", label: "Seed" },
  { id: "series_a", label: "Series A" },
];

export const FOLDERS = ["Pitch", "Company & Legal", "Financials", "Traction & Customers", "Team", "Product & Tech", "Market", "Other"];

const ALL: RoomStage[] = ["pre_seed", "seed", "series_a"];
const SEED_UP: RoomStage[] = ["seed", "series_a"];
const A: RoomStage[] = ["series_a"];

export const CHECKLIST: ChecklistItem[] = [
  { key: "pitch_deck", label: "Pitch deck (PDF)", folder: "Pitch", stages: ALL, critical: true,
    why: "The first thing every investor opens. PDF gives page-by-page analytics." },
  { key: "one_pager", label: "One-pager / executive summary", folder: "Pitch", stages: ALL,
    why: "Gets forwarded inside the fund; partners often read only this." },
  { key: "pitch_video", label: "Pitch or demo video (≤ 100 MB, or a Loom/YouTube link)", folder: "Pitch", stages: ALL,
    why: "Lets investors meet the founder before a call." },
  { key: "incorporation", label: "Certificate of incorporation (CAC, BRS, CIPC, ORC…)", folder: "Company & Legal", stages: ALL, critical: true,
    why: "Proves the company exists and who owns it." },
  { key: "cap_table", label: "Cap table", folder: "Company & Legal", stages: ALL, critical: true,
    why: "Investors check ownership, dilution and option pool before pricing a round." },
  { key: "constitution", label: "Memorandum & articles / constitution", folder: "Company & Legal", stages: SEED_UP,
    why: "Shows share classes, pre-emption and transfer rules." },
  { key: "shareholders_agreement", label: "Shareholders' agreement & prior investment docs (SAFEs, notes)", folder: "Company & Legal", stages: SEED_UP, critical: true,
    why: "Existing rights and conversion terms change what a new investor gets." },
  { key: "ip_assignment", label: "IP assignment / founder & employee agreements", folder: "Company & Legal", stages: SEED_UP,
    why: "Confirms the company, not individuals, owns the product and code." },
  { key: "tax_clearance", label: "Tax clearance / tax registration (TCC, KRA PIN, SARS…)", folder: "Company & Legal", stages: SEED_UP,
    why: "Common diligence item for African investors and DFIs." },
  { key: "licences", label: "Regulatory licences (CBN, CMA, CBK, FSCA, NCC…) if your sector needs them", folder: "Company & Legal", stages: SEED_UP,
    why: "Fintech, health and telecom deals stall without them." },
  { key: "data_protection", label: "Data protection posture (NDPR / Kenya DPA / POPIA registration, privacy policy)", folder: "Company & Legal", stages: SEED_UP,
    why: "Increasingly asked by international funds." },
  { key: "financial_model", label: "Financial model (XLSX)", folder: "Financials", stages: ALL, critical: true,
    why: "Shows how you think about growth, burn and use of funds." },
  { key: "management_accounts", label: "Management accounts (last 12 months)", folder: "Financials", stages: SEED_UP, critical: true,
    why: "Real numbers to check the deck against." },
  { key: "audited_accounts", label: "Audited / reviewed financial statements", folder: "Financials", stages: A,
    why: "Expected at Series A and by DFIs." },
  { key: "bank_statements", label: "Bank statements (last 6 months)", folder: "Financials", stages: A,
    why: "Verifies cash and runway." },
  { key: "use_of_funds", label: "Use of funds & runway plan", folder: "Financials", stages: ALL,
    why: "What this round buys and how long it lasts." },
  { key: "kpi_dashboard", label: "KPI dashboard / metrics export (MRR, GMV, retention, CAC)", folder: "Traction & Customers", stages: SEED_UP, critical: true,
    why: "The numbers behind the traction slide." },
  { key: "customer_contracts", label: "Key customer contracts, LOIs or pilots", folder: "Traction & Customers", stages: SEED_UP,
    why: "Evidence that demand is real and recurring." },
  { key: "cohorts", label: "Cohort / retention analysis", folder: "Traction & Customers", stages: A,
    why: "Shows whether growth sticks." },
  { key: "team_bios", label: "Team bios / org chart", folder: "Team", stages: ALL,
    why: "Investors back teams first at early stage." },
  { key: "esop", label: "Employee option plan (ESOP)", folder: "Team", stages: A,
    why: "Needed to model dilution and hiring." },
  { key: "product_demo", label: "Product demo, screenshots or architecture overview", folder: "Product & Tech", stages: ALL,
    why: "Makes the product concrete." },
  { key: "market_research", label: "Market sizing & competitor analysis", folder: "Market", stages: SEED_UP,
    why: "Backs up the market slide." },
];

export function checklistFor(stage: RoomStage): ChecklistItem[] {
  return CHECKLIST.filter((c) => c.stages.includes(stage));
}

/** 0–100: critical items count double. */
export function completeness(stage: RoomStage, filledKeys: Set<string>) {
  const items = checklistFor(stage);
  let total = 0;
  let have = 0;
  for (const it of items) {
    const w = it.critical ? 2 : 1;
    total += w;
    if (filledKeys.has(it.key)) have += w;
  }
  const missingCritical = items.filter((i) => i.critical && !filledKeys.has(i.key));
  return { score: total ? Math.round((have / total) * 100) : 0, missingCritical, items };
}
