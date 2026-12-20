// ── Gee service worker ──────────────────────────────────────────────────────
// Opens the side panel, offers "Write this answer with Gee" on answer boxes,
// welcomes new installs, keeps Gee in the answer boxes of sites the founder
// allowed, and makes the API calls for that in-box helper (the content script on
// the page never sees a token: it asks here, and this worker uses the founder's
// sign-in from extension storage).
import { api, ApiError, trackEvent } from "../lib/api";
import { reportCrashes } from "../lib/telemetry";
import { SITE_URL } from "../lib/config";

reportCrashes("worker");
import { NewAccountError, signInWithGoogle } from "../lib/auth";
import type { Generated, Insufficient } from "../lib/types";
import type { InlineReply, InlineRequest } from "../shared/messages";

const MENU_ID = "gee-write-answer";
const EXPLAIN_ID = "gee-explain";
const CIRCLE_ID = "gee-circle";

// The toolbar icon (and Alt+G) opens Gee's small popup (popup.html): Gee on this
// site, the founder's files, and "Open the full Gee panel" for anyone who wants it.
// The side panel never opens by itself.
const ownClick = () => chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => undefined);

chrome.runtime.onInstalled.addListener(async (details) => {
  await ownClick();
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: MENU_ID, title: "Write this answer with Gee", contexts: ["editable"] });
    chrome.contextMenus.create({ id: EXPLAIN_ID, title: "Ask Gee about this", contexts: ["selection"] });
    chrome.contextMenus.create({ id: CIRCLE_ID, title: "Circle with Gee (add a person or fund to your tracker)", contexts: ["page", "link", "image"] });
  });
  if (details.reason === "install") {
    await chrome.storage.session.set({ "gee.welcome": true });
  }
  // a short "why did you remove Gee?" page (anonymous; one tap)
  try { chrome.runtime.setUninstallURL(`${SITE_URL}/gee/uninstalled?v=${chrome.runtime.getManifest().version}`); } catch { /* not in tests */ }
});

chrome.runtime.onStartup.addListener(() => { ownClick(); });

// ── Gee's scout: "Ask Gee about this" and "Circle with Gee" ─────────────────
// The click (or Alt+Shift+C) grants activeTab, so Gee can step into this page even
// on a site the founder hasn't allowed; the card appears in the page itself.
async function scout(tabId: number, msg: { type: "gee:circle" } | { type: "gee:explain"; text: string }) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
    await chrome.tabs.sendMessage(tabId, msg, { frameId: 0 });
  } catch { /* a page Chrome doesn't let extensions into (the Web Store, chrome:// pages) */ }
}
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab?.id) return;
  if (info.menuItemId === EXPLAIN_ID && info.selectionText) scout(tab.id, { type: "gee:explain", text: info.selectionText.slice(0, 3000) });
  if (info.menuItemId === CIRCLE_ID) scout(tab.id, { type: "gee:circle" });
});
chrome.commands?.onCommand.addListener((command, tab) => {
  if (command === "gee-circle" && tab?.id) scout(tab.id, { type: "gee:circle" });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID || !tab?.id || tab.windowId === undefined) return;
  // Opening the panel must happen inside the click (a user gesture), before any await.
  const opening = chrome.sidePanel.open({ tabId: tab.id }).catch(() => undefined);
  const frameId = info.frameId ?? 0;
  let field: unknown = null;
  try {
    // The click granted activeTab for this tab, so Gee may read it now.
    await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [frameId] }, files: ["content.js"] });
    field = await chrome.tabs.sendMessage(tab.id, { type: "gee:active" }, { frameId });
  } catch {
    field = null;
  }
  await chrome.storage.session.set({ "gee.pending": { tabId: tab.id, frameId, url: tab.url ?? "", field, at: Date.now() } });
  await opening;
});


