// ── Gee's toolbar popup: the everyday way in ────────────────────────────────
// Light on purpose: Gee on this site (in the answer boxes), the founder's three key
// files, and a way into the full side panel for anyone who wants it. Answers happen
// in the answer box itself (content/inline.ts), not here.
import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { originPattern, unsupportedReason } from "../lib/tabs";
import { Busy, ErrorBox, Gee, Notice, useAction } from "./ui";
import { useBoot } from "./boot";
import { SignIn } from "./views/SignIn";
import { AccessBanner, canUseAi, canUsePremium, UpdateBanner } from "./views/Gate";
import { InvestorCard } from "./views/InvestorCard";
import { YourFiles } from "./views/Files";
import type { Me } from "../lib/types";
import "./styles.css";
import { reportCrashes } from "../lib/telemetry";
import { trackEvent } from "../lib/api";

reportCrashes("popup");

const params = new URLSearchParams(location.search);
/** Opened as Gee's own small window (choosing a file there never closes it). */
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
    // the first time a founder opens Gee after installing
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
          <div className="name">Gee</div>
          <div className="sub">{boot.kind === "ready" ? plan(boot.me) : "by VenturePrep"}</div>
        </div>
      </header>
      {boot.kind === "loading" && <main><Busy label="Opening Gee…" /></main>}
      {boot.kind === "signed_out" && <SignIn reason={boot.reason} onSignedIn={load} viaWorker compact />}
      {boot.kind === "error" && <main><ErrorBox error={boot.error} onRetry={load} /><button className="link" onClick={signOut}>Sign out</button></main>}
      {boot.kind === "ready" && (
        <>
          <UpdateBanner me={boot.me} required={updateRequired} />
          {boot.me.entitlement.state !== "active" && <AccessBanner ent={boot.me.entitlement} />}
          <main>
            <EveryPage tab={tab} />
            <InvestorCard url={tab?.url} canAi={canUseAi(boot.me.entitlement)} />
            <ThisSite tab={tab} />
            <YourFiles compact canUpload={canUsePremium(boot.me.entitlement)}
              pickInWindow={SAFE_PICKER ? undefined : () => {
                chrome.windows.create({ url: chrome.runtime.getURL(`popup.html?window=1${tab?.id ? `&tab=${tab.id}` : ""}`), type: "popup", width: 400, height: 640 });
                window.close();
              }} />
            <div className="spread">
              <button className="btn ghost" onClick={openPanel} data-gee="open-panel">Open the full Gee panel</button>
              <button className="link" onClick={signOut}>Sign out</button>
            </div>
            <p className="muted small">The panel checks a whole funding page and lists every question. You don't need it for answers: click into a question and Gee is there.</p>
          </main>
        </>
      )}
    </>
  );
}

/** Gee on every page: the badge on funding calls, investor pages and LinkedIn, and circling.
 *  Recommended and on by default: offered first until the founder allows all sites (Chrome
 *  must ask, so it can't be switched on silently). The badge has its own off switch. */
