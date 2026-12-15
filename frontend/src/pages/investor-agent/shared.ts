// Investor Match: labels and small helpers shared by its screens.
import { type AgentNote, type AgentResult } from "@/lib/investor-agent";
import { useInvestorCRMStore } from "@/stores/investor-crm-store";

export const STRENGTH: Record<AgentResult["strength"], { label: string; cls: string }> = {
  strong: { label: "Strong fit", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30" },
  good: { label: "Good fit", cls: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30" },
  possible: { label: "Worth a try", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30" },
};
export const TYPE_LABEL: Record<string, string> = {
  vc: "VC fund", angel: "Angel", angel_network: "Angel network", accelerator: "Accelerator", pe: "Private equity", family_office: "Family office",
  dfi: "Development finance", foundation: "Foundation", sovereign_fund: "Sovereign fund", government: "Government fund",
  loan_fund: "Loan fund", bank: "Bank", credit_union: "Credit union", unknown: "Investor", other: "Investor",
};
export const host = (u: string) => { try { return new URL(u).host.replace(/^www\./, ""); } catch { return u; } };
export const ensureUrl = (u: string) => (/^https?:\/\//i.test(u) ? u : `https://${u}`);
export const monthYear = (d: string) => new Date(d).toLocaleDateString("en-GB", { month: "short", year: "numeric" });

/** A tracker entry for an investor from the list (with the drafted first email, if any). */
export function trackerEntry(r: AgentResult, note?: AgentNote) {
  const email = r.contacts.find((c) => c.email)?.email ?? r.facts?.emails?.[0] ?? undefined;
  const d = note?.drafts;
  return {
    name: r.people[0]?.name || r.contacts.find((c) => c.name !== "Public email")?.name || r.name, organization: r.name, stageId: "lead",
    website: r.website ?? undefined, email, investor_listing_id: r.id,
    notes: [
      `Why they fit: ${(r.evidence ?? r.reasons).join("; ")}`,
      d ? `Draft first email — ${d.subject}\n${d.email}` : "",
    ].filter(Boolean).join("\n\n"),
  } as Parameters<ReturnType<typeof useInvestorCRMStore.getState>["addInvestor"]>[0];
}