// ── Gee in the answer boxes ─────────────────────────────────────────────────
// Sites the founder allowed (Chrome's "Allow on this site" from Gee's panel, or all
// sites) get the content script on every visit, in every frame, so Gee appears when
// they click into a question. No allowed site: Gee only runs where the founder
// opens it.
const INLINE_ID = "gee-inline";
async function syncInline() {
  const { origins = [] } = await chrome.permissions.getAll();
  const matches = origins.filter((o) => /^https?:\/\//.test(o));
  await chrome.scripting.unregisterContentScripts({ ids: [INLINE_ID] }).catch(() => undefined);
  if (!matches.length) return;
  await chrome.scripting.registerContentScripts([{ id: INLINE_ID, matches, js: ["content.js"], allFrames: true, runAt: "document_idle", persistAcrossSessions: true }])
    .catch((e) => console.warn("Gee: couldn't turn on the in-box helper", e));
}
chrome.permissions.onAdded.addListener(() => { syncInline(); });
chrome.permissions.onRemoved.addListener(() => { syncInline(); });
chrome.runtime.onInstalled.addListener(async () => {
  await syncInline();
  // After an install or update, Chrome doesn't put the new Gee into pages already open,
  // and the old copy there is cut off. Put the new one into open tabs of allowed sites now.
  const { origins = [] } = await chrome.permissions.getAll();
  const matches = origins.filter((o) => /^https?:\/\//.test(o));
  if (!matches.length) return;
  const tabs = await chrome.tabs.query({ url: matches }).catch(() => [] as chrome.tabs.Tab[]);
  for (const t of tabs) {
    if (t.id === undefined || t.discarded) continue;
    chrome.scripting.executeScript({ target: { tabId: t.id, allFrames: true }, files: ["content.js"] }).catch(() => undefined);
  }
});
chrome.runtime.onStartup.addListener(() => { syncInline(); });

const plain = (e: unknown): InlineReply => {
  if (e instanceof ApiError) return e.signedOut ? { kind: "signed_out" } : { kind: "error", message: e.message };
  return { kind: "error", message: "Gee couldn't do that. Try again." };
};

/** Gee's offscreen recorder page ("Say it"), made when first needed. */
async function recorder() {
  const url = chrome.runtime.getURL("offscreen.html");
  const have = await chrome.runtime.getContexts?.({ contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT], documentUrls: [url] }).catch(() => []);
  if (have?.length) return;
  await chrome.offscreen.createDocument({ url, reasons: [chrome.offscreen.Reason.USER_MEDIA], justification: "Record the founder's spoken answer when they press Say it" })
    .catch((e) => { if (!/single offscreen/i.test(String(e?.message ?? e))) throw e; });
}

async function inline(msg: InlineRequest): Promise<InlineReply> {
  switch (msg.type) {
    case "gee:inline:suggest": {
      const s = await api.suggest({ question: msg.question, help: msg.help, field: msg.field, page_url: msg.page_url, top_url: msg.top_url });
      return { kind: "suggest", direct: s.direct, saved: s.saved ? { id: s.saved.id, answer: s.saved.answer } : null, can_draft: s.can_draft, missing: s.missing, basis: s.basis, gaps: s.gaps, pages: s.pages ?? [], funder: s.funder ?? null };
    }
    case "gee:inline:draft": {
      const r = await api.generate({ question: msg.question, help: msg.help, field: msg.field, page_url: msg.page_url, ...(msg.spoken ? { spoken: msg.spoken } : {}) }) as Generated | Insufficient;
      if (r.status === "insufficient_information") return { kind: "insufficient", message: r.message, missing: r.missing_information.map((m) => m.label), gaps: r.gaps ?? [] };
      const from = [...new Set(r.vault_sources.map((v) => (v.from ? `${v.label} (${v.from})` : v.label)))];
      return { kind: "draft", answer_id: r.answer_id, answer: r.generated_answer, character_count: r.character_count, word_count: r.word_count, from, pages: r.pages_used ?? [],
        missing: r.missing_information, gaps: r.gaps ?? [], warnings: r.verification_warnings.map((w) => w.message) };
    }
    case "gee:inline:voice-start": {
      await recorder();
      const r = await chrome.runtime.sendMessage({ target: "gee-offscreen", type: "start" }) as { ok: boolean; reason?: string };
      if (r?.ok) return { kind: "ok" };
      if (r?.reason === "denied") return { kind: "data", data: { needs_mic: true } };
      return { kind: "error", message: r?.reason === "no_mic" ? "Chrome can't find a microphone. Plug one in and try again." : "Gee is already listening in another box." };
    }
    case "gee:inline:voice-stop": {
      const r = await chrome.runtime.sendMessage({ target: "gee-offscreen", type: "stop" }) as { ok: boolean; audio?: string };
      if (!r?.ok || !r.audio) return { kind: "error", message: "Gee didn't get the recording. Try again." };
      const bytes = Uint8Array.from(atob(r.audio), (c) => c.charCodeAt(0));
      return { kind: "data", data: await api.transcribe(new Blob([bytes], { type: "audio/webm" }), msg.language) };
    }
    case "gee:inline:voice-cancel":
      await chrome.runtime.sendMessage({ target: "gee-offscreen", type: "cancel" }).catch(() => undefined);
      return { kind: "ok" };
    case "gee:inline:mic-allow":
      await chrome.tabs.create({ url: chrome.runtime.getURL("mic.html") });
      return { kind: "ok" };
    case "gee:inline:event":
      trackEvent(msg.name);
      return { kind: "ok" };
    case "gee:inline:capture":
      return { kind: "data", data: await api.capture({ text: msg.text, links: msg.links, page_url: msg.page_url, page_title: msg.page_title }) };
    case "gee:inline:capture-track":
      return { kind: "data", data: await api.captureTrack(msg.body) };
    case "gee:inline:explain":
      return { kind: "data", data: await api.explain({ text: msg.text, page_url: msg.page_url, page_title: msg.page_title, question: msg.question }) };
    case "gee:inline:investor-at":
      return { kind: "data", data: await api.investorAtPage(msg.page_url) };
    case "gee:inline:track-investor":
      return { kind: "data", data: await api.trackInvestor(msg.investor_id) };
    case "gee:inline:inserted":
      await api.insertLog({ answer_id: msg.answer_id ?? undefined, answer_text: msg.answer_text, matched: msg.matched }).catch(() => undefined);
      return { kind: "ok" };
    default:
      return { kind: "error", message: "Unknown request." };
  }
}

// Google sign-in started from the popup: Chrome's sign-in window closes the popup, so
// the worker runs it and stores the session; the popup (or the next one) picks it up.
chrome.runtime.onMessage.addListener((msg: { type?: string }, sender, send) => {
  if (msg?.type !== "gee:signin:google" || sender.id !== chrome.runtime.id || sender.tab || !sender.url?.startsWith(chrome.runtime.getURL(""))) return false;
  signInWithGoogle().then(() => send({ ok: true }), (e) => send(e instanceof NewAccountError ? { unfinished: true } : { error: String((e as Error)?.message ?? e) }));
  return true;
});

chrome.runtime.onMessage.addListener((msg: InlineRequest, sender, send) => {
  if (!msg || typeof msg.type !== "string" || !msg.type.startsWith("gee:inline:") || sender.id !== chrome.runtime.id || !sender.tab) return false;
  if (msg.type === "gee:inline:open-panel") {
    // must run inside the click that sent it (a user gesture), before any await
    chrome.sidePanel.open({ tabId: sender.tab.id! }).then(() => send({ kind: "ok" }),
      () => send({ kind: "error", message: "Click the Gee icon in your Chrome toolbar to open Gee." }));
    return true;
  }
  inline(msg).then(send, (e) => send(plain(e)));
  return true;
});
