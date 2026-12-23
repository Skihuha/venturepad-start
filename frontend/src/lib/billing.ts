// ── Billing: packages, passes and Paystack payments (Supabase) ───────────────
// A founder buys a package (e.g. Day Access, KES 100) → a pass with allowances
// (2 deck reviews, 2 investor meetings, 5 investor profiles…) until it ends.
// Every AI feature takes one use from the pass that ends soonest (packages only;
// old credits were retired). Payment runs in the `payments` Edge Function.
import { supabase } from "@/lib/supabase";
import { functionRegionHeaders } from "@/lib/backend-config";

export type Unit = "deck" | "meeting" | "investor" | "termsheet" | "practice" | "dna" | "gee";

export const UNIT_LABEL: Record<Unit, { one: string; many: string }> = {
  deck: { one: "deck review", many: "deck reviews" },
  meeting: { one: "pitch practice", many: "pitch practices" },
  investor: { one: "investor profile", many: "investor profiles" },
  termsheet: { one: "term sheet read", many: "term sheet reads" },
  practice: { one: "negotiation practice", many: "negotiation practices" },
  dna: { one: "Founder DNA retake", many: "Founder DNA retakes" },
  gee: { one: "application with MyGee", many: "applications with MyGee" },
};
const UNIT_ORDER: Unit[] = ["deck", "meeting", "investor", "termsheet", "practice", "dna", "gee"];

/** Which allowance a feature uses (mirrors billing_unit in the database). */
export const FEATURE_UNIT: Record<string, Unit> = {
  deck_doctor: "deck", simulation: "meeting",
  deal_review: "termsheet", deal_practice: "practice", founder_dna: "dna", agent0: "dna", investor: "investor",
};

export interface Product { id: string; name: string; tagline: string | null; price_kes: number; hours: number; allowances: Partial<Record<Unit, number>>; sort: number }
export interface Pass { id: string; product_id: string; starts_at: string; ends_at: string; allowances: Partial<Record<Unit, number>>; used: Partial<Record<Unit, number>> }
export interface BillingState { products: Product[]; passes: Pass[]; left: Partial<Record<Unit, number>> }

export function plural(unit: Unit, n: number) { return `${n} ${n === 1 ? UNIT_LABEL[unit].one : UNIT_LABEL[unit].many}`; }

export function allowanceList(a: Partial<Record<Unit, number>>): string[] {
  return [...UNIT_ORDER.filter((u) => (a[u] ?? 0) > 0).map((u) => plural(u, a[u]!)), ...dataPlanLines(a)];
}

/** Market data plans (allowance "data"): what they include, in words. Monthly rows reset on the 1st. */
export function dataPlanLines(raw: Partial<Record<Unit, number>>): string[] {
  const a = raw as Record<string, number | undefined>;
  if (!(a.data ?? 0)) return [];
  const n = (k: string) => a[k] ?? 0;
  return [
    "Full Market data: rounds, profiles and patterns",
    n("data_export") ? `${n("data_export").toLocaleString()} CSV rows a month` : "",
    n("data_alerts") ? `${n("data_alerts")} alerts` : "",
    n("data_seats") > 1 ? `${n("data_seats")} seats` : "",
    n("data_api") ? "API access" : "",
  ].filter(Boolean);
}

export function duration(hours: number): string {
  if (hours <= 24) return "24 hours";
  const days = Math.round(hours / 24);
  return days === 7 ? "7 days" : days === 14 ? "14 days" : days === 30 ? "30 days" : `${days} days`;
}

/** MyGee's gift: its end is a century away, so it never "ends" for anyone. */
export const neverEnds = (endsAt: string, now = Date.now()) => new Date(endsAt).getTime() - now > 10 * 365 * 86_400_000;
export const GIFT_ID = "welcome";

export function timeLeft(endsAt: string, now = Date.now()): string {
  const ms = new Date(endsAt).getTime() - now;
  if (ms <= 0) return "ended";
  if (neverEnds(endsAt, now)) return "yours until used";
  const h = Math.floor(ms / 3600_000);
  if (h < 1) return `${Math.max(1, Math.round(ms / 60_000))} min left`;
  if (h < 48) return `${h}h left`;
  return `${Math.floor(h / 24)} days left`;
}

/** What's left across all active passes. */
export function remaining(passes: Pass[]): Partial<Record<Unit, number>> {
  const left: Partial<Record<Unit, number>> = {};
  for (const p of passes) for (const u of UNIT_ORDER) {
    const n = (p.allowances[u] ?? 0) - (p.used?.[u] ?? 0);
    if (n > 0) left[u] = (left[u] ?? 0) + n;
  }
  return left;
}

/**
 * One line for "what do I have": the unit with the most left plus time left
 * on the pass that ends last, e.g. "2 deck reviews left · 3 days left".
 */
