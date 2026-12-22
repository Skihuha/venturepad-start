import { afterEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "@/lib/api-client";
import { BACKENDS } from "@/lib/backend-config";

// The old Python API is closed and its address is no longer ours: a call nothing serves must
// stop in the browser, so the signed-in user's token is never sent to another host.
describe("paths no route serves", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("are refused without a network call", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    apiClient.setTokenProvider(() => "user-token");
    await expect(apiClient.get("/no/such/route")).rejects.toMatchObject({ status_code: 410 });
    await expect(apiClient.post("/no/such/route", {})).rejects.toMatchObject({ status_code: 410 });
    await expect(apiClient.getText("/no/such/route")).rejects.toMatchObject({ status_code: 410 });
    await expect(apiClient.upload("/no/such/route", new FormData())).rejects.toMatchObject({ status_code: 410 });
    await expect(apiClient.streamSSE("/no/such/route", () => {})).rejects.toMatchObject({ status_code: 410 });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
  it("our own setup names no Python API host", () => { expect(BACKENDS.own.pythonApiBase).toBe(""); });
});
