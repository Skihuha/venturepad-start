// ── MyGee service worker ──────────────────────────────────────────────────────
// Opens the side panel, offers "Write this answer with MyGee" on answer boxes,
// welcomes new installs, keeps MyGee in the answer boxes of sites the founder
// allowed, and makes the API calls for that in-box helper (the content script on
// the page never sees a token: it asks here, and this worker uses the founder's
// sign-in from extension storage).
import { api, ApiError, reportError, trackEvent } from "../lib/api";
import { reportCrashes } from "../lib/telemetry";
import { SITE_URL } from "../lib/config";

reportCrashes("worker");
import { NewAccountError, signInWithGoogle } from "../lib/auth";
import type { Generated, Insufficient } from "../lib/types";
import type { AssistSettings, InlineReply, InlineRequest } from "../shared/messages";

const MENU_ID = "gee-write-answer";
const EXPLAIN_ID = "gee-explain";
const CIRCLE_ID = "gee-circle";

// The toolbar icon (and Alt+G) opens MyGee's small popup (popup.html): MyGee on this
// site, the founder's files, and "Open the full MyGee panel" for anyone who wants it.
// The side panel never opens by itself.
const ownClick = () => chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => undefined);

chrome.runtime.onInstalled.addListener(async (details) => {
  await ownClick();
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: MENU_ID, title: "Write this answer with MyGee", contexts: ["editable"] });
    chrome.contextMenus.create({ id: EXPLAIN_ID, title: "Ask MyGee about this", contexts: ["selection"] });
    chrome.contextMenus.create({ id: CIRCLE_ID, title: "Circle with MyGee (add a person or fund to your tracker)", contexts: ["page", "link", "image"] });
  });
  if (details.reason === "install") {
    await chrome.storage.local.set({ "gee.installed_at": Date.now() });
    // the welcome tab: sign in, pin MyGee, try it on a practice form, the shortcuts
    await chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") }).catch(() => undefined);
  }
  // a short "why did you remove MyGee?" page (anonymous; one tap)
  try { chrome.runtime.setUninstallURL(`${SITE_URL}/gee/uninstalled?v=${chrome.runtime.getManifest().version}`); } catch { /* not in tests */ }
});

chrome.runtime.onStartup.addListener(() => { ownClick(); });

// ── MyGee's scout: "Ask MyGee about this" and "Circle with MyGee" ─────────────────
// The click (or Alt+Shift+C) grants activeTab, so MyGee can step into this page even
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
  if (command === "gee-fill" && tab?.id) fillTab(tab.id);
});

/** "Fill this application" (Alt+Shift+F, the popup, or "//fill"): every frame fills its own boxes. */
export async function fillTab(tabId: number) {
  // MyGee is declared on every site; a tab opened before MyGee was installed or updated has
  // no copy yet, so add one there and ask again.
  const sent = await chrome.tabs.sendMessage(tabId, { type: "gee:fill" }).then(() => true, () => false);
  if (sent) return;
  await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ["content.js"] }).catch(() => undefined);
  await chrome.tabs.sendMessage(tabId, { type: "gee:fill" }).catch(() => undefined);
}
chrome.runtime.onMessage.addListener((msg: { type?: string; tabId?: number }, sender, send) => {
  // only MyGee's own pages (the popup, the panel): never a web page's content script
  if (msg?.type !== "gee:fill-tab" || sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL("")) || typeof msg.tabId !== "number") return false;
  fillTab(msg.tabId).then(() => send({ ok: true }), () => send({ ok: false }));
  return true;
});

// ── Everyday events (options shown, an option picked, a shortcut used) ──────
// Sent at most once every 10 minutes per kind, with how many happened since, so a busy
// application doesn't spend the founder's per-minute request limit on counting.
async function sometimes(name: string, props: Record<string, string | number | boolean> = {}) {
  const k = `gee.ev.${name}`;
  const v = (await chrome.storage.session.get(k))[k] as { at: number; n: number } | undefined;
  const n = (v?.n ?? 0) + 1;
  if (v && Date.now() - v.at < 10 * 60_000) { await chrome.storage.session.set({ [k]: { at: v.at, n } }); return; }
  await chrome.storage.session.set({ [k]: { at: Date.now(), n: 0 } });
  trackEvent(name as Parameters<typeof trackEvent>[0], { ...props, n });
}

