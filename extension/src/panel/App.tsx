// ── MyGee side panel shell ────────────────────────────────────────────────────
// The full MyGee: read a funding page, every question on a form, applications, files
// and account. Optional: the popup and the in-box helper are the everyday way in, and
// the panel opens only when the founder asks for it (and closes with ✕).
import { useEffect, useState } from "react";
import { trackEvent } from "../lib/api";
import { Busy, ErrorBox } from "./ui";
import { useBoot } from "./boot";
import { SignIn } from "./views/SignIn";
import { ThisPage } from "./views/ThisPage";
import { Applications } from "./views/Applications";
import { Account } from "./views/Account";
import { AccessBanner, UpdateBanner } from "./views/Gate";

type Tab = "page" | "apps" | "account";

export function App() {
  const { boot, load, refreshMe, signOut, updateRequired } = useBoot();
  const [tab, setTab] = useState<Tab>("page");
  const ready = boot.kind === "ready";
  useEffect(() => { if (ready) trackEvent("gee_panel_opened"); }, [ready]);

  return (
    <>
      <header className="top">
        <img src="gee-avatar.svg" alt="" />
        <div style={{ flex: 1 }}>
          <div className="name">MyGee</div>
          <div className="sub">by VenturePrep</div>
        </div>
        <button className="close" aria-label="Close MyGee's panel" title="Close (MyGee stays in the answer boxes)" onClick={() => window.close()}>✕</button>
      </header>
      {boot.kind === "ready" && (
        <nav className="tabs" role="tablist" aria-label="MyGee">
          {([["page", "This page"], ["apps", "Applications"], ["account", "Account"]] as const).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>
          ))}
        </nav>
      )}
      {boot.kind === "loading" && <main><Busy label="Opening MyGee…" /></main>}
      {boot.kind === "signed_out" && <SignIn reason={boot.reason} onSignedIn={load} />}
      {updateRequired && <UpdateBanner required />}
      {boot.kind === "error" && (
        <main>
          <ErrorBox error={boot.error} onRetry={load} />
          <button className="link" onClick={signOut}>Sign out</button>
        </main>
      )}
      {boot.kind === "ready" && (
        <>
          {!updateRequired && <UpdateBanner me={boot.me} />}
          <AccessBanner ent={boot.me.entitlement} />
          {tab === "page" && <ThisPage me={boot.me} onUsed={refreshMe} />}
          {tab === "apps" && <Applications />}
          {tab === "account" && <Account me={boot.me} onSignOut={signOut} onRefresh={refreshMe} />}
        </>
      )}
    </>
  );
}
