// ── Starting MyGee (popup and side panel) ─────────────────────────────────────
// Supabase sign-in → register a MyGee session → ask the server who this is and what
// they may use. Every gate shown comes from the server's answer.
import { useCallback, useEffect, useState } from "react";
import { api, ApiError, whenSignedOut, whenUpdateRequired } from "../lib/api";
import { clearLocal, currentSession, geeSessionId, setGeeSessionId, supabase } from "../lib/auth";
import type { Me } from "../lib/types";

export type Boot = { kind: "loading" } | { kind: "signed_out"; reason: string | null } | { kind: "ready"; me: Me } | { kind: "error"; error: unknown };

export function useBoot() {
  const [boot, setBoot] = useState<Boot>({ kind: "loading" });
  const [updateRequired, setUpdateRequired] = useState(false);

  const load = useCallback(async () => {
    setBoot((b) => (b.kind === "ready" ? b : { kind: "loading" }));
    try {
      if (!(await currentSession())) { setBoot({ kind: "signed_out", reason: null }); return; }
      if (!(await geeSessionId())) {
        const s = await api.registerSession();
        await setGeeSessionId(s.session_id);
      }
      setBoot({ kind: "ready", me: await api.me() });
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.code === "account_suspended")) {
        await clearLocal();
        setBoot({ kind: "signed_out", reason: e.code === "account_suspended" ? e.message : null });
      } else setBoot({ kind: "error", error: e });
    }
  }, []);

  useEffect(() => {
    whenSignedOut(async (reason) => { await clearLocal(); setBoot({ kind: "signed_out", reason }); });
    whenUpdateRequired(() => setUpdateRequired(true));
    load();
    const { data } = supabase().auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") setBoot((b) => b.kind === "signed_out" ? b : { kind: "signed_out", reason: null });
    });
    // signed in somewhere else in MyGee (Google sign-in finishes in the service worker)
    const onStore = (ch: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === "local" && "gee.auth" in ch && ch["gee.auth"].newValue && !ch["gee.auth"].oldValue) load();
    };
    chrome.storage.onChanged.addListener(onStore);
    return () => { data.subscription.unsubscribe(); chrome.storage.onChanged.removeListener(onStore); };
  }, [load]);

  const refreshMe = useCallback(async () => {
    try { const me = await api.me(); setBoot({ kind: "ready", me }); } catch { /* the signed-out hook handles 401s */ }
  }, []);

  const signOut = useCallback(async () => {
    try { await api.logout(); } catch { /* signed out locally either way */ }
    await clearLocal();
    setBoot({ kind: "signed_out", reason: "You're signed out of MyGee." });
  }, []);

  return { boot, load, refreshMe, signOut, updateRequired };
}
