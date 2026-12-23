// ── Reaching the page the founder is on ────────────────────────────────────
// Least privilege: no host permissions at install. MyGee gets a page by
//   • activeTab: granted when the founder clicks MyGee's toolbar icon, uses its
//     right-click menu or its shortcut on that page; or
//   • an optional per-site permission the founder grants with one click in the
//     panel ("Allow MyGee on grants.example.org"), revocable in chrome://extensions.
// The content script is injected only then; nothing runs on pages otherwise.
import type { ContentRequest } from "../shared/messages";

export interface Target { tabId: number; frameId: number; url: string }

const BLOCKED = /^(chrome|edge|about|chrome-extension|devtools|view-source|file|data|blob):|^https:\/\/chrome(webstore)?\.google\.com\/(webstore|detail)/i;

declare const __GEE_TEST__: boolean;

export async function activeTab(): Promise<chrome.tabs.Tab | null> {
  // Test builds only: browser tests open the panel as a tab and name the tab it serves.
  if (__GEE_TEST__) {
    const id = Number(new URLSearchParams(location.search).get("tab"));
    if (id) return chrome.tabs.get(id).catch(() => null);
  }
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab ?? null;
}

export function unsupportedReason(url: string | undefined): string | null {
  if (!url) return "MyGee can't see this tab.";
  if (BLOCKED.test(url)) return "MyGee can't read browser pages, the Chrome Web Store or files on your computer. Open the funding page in a normal tab.";
  if (/\.pdf($|\?)/i.test(url)) return "This is a PDF. MyGee reads web pages; upload the PDF to your Founder Vault to use it.";
  return null;
}

export const originPattern = (url: string) => { const u = new URL(url); return `${u.protocol}//${u.host}/*`; };

export async function hasSiteAccess(url: string) {
  return chrome.permissions.contains({ origins: [originPattern(url)] });
}
/** Must be called from a click in the panel (a user gesture). */
export async function requestSiteAccess(url: string) {
  return chrome.permissions.request({ origins: [originPattern(url)] });
}

/** Injects the content script (once) and sends it a message. Throws "no_access" when Chrome refuses. */
export async function send<R>(t: { tabId: number; frameId?: number }, msg: ContentRequest): Promise<R> {
  const target = { tabId: t.tabId, frameIds: [t.frameId ?? 0] };
  try {
    await chrome.scripting.executeScript({ target, files: ["content.js"] });
  } catch (e) {
    const m = String((e as Error)?.message ?? e);
    if (/permission|Cannot access|host/i.test(m)) throw new Error("no_access");
    throw e;
  }
  const res = await chrome.tabs.sendMessage(t.tabId, msg, { frameId: t.frameId ?? 0 });
  if (res && typeof res === "object" && "error" in res) throw new Error(String((res as { error: string }).error));
  return res as R;
}

// ── Forms embedded from another site (Airtable, Typeform, Google Forms…) ────
// The page can't look inside another site's frame, and neither can MyGee until the
// founder allows that site. Once allowed, MyGee reads the frame and joins its questions
// to the page around it (the call's details usually sit outside the frame).

/** Must be called from a click in the panel (a user gesture). */
export async function requestFrameAccess(origin: string) {
  return chrome.permissions.request({ origins: [`${origin}/*`] });
}

/** The frame on this tab that shows `origin`, once MyGee may read that site. */
export async function frameIdFor(tabId: number, origin: string): Promise<number | null> {
  const res = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: () => location.origin }).catch(() => []);
  return res.find((r) => r.frameId !== 0 && r.result === origin)?.frameId ?? null;
}

/** A friendly name for where an embedded form comes from. */
export function formPlatform(origin: string): string {
  const u = (() => { try { return new URL(origin); } catch { return null; } })();
  const h = u?.hostname ?? origin;
  const known: Array<[RegExp, string]> = [
    [/(^|\.)docs\.google\.com$|(^|\.)forms\.gle$/, "Google Forms"], [/(^|\.)airtable\.com$/, "Airtable"], [/(^|\.)typeform\.com$/, "Typeform"],
    [/(^|\.)jotform\.(com|eu)$|jotform/, "Jotform"], [/(^|\.)forms\.(office|microsoft)\.com$|forms\.cloud\.microsoft/, "Microsoft Forms"],
    [/(^|\.)tally\.so$/, "Tally"], [/hsforms|hubspot/, "HubSpot"], [/(^|\.)zoho(public)?\.(com|eu|in)$|forms\.zoho/, "Zoho Forms"],
    [/cognitoforms/, "Cognito Forms"], [/fillout/, "Fillout"], [/surveymonkey/, "SurveyMonkey"], [/wufoo/, "Wufoo"],
    [/formstack/, "Formstack"], [/paperform/, "Paperform"], [/smartsheet/, "Smartsheet"], [/notion\.(so|site)/, "Notion"],
    [/kobotoolbox|ee\.kobo/, "KoboToolbox"], [/submittable/, "Submittable"], [/123formbuilder/, "123FormBuilder"],
  ];
  return known.find(([re]) => re.test(h))?.[1] ?? u?.host ?? origin;
}
