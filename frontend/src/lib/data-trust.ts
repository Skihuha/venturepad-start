// ── Trust: report an error, the public corrections log, rounds confirmed by the fund ──
// All writes go through checked RPCs (20260... data_trust.sql): report_data_error (20 a
// day), admin_error_reports / admin_resolve_error (admins), fund_confirm_round (the
// fund that claimed itself), data_corrections_for (graph viewers).
import { supabase } from "@/lib/supabase";

export type SubjectKind = "deal" | "investor" | "company" | "pattern";
export interface Correction { note: string; source_url: string | null; corrected_on: string }
export interface ErrorReport {
  id: string; subject_kind: SubjectKind; subject_id: string; subject_name: string | null; field: string | null;
  message: string; source_url: string | null; status: "open" | "fixed" | "rejected"; resolution: string | null; created_at: string;
}
export interface FundRound {
  deal_id: string; investor_id: string; fund: string; company: string; company_slug: string; stage: string | null;
  amount_usd: number | null; date: string | null; role: string; confirmed: boolean; source_url: string | null;
}

const rpc = async <T,>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw new Error(error.message || "Something went wrong");
  return data as unknown as T;
};

export const trust = {
  report: (kind: SubjectKind, id: string, message: string, field?: string, source?: string) =>
    rpc<string>("report_data_error", { _kind: kind, _id: id, _message: message, _field: field || null, _source: source || null }),
  corrections: (kind: SubjectKind, id: string) => rpc<Correction[]>("data_corrections_for", { _kind: kind, _id: id }),
  queue: (status: ErrorReport["status"] = "open") => rpc<ErrorReport[]>("admin_error_reports", { _status: status }),
  resolve: (id: string, status: "fixed" | "rejected", resolution: string) =>
    rpc<null>("admin_resolve_error", { _id: id, _status: status, _resolution: resolution }),
  myRounds: () => rpc<FundRound[]>("fund_my_rounds"),
  confirm: (deal: string, investor: string, confirm: boolean) =>
    rpc<null>("fund_confirm_round", { _deal: deal, _investor: investor, _confirm: confirm }),
  /** Which (deal, investor) pairs among these deals the fund itself confirmed. */
  confirmedIn: async (dealIds: string[]): Promise<Set<string>> => {
    if (!dealIds.length) return new Set();
    const { data, error } = await supabase.from("deal_investors" as never).select("deal_id, investor_id")
      .in("deal_id", dealIds).eq("confirmed_by_fund", true);
    if (error) return new Set();
    return new Set(((data ?? []) as { deal_id: string; investor_id: string }[]).map((r) => `${r.deal_id}:${r.investor_id}`));
  },
};

/** Checks a report before it is sent: a message of 3–1000 characters, and a source that is a web link. */
export function checkReport(message: string, source: string): string | null {
  const m = message.trim();
  if (m.length < 3) return "Say what is wrong.";
  if (m.length > 1000) return "Keep it under 1,000 characters.";
  const s = source.trim();
  if (s && !/^https?:\/\/\S+\.\S+/i.test(s)) return "The source should be a web link (https://…).";
  return null;
}