// ── First steps: what a new founder gets to, and how long it took ───────────
async function minutesSinceInstall(): Promise<number> {
  const v = await chrome.storage.local.get("gee.installed_at");
  let at = Number(v["gee.installed_at"]);
  if (!at) { at = Date.now(); await chrome.storage.local.set({ "gee.installed_at": at }); }
  return Math.max(0, Math.round((Date.now() - at) / 6000) / 10);
}
async function firstTime(flag: string, event: Parameters<typeof trackEvent>[0], props: Record<string, string | number | boolean> = {}) {
  const k = `gee.first.${flag}`;
  if ((await chrome.storage.local.get(k))[k]) return;
  await chrome.storage.local.set({ [k]: Date.now() });
  trackEvent(event, { ...props, after_min: await minutesSinceInstall() });
}
/** Signed in (any way): count the install once, and read the Vault files now so the first draft is quick. */
async function afterSignIn() {
  await firstTime("installed", "gee_installed");
  api.readVault().catch(() => undefined);
}
chrome.storage.onChanged.addListener((ch, area) => {
  if (area === "local" && ch["gee.auth"] && ch["gee.auth"].newValue && !ch["gee.auth"].oldValue) void afterSignIn();
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID || !tab?.id || tab.windowId === undefined) return;
  // Opening the panel must happen inside the click (a user gesture), before any await.
  const opening = chrome.sidePanel.open({ tabId: tab.id }).catch(() => undefined);
  const frameId = info.frameId ?? 0;
  let field: unknown = null;
  try {
    // The click granted activeTab for this tab, so MyGee may read it now.
    await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [frameId] }, files: ["content.js"] });
    field = await chrome.tabs.sendMessage(tab.id, { type: "gee:active" }, { frameId });
  } catch {
    field = null;
  }
  await chrome.storage.session.set({ "gee.pending": { tabId: tab.id, frameId, url: tab.url ?? "", field, at: Date.now() } });
  await opening;
});


// ── MyGee in the answer boxes ─────────────────────────────────────────────────
// Sites the founder allowed (Chrome's "Allow on this site" from MyGee's panel, or all
// sites) get the content script on every visit, in every frame, so MyGee appears when
// they click into a question. No allowed site: MyGee only runs where the founder
// opens it.
const INLINE_ID = "gee-inline";
async function syncInline() {
  // MyGee is declared for every site in the manifest (since 1.2.0), so the per-site
  // registration of older versions is only removed here.
  await chrome.scripting.unregisterContentScripts({ ids: [INLINE_ID] }).catch(() => undefined);
}
chrome.permissions.onAdded.addListener(() => { syncInline(); });
chrome.permissions.onRemoved.addListener(() => { syncInline(); });
chrome.runtime.onInstalled.addListener(async () => {
  await syncInline();
  // After an install or update, Chrome doesn't put the new MyGee into pages already open,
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
  return { kind: "error", message: "MyGee couldn't do that. Try again." };
};

/** MyGee's offscreen recorder page ("Say it"), made when first needed. */
async function recorder() {
  const url = chrome.runtime.getURL("offscreen.html");
  const have = await chrome.runtime.getContexts?.({ contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT], documentUrls: [url] }).catch(() => []);
  if (have?.length) return;
  await chrome.offscreen.createDocument({ url, reasons: [chrome.offscreen.Reason.USER_MEDIA], justification: "Record the founder's spoken answer when they press Say it" })
    .catch((e) => { if (!/single offscreen/i.test(String(e?.message ?? e))) throw e; });
}

/** The founder's answer-box switches (popup). Defaults: everything on. */
async function assistSettings(): Promise<AssistSettings> {
  const [l, sy] = await Promise.all([chrome.storage.local.get(["gee.inline.off"]), chrome.storage.sync.get(["gee.auto", "gee.autodraft", "gee.slash", "gee.scout.hidden"])]);
  return { auto: sy["gee.auto"] !== false, autodraft: sy["gee.autodraft"] !== false, slash: sy["gee.slash"] !== false,
    hidden: Array.isArray(sy["gee.scout.hidden"]) ? sy["gee.scout.hidden"] : [], paused: !!l["gee.inline.off"] };
}