function EveryPage({ tab }: { tab: chrome.tabs.Tab | null }) {
  const [st, setSt] = useState<{ all: boolean; badge: boolean; later: boolean } | null>(null);
  const refresh = async () => {
    const [all, v, l] = await Promise.all([
      chrome.permissions.contains({ origins: ALL }),
      chrome.storage.sync.get("gee.scout"),
      chrome.storage.local.get("gee.scout.later"),
    ]);
    setSt({ all, badge: v["gee.scout"] !== false, later: !!l["gee.scout.later"] });
  };
  useEffect(() => { refresh(); }, []);
  const allow = useAction(async () => {
    if (!(await chrome.permissions.request({ origins: ALL }))) throw new Error("Chrome didn't allow it. You can try again any time.");
    await chrome.storage.sync.set({ "gee.scout": true });
    trackEvent("gee_every_page_on");
    if (tab?.id) await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] }).catch(() => undefined);
    await refresh();
  });
  const setBadge = async (on: boolean) => { await chrome.storage.sync.set({ "gee.scout": on }); await refresh(); };
  if (!st) return null;
  if (st.all) {
    return (
      <div className="spread small" data-gee="every-page">
        <span className="muted">{st.badge ? "Gee's badge shows on funding calls, investor pages and LinkedIn." : "Gee's badge is off."}</span>
        <button className="link" onClick={() => setBadge(!st.badge)}>{st.badge ? "Turn badge off" : "Turn badge on"}</button>
      </div>
    );
  }
  if (st.later) return null;
  return (
    <div className="card col" data-gee="every-page">
      <p><strong>Gee on every page (recommended)</strong></p>
      <p className="muted small">On a funding call, an investor's site or LinkedIn, Gee shows a small badge: is this for you, and circle a person or fund to add them to your tracker. Gee reads a page only when it looks like one of these, or when you circle or ask. Chrome asks you once.</p>
      <button className="btn primary" onClick={() => allow.run()} disabled={allow.busy} data-gee="every-page-on">Turn on Gee everywhere</button>
      <button className="link" onClick={async () => { await chrome.storage.local.set({ "gee.scout.later": Date.now() }); await refresh(); }}>Not now</button>
      <ErrorBox error={allow.error} />
    </div>
  );
}

const NOT_FORMS = /(^|\.)(youtube(-nocookie)?\.com|vimeo\.com|maps\.google\.com|doubleclick\.net|facebook\.com|twitter\.com|x\.com|linkedin\.com|instagram\.com|tiktok\.com|spotify\.com|soundcloud\.com|loom\.com|calendly\.com|recaptcha\.net|hcaptcha\.com|stripe\.com|paypal\.com|intercom\.io|hubspot\.com|zendesk\.com|tawk\.to|crisp\.chat)$/;

/** Origins of forms embedded in the page from other sites (the popup's click lets Gee look at the page). */
async function formFrames(tabId: number, url: string): Promise<string[]> {
  try {
    const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: () => [...document.querySelectorAll("iframe")]
      // a form is a sizeable frame; tracking pixels and tiny widgets aren't
      .filter((f) => { const r = f.getBoundingClientRect(); return r.width >= 250 && r.height >= 150; }).map((f) => f.src).filter(Boolean) });
    const own = new URL(url).origin;
    const out = new Set<string>();
    for (const src of (r?.result as string[] | undefined) ?? []) {
      try { const u = new URL(src); if (/^https?:$/.test(u.protocol) && u.origin !== own && !NOT_FORMS.test(u.hostname)) out.add(u.origin); } catch { /* not a URL */ }
    }
    return [...out].slice(0, 4);
  } catch { return []; }
}

function plan(me: Me): string {
  const e = me.entitlement;
  if (e.state === "active") return `${e.package?.name ?? "Package"}${e.uses ? ` · ${e.uses.remaining} Gee ${e.uses.remaining === 1 ? "use" : "uses"} left` : ""}`;
  if (e.state === "free" && e.free) return `Free · ${e.free.remaining} Gee ${e.free.remaining === 1 ? "answer" : "answers"} left`;
  return me.user.email ?? "by VenturePrep";
}

