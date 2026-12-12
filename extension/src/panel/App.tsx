// ── Gee side panel shell ────────────────────────────────────────────────────
// Boot: Supabase sign-in → register a Gee session → ask the server who this is and
// what they may use. Every gate shown here comes from the server's answer.
import { useCallback, useEffect, useState } from "react";
import { api, ApiError, whenSignedOut } from "../lib/api";
import { clearLocal, currentSession, geeSessionId, setGeeSessionId, supabase } from "../lib/auth";
import type { Me } from "../lib/types";
import { Busy, ErrorBox } from "./ui";
import { SignIn } from "./views/SignIn";
import { ThisPage } from "./views/ThisPage";
import { Applications } from "./views/Applications";
import { Account } from "./views/Account";
import { AccessBanner } from "./views/Gate";

type Tab = "page" | "apps" | "account";
type Boot = { kind: "loading" } | { kind: "signed_out"; reason: string | null } | { kind: "ready"; me: Me } | { kind: "error"; error: unknown };

export function App() {
  const [boot, setBoot] = useState<Boot>({ kind: "loading" });
  const [tab, setTab] = useState<Tab>("page");

  const load = useCallback(async () => {
    setBoot({ kind: "loading" });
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
    load();
    const { data } = supabase().auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") setBoot((b) => b.kind === "signed_out" ? b : { kind: "signed_out", reason: null });
    });
    return () => data.subscription.unsubscribe();
  }, [load]);

  const refreshMe = useCallback(async () => {
    try { const me = await api.me(); setBoot({ kind: "ready", me }); } catch { /* the signed-out hook handles 401s */ }
  }, []);

  const signOut = async () => {
    try { await api.logout(); } catch { /* signed out locally either way */ }
    await clearLocal();
    setBoot({ kind: "signed_out", reason: "You're signed out of Gee." });
  };

  return (
    <>
      <header className="top">
        <img src="gee-avatar.svg" alt="" />
        <div>
          <div className="name">Gee</div>
          <div className="sub">by VenturePrep</div>
        </div>
      </header>
      {boot.kind === "ready" && (
        <nav className="tabs" role="tablist" aria-label="Gee">
          {([["page", "This page"], ["apps", "Applications"], ["account", "Account"]] as const).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>
          ))}
        </nav>
      )}
      {boot.kind === "loading" && <main><Busy label="Opening Gee…" /></main>}
      {boot.kind === "signed_out" && <SignIn reason={boot.reason} onSignedIn={load} />}
      {boot.kind === "error" && (
        <main>
          <ErrorBox error={boot.error} onRetry={load} />
          <button className="link" onClick={signOut}>Sign out</button>
        </main>
      )}
      {boot.kind === "ready" && (
        <>
          <AccessBanner ent={boot.me.entitlement} />
          {tab === "page" && <ThisPage me={boot.me} onUsed={refreshMe} />}
          {tab === "apps" && <Applications />}
          {tab === "account" && <Account me={boot.me} onSignOut={signOut} onRefresh={refreshMe} />}
        </>
      )}
    </>
  );
}
