import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BACKENDS, pythonApiBase, stagingBackend } from "@/lib/backend-config";

describe("which backend the app talks to", () => {
  it("staging needs its own project, and never falls back to production", () => {
    expect(stagingBackend("https://staging.supabase.co/", "sb_publishable_x")).toMatchObject({ id: "staging", supabaseUrl: "https://staging.supabase.co" });
    expect(() => stagingBackend(undefined, "k")).toThrow(/needs/);
    expect(() => stagingBackend("https://staging.supabase.co", " ")).toThrow(/needs/);
    expect(() => stagingBackend(BACKENDS.own.supabaseUrl, "k")).toThrow(/live project/);
  });
});

describe("a path no cloud route serves", () => {
  const fetchSpy = vi.fn();
  beforeEach(() => { fetchSpy.mockReset(); vi.stubGlobal("fetch", fetchSpy); });
  afterEach(() => vi.unstubAllGlobals());

  it("stops in the browser: no request, so no sign-in token leaves", async () => {
    expect(pythonApiBase).toBe("");
    const { apiClient } = await import("@/lib/api-client");
    apiClient.setTokenProvider(() => "secret-token");
    const calls = [
      apiClient.get("/not-a-route"), apiClient.post("/decks/build/start", {}), apiClient.getText("/not-a-route"),
      apiClient.upload("/decks/upload", new FormData()), apiClient.streamSSE("/not-a-route", () => {}), apiClient.postSSE("/not-a-route", {}, () => {}),
    ];
    for (const r of await Promise.allSettled(calls)) expect(r.status).toBe("rejected");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