/** Gee in the answer boxes of the site the founder is on: one switch. */
function ThisSite({ tab }: { tab: chrome.tabs.Tab | null }) {
  const url = tab?.url;
  const blocked = unsupportedReason(url);
  const host = (() => { try { return new URL(url ?? "").host; } catch { return ""; } })();
  const [st, setSt] = useState<{ on: boolean; all: boolean; paused: boolean; frames: string[] } | null>(null);
  const refresh = async () => {
    if (!url || blocked) return;
    const [on, all, v, frames] = await Promise.all([
      chrome.permissions.contains({ origins: [originPattern(url)] }),
      chrome.permissions.contains({ origins: [ALL[0]] }),
      chrome.storage.local.get("gee.inline.off"),
      formFrames(tab!.id!, url),
    ]);
    // embedded forms from other sites (Airtable, Typeform, a portal…) that Gee may not enter yet
    const missing: string[] = [];
    for (const o of frames) if (!(await chrome.permissions.contains({ origins: [`${o}/*`] }))) missing.push(o);
    setSt({ on, all, paused: !!v["gee.inline.off"], frames: missing });
  };
  useEffect(() => { refresh(); }, [url]);

  /** Into this page now, so the founder doesn't need to reload. */
  const inject = async () => {
    if (!tab?.id) return;
    await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["content.js"] })
      .catch(() => chrome.scripting.executeScript({ target: { tabId: tab.id! }, files: ["content.js"] }).catch(() => undefined));
  };
  const turnOn = useAction(async (origins: string[]) => {
    // Chrome asks the founder; must be the first thing in the click
    if (!(await chrome.permissions.request({ origins }))) throw new Error("Chrome didn't allow it. You can try again any time.");
    await chrome.storage.local.remove("gee.inline.off");
    await inject();
    await refresh();
  });
  const turnOff = useAction(async (origins: string[]) => {
    await chrome.permissions.remove({ origins });
    await refresh();
  });
  const resume = useAction(async () => { await chrome.storage.local.remove("gee.inline.off"); await inject(); await refresh(); });

  const pageAndForms = () => [originPattern(url!), ...(st?.frames ?? []).map((o) => `${o}/*`)];
  const formHosts = (st?.frames ?? []).map((o) => o.replace(/^https?:\/\//, ""));

  if (!tab) return null;
  if (blocked) return <Notice tone="info">Open an application form in a normal tab, then click Gee. {blocked.startsWith("This is a PDF") ? "To use this PDF, add it under Your files." : ""}</Notice>;
  if (!st) return <Busy label="Checking this site…" />;
  const on = st.on || st.all;
  return (
    <div className="card col" data-gee="site">
      {st.paused ? (
        <>
          <p><strong>Gee is paused in answer boxes.</strong></p>
          <button className="btn primary" onClick={() => resume.run()} disabled={resume.busy}>Turn Gee back on</button>
        </>
      ) : on && st.frames.length > 0 ? (
        <>
          <p><strong>The form on this page comes from {formHosts.join(" and ")}.</strong></p>
          <p className="muted small">Allow Gee there too, so it can help in that form's answer boxes. Chrome asks once.</p>
          <button className="btn primary" onClick={() => turnOn.run(st.frames.map((o) => `${o}/*`))} disabled={turnOn.busy} data-gee="allow-forms">Allow Gee in the {formHosts[0]} form</button>
        </>
      ) : on ? (
        <>
          <Gee>I'm in the answer boxes on {host}. Click into a question and I'll suggest from your files; nothing goes in until you click Insert.</Gee>
          <p className="muted small">In a box: click my face, or press Alt+Shift+G. Esc closes me.</p>
          {st.all
            ? <button className="link" onClick={() => turnOff.run(ALL)}>Turn Gee off for all websites</button>
            : <button className="link" onClick={() => turnOff.run([originPattern(url!)])}>Turn Gee off on {host}</button>}
        </>
      ) : (
        <>
          <p><strong>Use Gee on {host}?</strong></p>
          <p className="muted small">Gee will appear in the answer boxes here{formHosts.length ? ` and in the form from ${formHosts.join(" and ")}` : ""}: your company details from your files, or a draft to edit. Chrome asks you to allow it once.</p>
          <button className="btn primary" onClick={() => turnOn.run(pageAndForms())} disabled={turnOn.busy} data-gee="turn-on">Turn on Gee for {host}</button>
          <button className="link" onClick={() => turnOn.run(ALL)} disabled={turnOn.busy}>Turn on for all websites</button>
        </>
      )}
      <ErrorBox error={turnOn.error ?? turnOff.error ?? resume.error} />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Popup />);
