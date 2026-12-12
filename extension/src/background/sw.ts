// ── Gee service worker ──────────────────────────────────────────────────────
// Opens the side panel, offers "Write this answer with Gee" on answer boxes, and
// welcomes new installs. It holds no tokens and makes no API calls: the panel does.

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