async function inline(msg: InlineRequest): Promise<InlineReply> {
  switch (msg.type) {
    case "gee:inline:suggest": {
      const s = await api.suggest({ question: msg.question, help: msg.help, field: msg.field, page_url: msg.page_url, top_url: msg.top_url });
      return { kind: "suggest", direct: s.direct, saved: s.saved ? { id: s.saved.id, answer: s.saved.answer } : null, can_draft: s.can_draft, missing: s.missing, basis: s.basis, gaps: s.gaps, pages: s.pages ?? [], funder: s.funder ?? null };
    }
    case "gee:inline:draft": {
      const r = await api.generate({ question: msg.question, help: msg.help, field: msg.field, page_url: msg.page_url, ...(msg.spoken ? { spoken: msg.spoken } : {}),
        ...(msg.options ? { options: true } : {}), ...(msg.ahead ? { ahead: true } : {}) }) as Generated | Insufficient;
      if (r.status === "insufficient_information") return { kind: "insufficient", message: r.message, missing: r.missing_information.map((m) => m.label), gaps: r.gaps ?? [] };
      const from = [...new Set(r.vault_sources.map((v) => (v.from ? `${v.label} (${v.from})` : v.label)))];
      if (r.options?.length) {
        return { kind: "options", charged: !!r.charged, from, pages: r.pages_used ?? [], gaps: r.gaps ?? [],
          options: r.options.map((o) => ({ style: o.style, label: o.label, answer_id: o.answer_id, answer: o.answer, character_count: o.character_count, word_count: o.word_count,
            within_limit: o.within_limit, warnings: o.warnings.map((w) => w.message), missing: o.missing_information })) };
      }
      return { kind: "draft", answer_id: r.answer_id, answer: r.generated_answer, character_count: r.character_count, word_count: r.word_count, from, pages: r.pages_used ?? [],
        missing: r.missing_information, gaps: r.gaps ?? [], warnings: r.verification_warnings.map((w) => w.message) };
    }
    case "gee:inline:voice-start": {
      await recorder();
      const r = await chrome.runtime.sendMessage({ target: "gee-offscreen", type: "start" }) as { ok: boolean; reason?: string };
      if (r?.ok) return { kind: "ok" };
      if (r?.reason === "denied") return { kind: "data", data: { needs_mic: true } };
      return { kind: "error", message: r?.reason === "no_mic" ? "Chrome can't find a microphone. Plug one in and try again." : "MyGee is already listening in another box." };
    }
    case "gee:inline:voice-stop": {
      const r = await chrome.runtime.sendMessage({ target: "gee-offscreen", type: "stop" }) as { ok: boolean; audio?: string };
      if (!r?.ok || !r.audio) return { kind: "error", message: "MyGee didn't get the recording. Try again." };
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
      if (msg.name === "gee_help_shown") await firstTime("help", "gee_first_help", msg.props);
      else if (msg.name === "gee_inserted_inline") await firstTime("insert", "gee_first_insert", msg.props);
      else if (msg.name === "gee_application_filled") { trackEvent(msg.name, msg.props); await firstTime("filled", "gee_application_filled", { ...msg.props, first: true }); }
      else await sometimes(msg.name, msg.props);
      return { kind: "ok" };
    case "gee:inline:crash":
      reportError("content", msg.code, String(msg.message ?? "").slice(0, 200));
      return { kind: "ok" };
    case "gee:inline:settings":
      return { kind: "data", data: await assistSettings() };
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
    case "gee:inline:inserted": {
      const r = await api.insertLog({ answer_id: msg.answer_id ?? undefined, answer_text: msg.answer_text, matched: msg.matched }).catch(() => undefined);
      // the last few answers the founder used go with their feedback
      const got = await chrome.storage.local.get(["gee.feedback.asked", "gee.feedback.recent"]);
      const recent = [...(msg.answer_id ? [msg.answer_id] : []), ...((got["gee.feedback.recent"] as string[] | undefined) ?? [])].filter((x, i, a) => a.indexOf(x) === i).slice(0, 10);
      await chrome.storage.local.set({ "gee.feedback.recent": recent });
      // each round is shown once; Fill this application never stops to ask
      const round = r?.ask_feedback ? r.feedback_round ?? 0 : 0;
      const asked = Number(got["gee.feedback.asked"] ?? 0);
      if (msg.ask !== false && round > asked) {
        await chrome.storage.local.set({ "gee.feedback.asked": round });
        return { kind: "feedback", round, answer_ids: recent.slice(0, 5) };
      }
      return { kind: "ok" };
    }
    case "gee:inline:feedback":
      await api.answerFeedback(msg.body);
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
      () => send({ kind: "error", message: "Click the MyGee icon in your Chrome toolbar to open MyGee." }));
    return true;
  }
  inline(msg).then(send, (e) => send(plain(e)));
  return true;
});
