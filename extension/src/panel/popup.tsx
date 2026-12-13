// ── Gee's toolbar popup: the everyday way in ────────────────────────────────
// Light on purpose: Gee on this site (in the answer boxes), the founder's three key
// files, and a way into the full side panel for anyone who wants it. Answers happen
// in the answer box itself (content/inline.ts), not here.
import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { formPlatform, originPattern, unsupportedReason } from "../lib/tabs";
import { Busy, ErrorBox, Gee, Notice, useAction } from "./ui";
import { useBoot } from "./boot";
import { SignIn } from "./views/SignIn";
import { AccessBanner, canUsePremium } from "./views/Gate";
import { YourFiles } from "./views/Files";
import type { Me } from "../lib/types";
import "./styles.css";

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
  const { boot, load, signOut } = useBoot();
  const [tab, setTab] = useState<chrome.tabs.Tab | null>(null);
  useEffect(() => { currentTab().then(setTab); }, []);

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
          {boot.me.entitlement.state !== "active" && <AccessBanner ent={boot.me.entitlement} />}
          <main>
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

const NOT_FORMS = /(^|\.)(youtube(-nocookie)?\.com|vimeo\.com|maps\.google\.com|doubleclick\.net|facebook\.com|twitter\.com|x\.com|linkedin\.com|instagram\.com|tiktok\.com|spotify\.com|soundcloud\.com|loom\.com|calendly\.com|recaptcha\.net|hcaptcha\.com|stripe\.com|paypal\.com|intercom\.io|hubspot\.com|zendesk\.com|tawk\.to|crisp\.chat)$/;

/** Origins of forms embedded in the page from other sites (the popup's click lets Gee look at the page). */
async function formFrames(tabId: number, url: string): Promise<string[]> {
  try {
    const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: () => [...document.querySelectorAll("iframe")]
      // a form is a sizeable frame (its declared size counts before it has loaded); tracking pixels and widgets aren't
      .filter((f) => {
        const r = f.getBoundingClientRect(), cs = getComputedStyle(f);
        if (cs.display === "none" || cs.visibility === "hidden") return false;
        const w = r.width || Number(f.getAttribute("width")) || 0, h = r.height || Number(f.getAttribute("height")) || 0;
        return w >= 120 && h >= 80;
      }).map((f) => f.src || f.getAttribute("data-src") || "").filter(Boolean) });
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
  return me.user.email ?? "by VenturePrep";
}

/** Gee in the answer boxes of the site the founder is on: one switch. */
function ThisSite({ tab }: { tab: chrome.tabs.Tab | null }) {
  const url = tab?.url;
  const blocked = unsupportedReason(url);
  const host = (() => { try { return new URL(url ?? "").host; } catch { return ""; } })();
  const [st, setSt] = useState<{ on: boolean; all: boolean; paused: boolean; frames: string[]; ready: string[] } | null>(null);
  const refresh = async () => {
    if (!url || blocked) return;
    const [on, all, v, frames] = await Promise.all([
      chrome.permissions.contains({ origins: [originPattern(url)] }),
      chrome.permissions.contains({ origins: [ALL[0]] }),
      chrome.storage.local.get("gee.inline.off"),
      formFrames(tab!.id!, url),
    ]);
    // embedded forms from other sites (Airtable, Typeform, a portal…): ready, or one click away
    const missing: string[] = [], ready: string[] = [];
    for (const o of frames) ((await chrome.permissions.contains({ origins: [`${o}/*`] })) ? ready : missing).push(o);
    setSt({ on, all, paused: !!v["gee.inline.off"], frames: missing, ready });
    // a form allowed at install: make sure Gee is in it now, without touching the page around it
    if (ready.length && !v["gee.inline.off"]) await injectFrames(ready);
  };
  const injectFrames = async (origins: string[]) => {
    if (!tab?.id) return;
    const found = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: () => location.origin }).catch(() => []);
    const ids = found.filter((r) => r.frameId !== 0 && origins.includes(String(r.result))).map((r) => r.frameId);
    if (ids.length) await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: ids }, files: ["content.js"] }).catch(() => undefined);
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
  const known = (o: string) => { const n = formPlatform(o); return n === o.replace(/^https?:\/\//, "") || n === new URL(o).hostname ? null : n; };
  const formName = (o: string) => known(o) ? `the ${known(o)} form` : `the form from ${o.replace(/^https?:\/\//, "")}`;
  const formIs = (o: string) => known(o) ? `is ${/^[AEIOU]/.test(known(o)!) ? "an" : "a"} ${known(o)} form` : `comes from ${o.replace(/^https?:\/\//, "")}`;
  const allowForms = useAction(async () => {
    if (!(await chrome.permissions.request({ origins: st!.frames.map((o) => `${o}/*`) }))) throw new Error("Chrome didn't allow it. You can try again any time.");
    await chrome.storage.local.remove("gee.inline.off");
    await injectFrames(st!.frames);
    await refresh();
  });

  if (!tab) return null;
  if (blocked) return <Notice tone="info">Open an application form in a normal tab, then click Gee. {blocked.startsWith("This is a PDF") ? "To use this PDF, add it under Your files." : ""}</Notice>;
  if (!st) return <Busy label="Checking this site…" />;
  const on = st.on || st.all;
  // the application form embedded in this page comes first: it is what the founder is here to fill
  const forms = !st.paused && (st.frames.length > 0 || st.ready.length > 0) ? (
    <div className="col" data-gee="forms">
      {st.frames.length > 0 && (
        <>
          <p><strong>The application form on this page {formIs(st.frames[0])}{st.frames.length > 1 ? ` (and ${st.frames.length - 1} more)` : ""}.</strong></p>
          <p className="muted small">Allow Gee there so it can help in that form's answer boxes. Chrome asks once.</p>
          <button className="btn primary" onClick={() => allowForms.run()} disabled={allowForms.busy} data-gee="allow-forms">Allow Gee in {formName(st.frames[0])}</button>
        </>
      )}
      {st.ready.length > 0 && st.frames.length === 0 && (
        <Gee>The application form on this page {formIs(st.ready[0])}. I'm ready in its answer boxes: click into a question.</Gee>
      )}
    </div>
  ) : null;
  return (
    <div className="card col" data-gee="site">
      {forms}
      {st.paused ? (
        <>
          <p><strong>Gee is paused in answer boxes.</strong></p>
          <button className="btn primary" onClick={() => resume.run()} disabled={resume.busy}>Turn Gee back on</button>
        </>
      ) : forms && !on ? (
        <button className="link" onClick={() => turnOn.run([originPattern(url!)])} disabled={turnOn.busy} data-gee="turn-on">Also use Gee in other boxes on {host}</button>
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
      <ErrorBox error={allowForms.error ?? turnOn.error ?? turnOff.error ?? resume.error} />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Popup />);
