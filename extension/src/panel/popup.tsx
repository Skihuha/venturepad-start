// ── MyGee's toolbar popup: the everyday way in ────────────────────────────────
// Light on purpose: fill this application, MyGee on this site, the founder's switches, the three key
// files, and a way into the full side panel for anyone who wants it. Answers happen
// in the answer box itself (content/inline.ts), not here.
import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { originPattern, unsupportedReason } from "../lib/tabs";
import { Busy, ErrorBox, Notice, useAction } from "./ui";
import { useBoot } from "./boot";
import { SignIn } from "./views/SignIn";
import { AccessBanner, canUseAi, canUsePremium, UpdateBanner } from "./views/Gate";
import { InvestorCard } from "./views/InvestorCard";
import { YourFiles } from "./views/Files";
import { Wishes } from "./views/Wishes";
import type { Me } from "../lib/types";
import "./styles.css";
import { reportCrashes } from "../lib/telemetry";
import { trackEvent } from "../lib/api";

reportCrashes("popup");

const params = new URLSearchParams(location.search);
/** Opened as MyGee's own small window (choosing a file there never closes it). */
const IN_WINDOW = params.get("window") === "1";
/** On Windows a file dialog leaves the popup open; elsewhere it can close it. */
const SAFE_PICKER = IN_WINDOW || /Windows/.test(navigator.userAgent);
const ALL = ["https://*/*", "http://*/*"];

async function currentTab(): Promise<chrome.tabs.Tab | null> {
  const id = Number(params.get("tab"));
  if (id) return chrome.tabs.get(id).catch(() => null);
  const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return t ?? null;
}

function Popup() {
  const { boot, load, signOut, updateRequired } = useBoot();
  const [tab, setTab] = useState<chrome.tabs.Tab | null>(null);
  useEffect(() => { currentTab().then(setTab); }, []);
  const ready = boot.kind === "ready";
  useEffect(() => {
    if (!ready) return;
    trackEvent("gee_popup_opened");
    // the first time a founder opens MyGee after installing
    chrome.storage.local.get("gee.first_open").then((v) => {
      if (!v["gee.first_open"]) { chrome.storage.local.set({ "gee.first_open": Date.now() }); trackEvent("gee_first_open"); }
    }).catch(() => undefined);
  }, [ready]);

  const openPanel = () => {
    // inside the click (a user gesture), before any await
    if (tab?.windowId !== undefined) chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => undefined);
    chrome.storage.session.set({ "gee.clicked": { tabId: tab?.id ?? null, at: Date.now() } }).catch(() => undefined);
    setTimeout(() => window.close(), 150);
  };

  return (
    <>
      <header className="top">
        <img src="gee-avatar.svg" alt="" />
        <div style={{ flex: 1 }}>
          <div className="name">MyGee</div>
          <div className="sub">{boot.kind === "ready" ? plan(boot.me) : "by VenturePrep"}</div>
        </div>
      </header>
      {boot.kind === "loading" && <main><Busy label="Opening MyGee…" /></main>}
      {boot.kind === "signed_out" && <SignIn reason={boot.reason} onSignedIn={load} viaWorker compact />}
      {boot.kind === "error" && <main><ErrorBox error={boot.error} onRetry={load} /><button className="link" onClick={signOut}>Sign out</button></main>}
      {boot.kind === "ready" && (
        <>
          <UpdateBanner me={boot.me} required={updateRequired} />
          {boot.me.entitlement.state !== "active" && <AccessBanner ent={boot.me.entitlement} />}
          <main>
            <InvestorCard url={tab?.url} canAi={canUseAi(boot.me.entitlement)} />
            <ThisSite tab={tab} />
            <Wishes />
            <YourFiles compact canUpload={canUsePremium(boot.me.entitlement)}
              pickInWindow={SAFE_PICKER ? undefined : () => {
                chrome.windows.create({ url: chrome.runtime.getURL(`popup.html?window=1${tab?.id ? `&tab=${tab.id}` : ""}`), type: "popup", width: 400, height: 640 });
                window.close();
              }} />
            <div className="spread">
              <button className="btn ghost" onClick={openPanel} data-gee="open-panel">Open the full MyGee panel</button>
              <button className="link" onClick={signOut}>Sign out</button>
            </div>
            <p className="muted small">You don't need the panel for answers: click into a question and MyGee is there. The panel checks a whole funding page against your files.</p>
          </main>
        </>
      )}
    </>
  );
}

function plan(me: Me): string {
  const e = me.entitlement;
  if (e.state === "active") return `${e.package?.name ?? "Package"}${e.uses ? ` · ${e.uses.remaining} MyGee ${e.uses.remaining === 1 ? "use" : "uses"} left` : ""}`;
  if (e.state === "free" && e.free) return `Free · ${e.free.remaining} MyGee ${e.free.remaining === 1 ? "use" : "uses"} left (one per application)`;
  return me.user.email ?? "by VenturePrep";
}

/** MyGee on this page: fill the application, hide MyGee here, and the founder's switches.
 *  MyGee is on every site from install (1.2.0); Chrome's own "Site access" menu can still
 *  hold it back on a site, and then this offers to allow it again. */
