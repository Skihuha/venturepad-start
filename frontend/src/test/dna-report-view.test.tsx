import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DnaReportView } from "@/components/dna/DnaReportView";
import { FOUNDER_TYPES, type DnaReport } from "@/lib/founder-dna";

vi.mock("@/lib/api-client", () => ({ apiClient: { get: vi.fn(), post: vi.fn() } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

const t = FOUNDER_TYPES[4];
const report: DnaReport = {
  session_id: "s1", version: 3, stage: "idea", tone: "roast", ai: true,
  dials: { build: 2, risk: 3, decide: -1 }, readiness_score: 40, score_basis: "checklist",
  type: { ...t, cofounder: { id: "craftsman", name: "The Craftsman", emoji: "🪚" } },
  headline: "Sells before it exists.",
  receipts: [
    { quote: "Mama Wanjiku", question_id: "paid", kind: "strength", means: "You spoke to a real buyer." },
    { quote: "we sell plastics", question_id: "what", kind: "risk", means: "Too vague.", fix: "Name who buys and why" },
  ],
  investor_hears: "Energetic, not yet specific.",
  plan: [{ action: "Apply to two grants", tool: "funding" }, { action: "Build the first version", tool: "none" }],
  checklist: [
    { id: "problem", label: "You've spoken to people who have the problem", status: "yes", quote: "Mama Wanjiku" },
    { id: "customer", label: "You can name a first customer", status: "partly", quote: "builders in Nairobi" },
    { id: "alternative", label: "You know what people use today instead", status: "no" },
  ],
  raise: { ready: false, money: "grants", why: "No one has paid yet.", before: "Talk to 10 builders." },
  funding_calls: [{ id: "o1", slug: null, title: "Green Grant 2027", organization: "Fund X", amount_display: "$10,000", deadline: "2027-02-01", is_rolling: false }],
  investor_questions: ["Who has told you they would pay?", "Who builds it?", "What do builders use today?"],
  since: { at: "2026-12-01T10:00:00Z", older_scoring: false, prev_score: 20, fixes_done: 1, fixes_total: 2, now_yes: ["You've spoken to people who have the problem"] },
  answers: { taps: [], texts: [{ id: "what", question: "q", answer: "we sell plastics" }, { id: "team", question: "q", answer: "Me and Amina" }] },
  charged: 0,
} as DnaReport;

describe("Founder DNA report v3", () => {
  it("shows the checklist score, raise verdict, calls, questions, plan tools, Vault save, and no removed parts", () => {
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><DnaReportView report={report} onRetake={() => {}} /></MemoryRouter></QueryClientProvider>);
    expect(screen.getByText("Ready for your stage")).toBeTruthy();
    expect(screen.getByTestId("dna-check-problem").textContent).toContain("Mama Wanjiku");
    expect(screen.getByTestId("dna-check-customer").textContent).toContain("partly");
    expect(screen.getByTestId("dna-raise").textContent).toContain("Not yet. What fits you now: Grants and competitions");
    expect(screen.getByTestId("dna-raise").textContent).toContain("Talk to 10 builders.");
    expect(screen.getByText("Green Grant 2027")).toBeTruthy();
    expect(screen.getByTestId("dna-questions").textContent).toContain("Who has told you they would pay?");
    expect(screen.getByRole("link", { name: "Funding calls" }).getAttribute("href")).toBe("/opportunities");
    expect(screen.getByTestId("dna-since").textContent).toContain("20 → 40");
    expect(screen.getByTestId("dna-save-vault")).toBeTruthy();
    // Removed: generic investor-fit line, contradictions, open type lists
    expect(screen.queryByText(t.investor_fit)).toBeNull();
    expect(screen.queryByText(/Wait, which one is it/)).toBeNull();
    expect(screen.queryByText(t.strengths[0])).toBeNull();
  });
});
