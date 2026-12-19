// ── Market data plan: what the plan allows, alerts, CSV export, seats, invoices ──
// Everything is checked on the server (data_plans.sql): data_plan, data_alert_add,
// data_export_deals (rows counted per Nairobi month against the plan owner),
// data_seat_set, billing_invoice.
import { supabase } from "@/lib/supabase";

export interface DataPlan {
  plan: string | null; product_id?: string; ends_at?: string; is_owner?: boolean;
  export_limit: number; export_used: number; alerts_limit: number; alerts_used: number;
  seats: number; api: boolean; seat_emails?: string[] | null;
}
export interface DataAlert { id: string; kind: "sector" | "country" | "investor" | "company"; value: string; label: string; lead_only: boolean; created_at: string }
export interface ExportFilters { since?: string; until?: string; country?: string; sector?: string; stage?: string; investor?: string; lead_only?: boolean; max?: number }
export interface Invoice {
  invoice_no: string; paid_at: string; amount_kes: number; method: string | null; reference: string; item: string;
  period: { from: string; to: string } | null; buyer: { org_name: string | null; address: string | null; tax_pin: string | null } | null;
  buyer_email: string | null; issuer: { name: string; lines?: string[] } | null;
}

const rpc = async <T,>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw new Error(error.message || "Something went wrong");
  return data as unknown as T;
};

export const dataPlan = {
  get: () => rpc<DataPlan | null>("data_plan"),
  alerts: async (): Promise<DataAlert[]> => {
    const { data, error } = await supabase.from("data_alerts" as never).select("id, kind, value, label, lead_only, created_at").order("created_at");
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as DataAlert[];
  },
  addAlert: (kind: DataAlert["kind"], value: string, leadOnly = false) => rpc<string>("data_alert_add", { _kind: kind, _value: value, _lead_only: leadOnly }),
  removeAlert: async (id: string) => {
    const { error } = await supabase.from("data_alerts" as never).delete().eq("id", id);
    if (error) throw new Error(error.message);
  },
  export: (f: ExportFilters) => rpc<{ rows: Record<string, unknown>[]; count: number; left: number }>("data_export_deals", {
    _since: f.since || null, _until: f.until || null, _country: f.country || null, _sector: f.sector || null, _stage: f.stage || null,
    _investor: f.investor || null, _lead_only: !!f.lead_only, _max: f.max ?? 500,
  }),
  keys: async () => {
    const { data, error } = await supabase.from("data_api_keys" as never).select("id, name, prefix, created_at, last_used_at, revoked_at")
      .is("revoked_at", null).order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as { id: string; name: string; prefix: string; created_at: string; last_used_at: string | null }[];
  },
  createKey: (name: string) => rpc<{ id: string; key: string }>("data_api_key_create", { _name: name }),
  revokeKey: (id: string) => rpc<null>("data_api_key_revoke", { _id: id }),
  seat: (email: string, add: boolean) => rpc<null>("data_seat_set", { _email: email, _add: add }),
  invoice: (paymentId: string) => rpc<Invoice>("billing_invoice", { _payment: paymentId }),
  payments: async () => {
    const { data, error } = await supabase.from("billing_payments" as never)
      .select("id, invoice_no, amount_kes, paid_at, product_id, kind").eq("status", "success").order("paid_at", { ascending: false }).limit(50);
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as { id: string; invoice_no: string | null; amount_kes: number; paid_at: string | null; product_id: string | null; kind: string }[];
  },
};

export const EXPORT_COLUMNS = ["date", "company", "country", "sectors", "stage", "instrument", "amount_usd", "amount_original", "currency", "leads", "investors", "sources"] as const;

/** One CSV cell: quoted when needed; a leading =, +, - or @ is defused so spreadsheets don't run it. */
export function csvCell(v: unknown): string {
  if (v == null) return "";
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function toCsv(rows: Record<string, unknown>[], cols: readonly string[] = EXPORT_COLUMNS): string {
  return [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\r\n") + "\r\n";
}

export function downloadCsv(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const KES = (n: number) => `KES ${n.toLocaleString("en-KE")}`;
