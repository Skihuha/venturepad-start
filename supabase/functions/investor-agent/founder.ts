// ── investor-agent: what we know about the founder ──
import { type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { loadFounderContext } from "../_shared/founder-context.ts";
import { type FounderContext } from "../_shared/investor-match.ts";
import { type FounderFacts } from "../_shared/agent-core.ts";

// ── What we know about the founder (profile + latest Founder DNA + deck) ───
export interface Founder { facts: FounderFacts; ctx: FounderContext; gaps: string[] }
export async function founderOf(admin: SupabaseClient, uid: string): Promise<Founder> {
  const [{ data: fp }, { data: dna }, { data: deck }, shared] = await Promise.all([
    admin.from("founder_profiles").select("full_name, startup_name, sector, stage, country, business_model, monthly_revenue_range, target_raise_usd, funding_target, traction_summary").eq("user_id", uid).maybeSingle(),
    admin.from("agent0_sessions").select("agent0_reports(report_data)").eq("user_id", uid).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    admin.from("deck_reviews").select("result").eq("user_id", uid).eq("status", "done").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    loadFounderContext(admin, uid).catch(() => null),
  ]);
  // Vault facts (MyGee's ledger included) fill what the profile doesn't say
  const vault = (k: string) => shared?.facts.find((x) => x.key === k && !x.outdated && !shared.conflicts.some((c) => c.label === x.label))?.value ?? null;
  // deno-lint-ignore no-explicit-any
  const report = (dna?.agent0_reports as Array<{ report_data: Record<string, any> }> | undefined)?.[0]?.report_data ?? {};
  const checklist = Array.isArray(report.checklist) ? report.checklist as Array<{ label: string; status: string; quote?: string }> : [];
  const raise = report.raise && typeof report.raise === "object" ? report.raise as Record<string, unknown> : null;
  // deno-lint-ignore no-explicit-any
  const f = (fp ?? {}) as Record<string, any>;
  // deno-lint-ignore no-explicit-any
  const deckVerdict = (deck?.result as Record<string, any> | undefined)?.deck?.verdict;
  const gaps = checklist.filter((c) => c.status !== "yes").map((c) => c.label).slice(0, 4);
  return {
    facts: {
      name: f.full_name, startup: f.startup_name, sector: f.sector, stage: f.stage, country: f.country, business_model: f.business_model,
      revenue: f.monthly_revenue_range ?? vault("revenue_monthly"),
      traction: f.traction_summary ? String(f.traction_summary).slice(0, 600) : vault("traction")?.slice(0, 600) ?? null,
      raising: f.target_raise_usd ? `US$${Number(f.target_raise_usd).toLocaleString("en-US")}` : f.funding_target ?? vault("funding_ask_usd"),
      proof: checklist.filter((c) => c.status === "yes" && c.quote).map((c) => `${c.label}: "${String(c.quote).slice(0, 200)}"`).slice(0, 4),
      gaps, deck_verdict: typeof deckVerdict === "string" ? deckVerdict.slice(0, 300) : null,
    },
    ctx: raise
      ? { raise_ready: raise.ready === true ? true : raise.ready === false ? false : null, raise_why: String(raise.why ?? "").slice(0, 300) || null, raise_before: String(raise.before ?? "").slice(0, 200) || null }
      : {},
    gaps,
  };
}