export function packageSummary(b: Pick<BillingState, "passes" | "left">, now = Date.now()): { active: boolean; short: string; long: string } {
  // The paid package's time matters most; the gift has no end date.
  const pass = b.passes.filter((p) => !neverEnds(p.ends_at, now)).pop() ?? b.passes[b.passes.length - 1];
  if (pass) {
    const items = UNIT_ORDER.filter((u) => (b.left[u] ?? 0) > 0);
    const time = timeLeft(pass.ends_at, now);
    if (!items.length && neverEnds(pass.ends_at, now)) return { active: false, short: "Get access", long: "Gift used · packages from KES 100" };
    if (!items.length) return { active: true, short: time, long: `All used · ${time}` };
    const first = plural(items[0], b.left[items[0]]!);
    const more = items.length > 1 ? ` +${items.length - 1} more` : "";
    return { active: true, short: neverEnds(pass.ends_at, now) ? "MyGee's gift" : time, long: `${first} left${more} · ${time}` };
  }
  return { active: false, short: "Get access", long: "Get access from KES 100" };
}

export async function loadBilling(): Promise<BillingState> {
  const { data: { user } } = await supabase.auth.getUser();
  const nowIso = new Date().toISOString();
  const [prods, passes] = await Promise.all([
    supabase.from("billing_products").select("id, name, tagline, price_kes, hours, allowances, sort").eq("active", true).eq("public", true).order("sort"),
    user ? supabase.from("billing_passes").select("id, product_id, starts_at, ends_at, allowances, used").eq("user_id", user.id).gt("ends_at", nowIso).order("ends_at") : Promise.resolve({ data: [] as Pass[] }),
  ]);
  // Someone who paid must never read "No active package" because a request failed.
  const failed = (prods as any).error ?? (passes as any).error;
  if (failed) throw new Error("Your packages couldn't be loaded.");
  const active = ((passes as any).data ?? []) as Pass[];
  return { products: ((prods as any).data ?? []) as Product[], passes: active, left: remaining(active) };
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("payments", { headers: functionRegionHeaders(), body });
  if (error) {
    let msg = "Payment could not start. You have not been charged.";
    let code: string | undefined;
    try { const j = await (error as any).context?.json?.(); if (j?.error) msg = j.error; code = j?.code; } catch { /* keep default */ }
    throw Object.assign(new Error(msg), { code });
  }
  return data as T;
}

export interface CheckoutResult { reference: string; amount_kes: number; method: "mpesa" | "checkout"; status: string; message?: string; authorization_url?: string }
export interface PaymentStatus { reference: string; status: "pending" | "success" | "failed" | "abandoned"; kind: "package" | "advisor"; product_id: string | null; advisor_job_id: string | null; amount_kes: number; message: string }

const RETURN_KEY = "vp_pay_return";

export function startCheckout(target: { product_id: string } | { job_id: string }, method: "mpesa" | "checkout", phone?: string, returnTo?: string) {
  if (method === "checkout") try { sessionStorage.setItem(RETURN_KEY, returnTo && returnTo.startsWith("/") ? returnTo : "/credits"); } catch { /* private mode */ }
  return call<CheckoutResult>({ action: "checkout", ...target, method, phone, return_to: "/" });
}

/** Where to send the founder after Paystack's hosted checkout returns to "/". */
export function paymentReturnPath(): string {
  try {
    const p = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
    if (p && p.startsWith("/") && !p.startsWith("//")) return p;
  } catch { /* ignore */ }
  return "/credits";
}
export function paymentStatus(reference: string) { return call<PaymentStatus>({ action: "status", reference }); }

/** Poll until the payment settles (M-Pesa STK takes ~10–60s). */
export async function waitForPayment(reference: string, opts: { timeoutMs?: number; everyMs?: number; signal?: AbortSignal } = {}): Promise<PaymentStatus> {
  const until = Date.now() + (opts.timeoutMs ?? 120_000);
  let last: PaymentStatus | null = null;
  while (Date.now() < until && !opts.signal?.aborted) {
    await new Promise((r) => setTimeout(r, opts.everyMs ?? 4000));
    try { last = await paymentStatus(reference); } catch { continue; }
    if (last.status !== "pending") return last;
  }
  return last ?? { reference, status: "pending", kind: "package", product_id: null, advisor_job_id: null, amount_kes: 0, message: "Still waiting for your payment." };
}

/** Normalise a Kenyan number for display/validation (mirrors the server). */
export function kenyanPhone(input: string): string | null {
  const d = input.replace(/[^\d]/g, "");
  const local = d.startsWith("254") ? d.slice(3) : d.startsWith("0") ? d.slice(1) : d;
  return /^[17]\d{8}$/.test(local) ? `+254${local}` : null;
}

/** Investor profile unlock (5 with Day Access; 1 free a day). */
export async function unlockInvestor(key: string): Promise<{ ok: boolean; reason?: string; source?: string; already?: boolean }> {
  const { data, error } = await supabase.rpc("billing_unlock_investor" as any, { _key: key });
  if (error) throw new Error(error.message);
  return data as any;
}

export const GET_ACCESS = "Keep going with MyGee";
