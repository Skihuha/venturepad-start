// ── Gee service worker ──────────────────────────────────────────────────────
// Opens the side panel, offers "Write this answer with Gee" on answer boxes,
// welcomes new installs, keeps Gee in the answer boxes of sites the founder
// allowed, and makes the API calls for that in-box helper (the content script on
// the page never sees a token: it asks here, and this worker uses the founder's
// sign-in from extension storage).
import { api, ApiError } from "../lib/api";
import type { Generated, Insufficient } from "../lib/types";
import type { InlineReply, InlineRequest } from "../shared/messages";

const MENU_ID = "gee-write-answer";

// Gee opens its own panel on the toolbar click (and Alt+G). Letting Chrome open it
// (openPanelOnActionClick) doesn't grant activeTab, so Gee couldn't read the page the
// founder clicked on. Handled here, the click both opens the panel and grants the tab.
const ownClick = () => chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => undefined);

chrome.action.onClicked.addListener((tab) => {
  if (tab.windowId === undefined) return;
  // Opening the panel must happen inside the click (a user gesture), before any await.
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => undefined);
  // tells an open panel this tab may now be read
  chrome.storage.session.set({ "gee.clicked": { tabId: tab.id ?? null, at: Date.now() } }).catch(() => undefined);
});

chrome.runtime.onInstalled.addListener(async (details) => {
  await ownClick();
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: MENU_ID, title: "Write this answer with Gee", contexts: ["editable"] });
  });
  if (details.reason === "install") {
    await chrome.storage.session.set({ "gee.welcome": true });
  }
});

chrome.runtime.onStartup.addListener(() => { ownClick(); });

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
chrome.runtime.onInstalled.addListener(() => { syncInline(); });
chrome.runtime.onStartup.addListener(() => { syncInline(); });

const plain = (e: unknown): InlineReply => {
  if (e instanceof ApiError) return e.signedOut ? { kind: "signed_out" } : { kind: "error", message: e.message };
  return { kind: "error", message: "Gee couldn't do that. Try again." };
};

async function inline(msg: InlineRequest): Promise<InlineReply> {
  switch (msg.type) {
    case "gee:inline:suggest": {
      const s = await api.suggest({ question: msg.question, help: msg.help, field: msg.field, page_url: msg.page_url });
      return { kind: "suggest", direct: s.direct, saved: s.saved ? { id: s.saved.id, answer: s.saved.answer } : null, can_draft: s.can_draft, missing: s.missing, basis: s.basis, gaps: s.gaps };
    }
    case "gee:inline:draft": {
      const r = await api.generate({ question: msg.question, help: msg.help, field: msg.field, page_url: msg.page_url }) as Generated | Insufficient;
      if (r.status === "insufficient_information") return { kind: "insufficient", message: r.message, missing: r.missing_information.map((m) => m.label), gaps: r.gaps ?? [] };
      const from = [...new Set(r.vault_sources.map((v) => (v.from ? `${v.label} (${v.from})` : v.label)))];
      return { kind: "draft", answer_id: r.answer_id, answer: r.generated_answer, character_count: r.character_count, word_count: r.word_count, from,
        missing: r.missing_information, gaps: r.gaps ?? [], warnings: r.verification_warnings.map((w) => w.message) };
    }
    case "gee:inline:inserted":
      await api.insertLog({ answer_id: msg.answer_id ?? undefined, answer_text: msg.answer_text, matched: msg.matched }).catch(() => undefined);
      return { kind: "ok" };
    default:
      return { kind: "error", message: "Unknown request." };
  }
}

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
