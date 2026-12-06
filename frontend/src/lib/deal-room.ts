// ── Deal Room client ─────────────────────────────────────────────────
// Saved deals live in `deal_files` (row-level security: a founder sees only their own).
// The AI parts (reading a term sheet, the counter email, the negotiation practice call)
// go through the `deal-room` Edge Function, which uses your package only when it works.
import { supabase } from "@/lib/supabase";
import { functionRegionHeaders } from "@/lib/backend-config";
import { DEFAULT_CAP_TABLE, EMPTY_TERMS, type CapTable, type DealTerms } from "@/lib/deal-math";

export type DealPath = "plan" | "review" | "compare";
export type DealStatus = "open" | "signed" | "declined" | "archived";

export interface DealAssumptions {
  exits?: number[];
  next_pre_money?: number | null;
  next_dilution_pct?: number;
  burn?: number | null;
  runway_months?: number | null;
  cash?: number | null;
  pricing?: Partial<import("@/lib/deal-pricing").PriceInputs> | null;
}
export interface DealFile {
  id: string;
  title: string;
  path: DealPath;
  investor_name: string | null;
  crm_entry_id: string | null;
  terms: DealTerms;
  cap_table: CapTable;
  assumptions: DealAssumptions;
  compare_terms: DealTerms | null;
  status: DealStatus;
  latest_version: number;
  created_at: string;
  updated_at: string;
}
export interface AiClause { topic: string; quote: string; plain: string; why: string; unusual: boolean }
export interface DealVersion {
  id: string; version: number; source_name: string | null; terms: Partial<DealTerms>;
  clauses: AiClause[]; summary: string | null; missing: string[]; created_at: string;
}
export interface ReviewResult {
  version: number; terms: DealTerms; read: Partial<DealTerms>; clauses: AiClause[]; summary: string; missing: string[]; charged: number;
}
export interface Ask { title: string; value?: string; ask?: string; trade?: string }
export interface PracticeMessage { role: "investor" | "founder"; content: string; conceded?: string }
export interface PracticeDebrief { score: number; went_well: string[]; improve: string[]; agreed: string[]; next_line: string }
export interface Practice { id: string; investor: string; asks: Ask[]; messages: PracticeMessage[]; debrief?: PracticeDebrief | null }

export const DEAL_COSTS = { review: 8, review_again: 4, counter: 1, practice: 4 } as const;

export type DealErrorCode = "auth_required" | "insufficient_credits" | "ai_unavailable" | "ended" | "empty" | "too_long" | "bad_request" | "not_found" | "unavailable";
export class DealError extends Error {
  constructor(message: string, public code: DealErrorCode, public status = 0) { super(message); }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = (table: string) => supabase.from(table as any) as any;

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new DealError("Your session has ended — sign in again.", "auth_required", 401);
  const { data, error } = await supabase.functions.invoke("deal-room", { headers: functionRegionHeaders(), body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let detail = "", code = "";
    try {
      const b = ctx ? await ctx.clone().json() : null;
      detail = b?.error || "";
      code = b?.code || "";
    } catch { /* non-JSON body */ }
    const status = ctx?.status ?? 0;
    const known: DealErrorCode[] = ["auth_required", "insufficient_credits", "ai_unavailable", "ended", "empty", "too_long", "bad_request", "not_found"];
    const c: DealErrorCode = known.includes(code as DealErrorCode) ? (code as DealErrorCode)
      : status === 401 ? "auth_required" : status === 402 ? "insufficient_credits" : status === 503 ? "ai_unavailable" : "unavailable";
    throw new DealError(detail || "The Deal Room is having trouble connecting. Try again in a moment.", c, status);
  }
  return data as T;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function check<T = any>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new DealError(res.error.message, "unavailable");
  return res.data;
}

/** Fill gaps so old or partial rows always have every field the screens read. */
export function normaliseDeal(row: Partial<DealFile> & { id: string }): DealFile {
  return {
    title: "Untitled deal", path: "review", investor_name: null, crm_entry_id: null, compare_terms: null, status: "open",
    latest_version: 0, created_at: "", updated_at: "", ...row,
    terms: { ...EMPTY_TERMS, ...(row.terms ?? {}) },
    cap_table: { ...DEFAULT_CAP_TABLE, ...(row.cap_table ?? {}) },
    assumptions: row.assumptions ?? {},
  } as DealFile;
}

export const dealRoom = {
  async list(): Promise<DealFile[]> {
    const rows = check(await db("deal_files").select("*").neq("status", "archived").order("updated_at", { ascending: false }).limit(50));
    return (rows ?? []).map(normaliseDeal);
  },
  async get(id: string): Promise<DealFile | null> {
    const row = check(await db("deal_files").select("*").eq("id", id).maybeSingle());
    return row ? normaliseDeal(row) : null;
  },
  async create(d: { title: string; path: DealPath; terms?: Partial<DealTerms>; cap_table?: CapTable; investor_name?: string | null; crm_entry_id?: string | null; assumptions?: DealAssumptions }): Promise<DealFile> {
    const row = check(await db("deal_files").insert({
      title: d.title.slice(0, 160) || "Untitled deal", path: d.path, terms: { ...EMPTY_TERMS, ...(d.terms ?? {}) },
      cap_table: d.cap_table ?? DEFAULT_CAP_TABLE, investor_name: d.investor_name ?? null, crm_entry_id: d.crm_entry_id ?? null,
      assumptions: d.assumptions ?? {},
    }).select("*").single());
    return normaliseDeal(row);
  },
  async update(id: string, patch: Partial<Omit<DealFile, "id" | "created_at" | "updated_at" | "latest_version">>): Promise<void> {
    check(await db("deal_files").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id));
  },
  async remove(id: string): Promise<void> {
    check(await db("deal_files").delete().eq("id", id));
  },
  async versions(dealId: string): Promise<DealVersion[]> {
    return check(await db("deal_file_versions").select("id,version,source_name,terms,clauses,summary,missing,created_at")
      .eq("deal_id", dealId).order("version", { ascending: false })) ?? [];
  },
  async lastPractice(dealId: string): Promise<Practice | null> {
    const rows = check(await db("deal_practice").select("id,investor,asks,messages,debrief").eq("deal_id", dealId)
      .order("created_at", { ascending: false }).limit(1));
    return rows?.[0] ?? null;
  },

  review: (deal_id: string, text: string, source_name: string) => call<ReviewResult>({ action: "review", deal_id, text, source_name }),
  counter: (deal_id: string, asks: Ask[], tone: "warm" | "firm") => call<{ subject: string; body: string }>({ action: "counter", deal_id, asks, tone }),
  practiceStart: (deal_id: string, asks: Ask[]) => call<Practice>({ action: "practice_start", deal_id, asks }),
  practiceTurn: (practice_id: string, message: string) => call<{ messages: PracticeMessage[] }>({ action: "practice_turn", practice_id, message }),
  practiceEnd: (practice_id: string) => call<{ debrief: PracticeDebrief; messages: PracticeMessage[] }>({ action: "practice_end", practice_id }),
};
