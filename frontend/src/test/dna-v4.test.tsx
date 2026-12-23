import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { buildReportV4, emptyV4Draft, pickArm, V4_TAPS, type DnaV4Report } from "@/lib/founder-dna";
import { answered, chapterOf, FLOW, fill, payloadOf, progressOf, QUESTION_STEPS, resumeAt } from "@/lib/dna-flow";

vi.mock("@/lib/api-client", () => ({ apiClient: { get: vi.fn(), post: vi.fn() } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
const rate = vi.fn(async () => ({ ok: true }));
vi.mock("@/lib/founder-dna", async (orig) => {
  const m = await orig<typeof import("@/lib/founder-dna")>();
  return { ...m, founderDna: { ...m.founderDna, rate: (...a: unknown[]) => rate(...(a as [])) } };
});
const track = vi.fn();
vi.mock("@/lib/funnel", () => ({ trackEvent: (...a: unknown[]) => track(...a) }));

import { DnaV4ReportView } from "@/components/dna/DnaV4ReportView";

describe("Founder DNA v4 flow", () => {
  it("asks context first, then 3 chapters of taps and stories, each ending in a read", () => {
    expect(FLOW[0].kind).toBe("intro");
    expect(FLOW.slice(1, 4).map((s) => s.kind === "context" && s.which)).toEqual(["stage", "proof", "raise"]);
    expect(FLOW.filter((s) => s.kind === "reveal").map((s) => chapterOf(s))).toEqual([1, 2, 3]);
    expect(FLOW.filter((s) => s.kind === "tap")).toHaveLength(V4_TAPS.length);
    expect(FLOW.filter((s) => s.kind === "story")).toHaveLength(2);
    expect(FLOW[FLOW.length - 1].kind).toBe("done");
    expect(QUESTION_STEPS).toHaveLength(3 + V4_TAPS.length + 2);
  });

  it("a prefilled stage still needs its one-tap confirm, and resume never skips an open question", () => {
    const d = emptyV4Draft(1);
    d.context = { stage: "mvp", proof: null, raise: null };
    d.prefilled = { stage: true };
    expect(answered(d, { kind: "context", which: "stage" })).toBe(false);
    d.step = 8;
    expect(resumeAt(d)).toBe(1);
    d.prefilled = {};
    expect(resumeAt(d)).toBe(2);
    expect(progressOf(d)).toBe(Math.round(100 / QUESTION_STEPS.length));
  });

  it("sends only real stories and the context", () => {
    const d = { ...emptyV4Draft(7), context: { stage: "idea" as const, proof: "few", raise: "not_yet" as const }, taps: { wedding: "a" }, stories: { hard_week: "  ", changed_mind: "I dropped the app for SMS." } };
    const p = payloadOf(d);
    expect(p.answers).toEqual([{ key: "wedding", choice: "a" }, { key: "changed_mind", text: "I dropped the app for SMS." }]);
    expect(p.bank_version).toBe(4);
    expect(fill("I have you as \"{label}\".", { label: "Building" })).toBe("I have you as \"Building\".");
  });

  it("splits new visitors by the admin share and keeps people on the version they started", () => {
    expect(pickArm({ share: 50, bucket: 10, hasV3Draft: false, hasV4Draft: false })).toBe("v4");
    expect(pickArm({ share: 50, bucket: 70, hasV3Draft: false, hasV4Draft: false })).toBe("v3");
    expect(pickArm({ share: 0, bucket: 0, hasV3Draft: false, hasV4Draft: true })).toBe("v4");
    expect(pickArm({ share: 100, bucket: 0, hasV3Draft: true, hasV4Draft: false })).toBe("v3");
    expect(pickArm({ share: 100, forced: "v3", hasV3Draft: false, hasV4Draft: true })).toBe("v3");
  });
});

describe("Founder DNA v4 report", () => {
  const answers = V4_TAPS.map((q) => ({ key: q.key, choice: q.choices![0].id }));
  const data = buildReportV4({
    context: { stage: "building", proof: "feedback", raise: "soon" }, tone: "honest", answers,
    stories: { hard_week: "I went to the market and asked traders what broke." }, ai: null,
    prevTraits: { energy: 90 }, prevAt: "2026-12-01T00:00:00Z",
  });
  const report = { ...data, session_id: "s4", charged: 0, answers: { taps: [], texts: [] } } as DnaV4Report;

  it("shows the founder first, then how investors read them, with tools and MyGee", () => {
    const ask = vi.fn();
    window.addEventListener("vp:gee-ask", ask);
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><DnaV4ReportView report={report} onRetake={() => {}} /></MemoryRouter></QueryClientProvider>);
    expect(screen.getByText("This is the founder an investor meets.")).toBeTruthy();
    expect(screen.getByTestId("dna-type").textContent).toBe(report.type.name);
    for (const t of report.traits) expect(screen.getByTestId(`dna-trait-${t.key}`)).toBeTruthy();
    expect(report.room.length).toBeGreaterThan(0);
    const first = report.room[0];
    const card = screen.getByTestId(`dna-room-${first.trait}`);
    expect(card.textContent).toContain(first.reads);
    expect(card.textContent).toContain(first.counter);
    fireEvent.click(screen.getAllByRole("button", { name: /Ask MyGee about this/ })[0]);
    expect(ask).toHaveBeenCalled();
    expect(screen.getByTestId("dna-moves").textContent).toContain(report.moves[0].text);
    expect(screen.getByTestId("dna-check-proof")).toBeTruthy();
    expect(screen.getByTestId("dna-since")).toBeTruthy();
  });

  it("records 'Is this you?' through the server", async () => {
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><DnaV4ReportView report={report} onRetake={() => {}} /></MemoryRouter></QueryClientProvider>);
    fireEvent.click(screen.getByRole("radio", { name: "4 of 5" }));
    expect(rate).toHaveBeenCalledWith("s4", 4);
    expect(track).toHaveBeenCalledWith("dna_is_this_you", { v: 4, rating: 4 });
    expect(await screen.findByText("Thanks. That helps me read founders better.")).toBeTruthy();
  });
});