const SWITCHES: Array<{ key: string; area: "sync" | "local"; label: string; invert?: boolean }> = [
  { key: "gee.auto", area: "sync", label: "Show answers when I click into a box" },
  { key: "gee.autodraft", area: "sync", label: "Write long answers as soon as I start an application (one use covers it)" },
  { key: "gee.slash", area: "sync", label: "// shortcuts in any box" },
  { key: "gee.scout", area: "sync", label: "MyGee's badge on funding calls, investor pages and LinkedIn" },
  { key: "gee.inline.off", area: "local", label: "Pause MyGee everywhere", invert: true },
];
function ThisSite({ tab }: { tab: chrome.tabs.Tab | null }) {
  const url = tab?.url;
  const blocked = unsupportedReason(url);
  const host = (() => { try { return new URL(url ?? "").hostname; } catch { return ""; } })();
  const [st, setSt] = useState<{ allowed: boolean; hidden: boolean; values: Record<string, boolean> } | null>(null);
  const refresh = async () => {
    const [allowed, sy, lo] = await Promise.all([
      url && !blocked ? chrome.permissions.contains({ origins: [originPattern(url)] }) : Promise.resolve(true),
      chrome.storage.sync.get(["gee.auto", "gee.autodraft", "gee.slash", "gee.scout", "gee.scout.hidden"]),
      chrome.storage.local.get(["gee.inline.off"]),
    ]);
    const values: Record<string, boolean> = {};
    for (const sw of SWITCHES) { const v = (sw.area === "sync" ? sy : lo)[sw.key]; values[sw.key] = sw.invert ? !!v : v !== false; }
    setSt({ allowed, hidden: ((sy["gee.scout.hidden"] as string[] | undefined) ?? []).includes(host), values });
  };
  useEffect(() => { refresh(); }, [url]);
  const inject = async () => {
    if (!tab?.id) return;
    await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["content.js"] }).catch(() => undefined);
  };
  const allow = useAction(async () => {
    if (!(await chrome.permissions.request({ origins: ALL }))) throw new Error("Chrome didn't allow it. You can try again any time.");
    await inject(); await refresh();
  });
  const fill = useAction(async () => {
    if (!tab?.id) return;
    await chrome.runtime.sendMessage({ type: "gee:fill-tab", tabId: tab.id });
    window.close();
  });
  const setHidden = async (hide: boolean) => {
    const v = await chrome.storage.sync.get("gee.scout.hidden");
    const list = new Set((v["gee.scout.hidden"] as string[] | undefined) ?? []);
    if (hide) list.add(host); else list.delete(host);
    await chrome.storage.sync.set({ "gee.scout.hidden": [...list].slice(-200) });
    await refresh();
  };
  const flip = async (sw: typeof SWITCHES[number]) => {
    const on = !st!.values[sw.key];
    // Pause is the one local switch: it is on while the key is present.
    if (sw.area === "sync") await chrome.storage.sync.set({ [sw.key]: on });
    else if (on) await chrome.storage.local.set({ [sw.key]: Date.now() });
    else await chrome.storage.local.remove(sw.key);
    await refresh();
  };

  if (!tab) return null;
  if (!st) return <Busy label="Checking this site…" />;
  return (
    <>
      {blocked ? <Notice tone="info">Open an application form in a normal tab to use MyGee there. {blocked.startsWith("This is a PDF") ? "To use this PDF, add it under Your files." : ""}</Notice> : !st.allowed ? (
        <div className="card col" data-gee="site">
          <p><strong>Chrome is keeping MyGee off {host}.</strong></p>
          <p className="muted small">Your Chrome settings limit where MyGee can run. Allow it again and MyGee is in the answer boxes here and on every application.</p>
          <button className="btn primary" onClick={() => allow.run()} disabled={allow.busy} data-gee="turn-on">Allow MyGee on all sites</button>
          <ErrorBox error={allow.error} />
        </div>
      ) : (
        <div className="card col" data-gee="site">
          {st.hidden ? (
            <>
              <p><strong>MyGee is hidden on {host}.</strong></p>
              <button className="btn primary" onClick={() => setHidden(false)}>Show MyGee on {host}</button>
            </>
          ) : (
            <>
              <button className="btn primary" onClick={() => fill.run()} disabled={fill.busy || st.values["gee.inline.off"]} data-gee="fill">Fill this application</button>
              <p className="muted small">MyGee fills every box it can from your files. You read it and press submit yourself. Shortcut: <kbd>Alt+Shift+F</kbd></p>
              <p className="muted small">In a box: <kbd>Tab</kbd> puts MyGee's answer in, <kbd>↓</kbd> <kbd>↑</kbd> choose another, <kbd>//</kbd> for shortcuts (<kbd>//co</kbd>, <kbd>//web</kbd>, <kbd>//write</kbd>).</p>
              <button className="link" onClick={() => setHidden(true)}>Hide MyGee on {host}</button>
            </>
          )}
          <ErrorBox error={fill.error} />
        </div>
      )}
      <details className="card" data-gee="switches">
        <summary>MyGee's settings</summary>
        <div className="col" style={{ marginTop: 8 }}>
          {SWITCHES.map((sw) => (
            <label key={sw.key} className="switch-row">
              <input type="checkbox" checked={st.values[sw.key]} onChange={() => flip(sw)} />
              <span>{sw.label}</span>
            </label>
          ))}
        </div>
      </details>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<Popup />);
