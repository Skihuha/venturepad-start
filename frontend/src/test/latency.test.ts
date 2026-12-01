import { describe, expect, it } from "vitest";
import { firstContent, summarize, verdict } from "@/lib/latency";

describe("latency stats", () => {
  it("separates the cold first call from warm median/p90", () => {
    const s = summarize([900, 100, 120, 110, 300]);
    expect(s.first).toBe(900);
    expect(s.median).toBe(110);
    expect(s.p90).toBe(300);
  });
  it("handles empty and tiny sample sets", () => {
    expect(summarize([]).median).toBeNull();
    expect(summarize([50]).median).toBe(50);
  });
  it("grades against a target", () => {
    expect(verdict(200, 250)).toBe("good");
    expect(verdict(400, 250)).toBe("ok");
    expect(verdict(900, 250)).toBe("slow");
    expect(verdict(null, 250)).toBe("n/a");
  });
});

describe("first streamed token", () => {
  it("finds the first non-empty content delta", () => {
    const sse = 'data: {"choices":[{"delta":{"role":"assistant"}}]}\n\ndata: {"choices":[{"delta":{"content":""}}]}\n\ndata: {"choices":[{"delta":{"content":"What"}}]}\n\n';
    expect(firstContent(sse)).toBe("What");
  });
  it("waits on partial lines", () => {
    expect(firstContent('data: {"choices":[{"delta":{"cont')).toBeNull();
    expect(firstContent("data: [DONE]\n")).toBeNull();
  });
});
