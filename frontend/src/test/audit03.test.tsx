// Audit 03: crash screen, password reset, page titles, safe links, 404, route list.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ErrorBoundary } from "@/components/layout/ErrorBoundary";
import { isChunkError } from "@/lib/chunk-error";
import { newPasswordProblem, passwordUpdateMessage, resetRequestMessage } from "@/lib/password";
import { passwordResetUrl, rerouteRecovery } from "@/lib/auth-redirect";
import { HOME_TITLE, pageTitle } from "@/lib/page-title";
import { safeUrl } from "@/lib/safe-url";
import { isRoute } from "@/pages/NotFound";
import { claimDevice, clearDeviceData } from "@/lib/device-data";
import { RedirectWithError } from "@/components/RedirectWithError";

describe("crash screen", () => {
  beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); });
  afterEach(() => { vi.restoreAllMocks(); });
  const Boom = ({ on }: { on: boolean }) => { if (on) throw new Error("bad data"); return <p>fine</p>; };

  it("shows a message instead of a blank page", () => {
    render(<MemoryRouter><ErrorBoundary><Boom on /></ErrorBoundary></MemoryRouter>);
    expect(screen.getByTestId("screen-error").textContent).toMatch(/went wrong on this page/);
  });
  it("clears when the person goes to another page", () => {
    const ui = (key: string, on: boolean) => <MemoryRouter><ErrorBoundary resetKey={key}><Boom on={on} /></ErrorBoundary></MemoryRouter>;
    const { rerender } = render(ui("/a", true));
    rerender(ui("/b", false));
    expect(screen.getByText("fine")).toBeTruthy();
  });
  it("knows a page file that didn't download from a bug in the page", () => {
    expect(isChunkError(new TypeError("Failed to fetch dynamically imported module: https://x/a.js"))).toBe(true); // Chrome
    expect(isChunkError(new TypeError("Importing a module script failed."))).toBe(true); // Safari
    expect(isChunkError(new TypeError("error loading dynamically imported module"))).toBe(true); // Firefox
    expect(isChunkError(new Error("bad data"))).toBe(false);
  });
});

describe("password reset", () => {
  it("checks the new password before sending it", () => {
    expect(newPasswordProblem("short", "short")).toMatch(/at least 10/);
    expect(newPasswordProblem("long-enough-1", "long-enough-2")).toMatch(/don't match/);
    expect(newPasswordProblem("long-enough-1", "long-enough-1")).toBeNull();
  });
  it("explains the server's refusals", () => {
    expect(passwordUpdateMessage({ code: "same_password" })).toMatch(/current password/);
    expect(passwordUpdateMessage({ message: "Auth session missing!" })).toMatch(/expired/);
    expect(resetRequestMessage({ status: 429 })).toMatch(/Wait a minute/);
  });
  const at = (url: string) => { const u = new URL(url, "https://x.test"); const h = { state: null, replaceState: vi.fn() }; return { moved: rerouteRecovery(u as unknown as Location, h as unknown as History), h }; };
  it("opens the reset page wherever the link lands", () => {
    expect(passwordResetUrl("https://x.test")).toBe("https://x.test/?auth=reset");
    const a = at("/#access_token=t&type=recovery");
    expect(a.moved).toBe(true);
    expect(a.h.replaceState.mock.calls[0][2]).toBe("/reset-password#access_token=t&type=recovery");
    expect(at("/?auth=reset#error=access_denied").moved).toBe(true);
    expect(at("/?auth=callback#access_token=t").moved).toBe(false);
  });
});

describe("page titles", () => {
  it("names pages, tabs and the sign-up form", () => {
    expect(pageTitle("/")).toBe(HOME_TITLE);
    expect(pageTitle("/crm")).toBe("Investor tracker · VenturePrep");
    expect(pageTitle("/market-intelligence", "?tab=leads")).toBe("Lead investors · VenturePrep");
    expect(pageTitle("/auth", "?mode=signup")).toBe("Create your account · VenturePrep");
    expect(pageTitle("/nope")).toBe("Page not found · VenturePrep");
  });
});

describe("links people typed in", () => {
  it("opens web links only", () => {
    expect(safeUrl("javascript:alert(1)")).toBeUndefined();
    expect(safeUrl(" JaVaScRiPt:alert(1)")).toBeUndefined();
    expect(safeUrl("java\nscript:alert(1)") ?? "").not.toMatch(/^java/);
    expect(safeUrl("data:text/html,x")).toBeUndefined();
    expect(safeUrl("")).toBeUndefined();
    expect(safeUrl("linkedin.com/in/amina")).toBe("https://linkedin.com/in/amina");
    expect(safeUrl("https://fund.example/apply?x=1")).toBe("https://fund.example/apply?x=1");
  });
});

describe("unknown addresses", () => {
  const routes = ["/", "/crm", "/tools/:slug", "/market-intelligence/investor/:slug"];
  it("tells a real address from a made-up one", () => {
    expect(isRoute("/crm", routes)).toBe(true);
    expect(isRoute("/crm/", routes)).toBe(true);
    expect(isRoute("/market-intelligence/investor/antler", routes)).toBe(true);
    expect(isRoute("/nope", routes)).toBe(false);
  });
  it("waits for the person instead of moving them on", () => {
    vi.useFakeTimers();
    render(<MemoryRouter><RedirectWithError title="Page not found" to="/crm" toLabel="Investor tracker" /></MemoryRouter>);
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(screen.getByRole("link", { name: "Go to Investor tracker" }).getAttribute("href")).toBe("/crm");
    vi.useRealTimers();
  });
});

describe("shared computers", () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
  const leave = () => { localStorage.setItem("vp_mpesa_phone", "0700000000"); localStorage.setItem("vp_toolbox_runway", "{}"); localStorage.setItem("vp-theme", "dark"); };
  it("signing out clears private figures and keeps settings", () => {
    leave(); clearDeviceData();
    expect(localStorage.getItem("vp_mpesa_phone")).toBeNull();
    expect(localStorage.getItem("vp_toolbox_runway")).toBeNull();
    expect(localStorage.getItem("vp-theme")).toBe("dark");
  });
  it("the same person keeps their work; another account doesn't see it", () => {
    claimDevice("a"); leave(); claimDevice("a");
    expect(localStorage.getItem("vp_toolbox_runway")).toBe("{}");
    claimDevice("b");
    expect(localStorage.getItem("vp_toolbox_runway")).toBeNull();
  });
  it("answers given before signing up survive the sign-up", () => {
    localStorage.setItem("vp-dna-draft-v4", "{}"); claimDevice("a");
    expect(localStorage.getItem("vp-dna-draft-v4")).toBe("{}");
  });
});

describe("a failed request is never shown as an empty list", () => {
  it("loaders check the error before returning rows", async () => {
    const fs = await import("node:fs");
    const read = (f: string) => fs.readFileSync(`${process.cwd()}/src/${f}`, "utf8");
    const body = (src: string, name: string) => { const i = src.indexOf(`function ${name}`); return src.slice(i, src.indexOf("\n}\n", i)); };
    expect(body(read("lib/routes/crm.ts"), "crmList")).toContain("fail(error)");
    expect(body(read("lib/routes/crm.ts"), "getFounderId")).toContain("fail(error)");
    expect(body(read("lib/routes/advisors.ts"), "advisorDirectory")).toContain("fail(error)");
    expect(body(read("lib/billing.ts"), "loadBilling")).toContain("throw new Error");
  });
});
