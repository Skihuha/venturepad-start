// ── Gee service worker ──────────────────────────────────────────────────────
// Opens the side panel, offers "Write this answer with Gee" on answer boxes, and
// welcomes new installs. It holds no tokens and makes no API calls: the panel does.

const MENU_ID = "gee-write-answer";

chrome.runtime.onInstalled.addListener(async (details) => {
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => undefined);
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: MENU_ID, title: "Write this answer with Gee", contexts: ["editable"] });
  });
  if (details.reason === "install") {
    await chrome.storage.session.set({ "gee.welcome": true });
  }
});

chrome.runtime.onStartup.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => undefined);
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

