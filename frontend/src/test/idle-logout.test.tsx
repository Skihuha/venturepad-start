import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

// ── mocks ────────────────────────────────────────────────────────────────────
const signOut = vi.fn().mockResolvedValue({ error: null });
let lastSignIn = "";
vi.mock("@/lib/supabase", () => ({ supabase: { auth: {
  signOut: (...a: unknown[]) => signOut(...a),
  getSession: () => Promise.resolve({ data: { session: { user: { last_sign_in_at: lastSignIn } } } }),
} } }));
const navigate = vi.fn();
vi.mock("react-router-dom", () => ({ useNavigate: () => navigate }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
const logout = vi.fn();
vi.mock("@/stores/auth-store", () => ({
  useAuthStore: (sel: (s: { isAuthenticated: boolean; logout: () => void }) => unknown) => sel({ isAuthenticated: true, logout }),
}));

import { useIdleLogout } from "@/hooks/use-idle-logout";

const MIN = 60_000;
/** Mount the hook and let its startup check finish. */
async function start() {
  renderHook(() => useIdleLogout());
  await act(async () => {});
}

describe("idle logout", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
    localStorage.clear();
    signOut.mockClear(); navigate.mockClear(); logout.mockClear();
    lastSignIn = new Date(Date.now() - MIN).toISOString(); // signed in a minute ago
  });
  afterEach(() => vi.useRealTimers());

  it("does not sign out while ANOTHER tab is active", async () => {
    await start();
    // this tab is idle for 30 minutes, but another tab keeps writing activity
    for (let m = 1; m <= 30; m++) {
      act(() => {
        localStorage.setItem("vp-last-activity", String(Date.now()));
        vi.advanceTimersByTime(MIN);
      });
    }
    expect(signOut).not.toHaveBeenCalled();
    expect(logout).not.toHaveBeenCalled();
  });

  it("does not sign out before 5 minutes of inactivity", async () => {
    await start();
    act(() => { vi.advanceTimersByTime(4.5 * MIN); });
    expect(signOut).not.toHaveBeenCalled();
  });

  it("warns a minute before, and one press keeps the session", async () => {
    const { result } = renderHook(() => useIdleLogout());
    await act(async () => {});
    act(() => { vi.advanceTimersByTime(3.5 * MIN); });
    expect(result.current.warning).toBe(false);
    act(() => { vi.advanceTimersByTime(0.75 * MIN); });
    expect(result.current.warning).toBe(true);
    act(() => { result.current.stay(); });
    expect(result.current.warning).toBe(false);
    act(() => { vi.advanceTimersByTime(3.5 * MIN); });
    expect(signOut).not.toHaveBeenCalled();
  });

  it("signs out ONLY this browser after 5 minutes with no activity anywhere", async () => {
    await start();
    await act(async () => { vi.advanceTimersByTime(5.5 * MIN); });
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(logout).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith("/login", { replace: true });
  });

  it("activity in this tab keeps the session alive", async () => {
    await start();
    for (let m = 0; m < 30; m += 2) {
      await act(async () => {
        vi.advanceTimersByTime(2 * MIN);
        window.dispatchEvent(new Event("keydown"));
      });
    }
    expect(signOut).not.toHaveBeenCalled();
  });

  it("ends a session restored hours after the site was last used", async () => {
    lastSignIn = new Date(Date.now() - 3 * 60 * MIN).toISOString();
    localStorage.setItem("vp-last-activity", String(Date.now() - 2 * 60 * MIN));
    await start();
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(navigate).toHaveBeenCalledWith("/login", { replace: true });
  });

  it("a fresh sign-in is not ended by an old activity time", async () => {
    localStorage.setItem("vp-last-activity", String(Date.now() - 2 * 60 * MIN));
    await start();
    await act(async () => { vi.advanceTimersByTime(MIN); });
    expect(signOut).not.toHaveBeenCalled();
  });
});
