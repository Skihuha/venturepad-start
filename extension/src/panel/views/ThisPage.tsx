// The page the founder is on: get access, read it, classify it, then analyse the
// opportunity and/or help with its questions.
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { activeTab, formPlatform, frameIdFor, hasSiteAccess, requestFrameAccess, requestSiteAccess, send, unsupportedReason } from "../../lib/tabs";
import type { Analysis, DetectedQuestion, Me, PageAnalysis, Snapshot } from "../../lib/types";
import { Busy, ErrorBox, Gee, Notice, useAction } from "../ui";
import { AnalysisView } from "./Analysis";
import { AnswerCard, type FieldTarget } from "./AnswerCard";
import { canUseAi, canUsePremium } from "./Gate";

interface Pending { tabId: number; frameId: number; url: string; field: { field_id: string } | null; at: number }
type Access = "checking" | "needed" | "ok";

export function ThisPage({ me, onUsed }: { me: Me; onUsed: () => void }) {
  const [tab, setTab] = useState<chrome.tabs.Tab | null>(null);
  const [access, setAccess] = useState<Access>("checking");
  const [page, setPage] = useState<{ snap: Snapshot; info: PageAnalysis } | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [questions, setQuestions] = useState<DetectedQuestion[] | null>(null);
  const [focusField, setFocusField] = useState<string | null>(null);
  const [frame, setFrame] = useState(0);
  const [changed, setChanged] = useState(false);
  const [stepNote, setStepNote] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const premium = canUsePremium(me.entitlement);
  const ai = canUseAi(me.entitlement);
  const target: FieldTarget | null = tab?.id !== undefined ? { tabId: tab.id, frameId: frame } : null;

  const reset = () => { setPage(null); setAnalysis(null); setQuestions(null); setChanged(false); setFocusField(null); setFrame(0); };

  const read = useAction(async (t: chrome.tabs.Tab, frameId: number = 0) => {
    if (!t.id || !t.url || unsupportedReason(t.url)) return;
    let snap: Snapshot;
    try {
      snap = await send<Snapshot>({ tabId: t.id, frameId: 0 }, { type: "gee:snapshot" });
      // a form in a frame: its questions, with the page around it for the details
      if (frameId !== 0) snap = joinFrame(snap, await send<Snapshot>({ tabId: t.id, frameId }, { type: "gee:snapshot" }));
    } catch (e) {
      if ((e as Error).message === "no_access") { setAccess("needed"); return; }
      throw e;
    }
    setAccess("ok");
    const info = await api.pageAnalyse(snap);
    setPage({ snap, info });
    return snap;
  });

  const refreshTab = useCallback(async (force = false) => {
    const t = await activeTab();
    setTab((old) => {
      if (force || old?.id !== t?.id || old?.url !== t?.url) { reset(); setAccess("checking"); }
      return t;
    });
    return t;
  }, []);

  // a toolbar click (or Alt+G) while the panel is open: that tab may be read now
  useEffect(() => {
    const onCh = (ch: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === "session" && ch["gee.clicked"]?.newValue) refreshTab(true);
    };
    chrome.storage.onChanged.addListener(onCh);
    return () => chrome.storage.onChanged.removeListener(onCh);
  }, [refreshTab]);

  // first open, tab switches and navigations
  useEffect(() => {
    refreshTab();
    const onAct = () => refreshTab();
    const onUpd = (_id: number, ch: chrome.tabs.TabChangeInfo, t: chrome.tabs.Tab) => { if (t.active && (ch.url || ch.status === "complete")) refreshTab(); };
    chrome.tabs.onActivated.addListener(onAct);
    chrome.tabs.onUpdated.addListener(onUpd);
    const onMsg = (m: { type?: string }, sender: chrome.runtime.MessageSender) => {
      if (m?.type === "gee:fields-changed" && sender.tab?.id === tab?.id) setChanged(true);
    };
    chrome.runtime.onMessage.addListener(onMsg);
    return () => { chrome.tabs.onActivated.removeListener(onAct); chrome.tabs.onUpdated.removeListener(onUpd); chrome.runtime.onMessage.removeListener(onMsg); };
  }, [refreshTab, tab?.id]);

  // read the page once Gee may (activeTab from the toolbar click, or a site permission)
  useEffect(() => {
    if (!tab?.url || unsupportedReason(tab.url) || access !== "checking" || page || read.busy || !premium) return;
    read.run(tab);
  }, [tab, access, page, premium]); // eslint-disable-line react-hooks/exhaustive-deps

  // Gee reads the founder's deck/plan/financial model ahead of time (free, once per
  // file version), so the first answer in a box doesn't wait for it
  useEffect(() => {
    if (!premium) return;
    (async () => {
      const last = (await chrome.storage.session.get("gee.vault-read"))["gee.vault-read"] as number | undefined;
      if (last && Date.now() - last < 30 * 60_000) return; // at most every 30 minutes
      await chrome.storage.session.set({ "gee.vault-read": Date.now() });
      await api.readVault().catch(() => undefined);
    })();
  }, [premium]);

  // "Write this answer with Gee" from the right-click menu
  useEffect(() => {
    const take = async () => {
      const p = (await chrome.storage.session.get("gee.pending"))["gee.pending"] as Pending | undefined;
      if (!p || Date.now() - p.at > 5 * 60_000) return;
      await chrome.storage.session.remove("gee.pending");
      const t = await refreshTab();
      if (!t || t.id !== p.tabId) return;
      setFrame(p.frameId);
      setFocusField(p.field?.field_id ?? null);
      const snap = await read.run(t, p.frameId);
      if (snap) await detect.run(snap, p.frameId);
    };
    take();
    const onCh = (ch: Record<string, chrome.storage.StorageChange>, area: string) => { if (area === "session" && ch["gee.pending"]?.newValue) take(); };
    chrome.storage.onChanged.addListener(onCh);
    return () => chrome.storage.onChanged.removeListener(onCh);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // forms from sites Chrome already lets Gee into (the form builders allowed at install) need no permission line
  const [granted, setGranted] = useState<Set<string>>(new Set());
  const formOrigins = (page?.info.embedded_forms ?? []).map((f) => f.origin).join(",");
  useEffect(() => {
    (async () => {
      const ok = new Set<string>();
      for (const o of formOrigins.split(",").filter(Boolean)) if (await chrome.permissions.contains({ origins: [`${o}/*`] }).catch(() => false)) ok.add(o);
      setGranted(ok);
    })();
  }, [formOrigins]);

  const openFrame = useAction(async (origin: string) => {
    if (!tab?.id) return;
    const host = (() => { try { return new URL(origin).host; } catch { return origin; } })();
    if (!(await requestFrameAccess(origin))) throw new Error(`Gee needs your permission to read the form from ${host}.`);
    const fid = await frameIdFor(tab.id, origin);
    if (fid === null) throw new Error(`Gee couldn't find the ${host} form on this page. Scroll to it so it loads, then try again.`);
    setFrame(fid); setQuestions(null); setAnalysis(null);
    await read.run(tab, fid);
  });

  const allow = useAction(async () => {
    if (!tab?.url) return;
    const ok = await requestSiteAccess(tab.url);
    if (!ok) throw new Error("Gee needs your permission to read this site. You can allow it any time.");
    setAccess("checking"); await read.run(tab);
  });

  const analyse = useAction(async (force: boolean = false) => {
    if (!page) return;
    abort.current?.abort();
    abort.current = new AbortController();
    const a = await api.analyse(page.snap, force, abort.current.signal);
    onUsed();
    setAnalysis(a);
  });

  const detect = useAction(async (snap?: Snapshot, frameId?: number) => {
    const s = snap ?? page?.snap;
    if (!s || !tab?.id) return;
    const d = await api.detect(s, analysis?.application_id);
    setQuestions(d.questions);
    setChanged(false);
    await send({ tabId: tab.id, frameId: frameId ?? frame }, { type: "gee:watch", on: true }).catch(() => undefined);
  });

  const reread = async () => {
    if (!tab) return;
    const snap = await read.run(tab, frame);
    if (snap && questions) await detect.run(snap);
  };

  // multi-step forms: when the questions on the page change, read them again by
  // themselves (free: reading and finding questions use no Gee uses)
  useEffect(() => {
    if (!changed || read.busy || detect.busy) return;
    setChanged(false);
    const hadQuestions = !!questions;
    reread().then(() => { if (hadQuestions) setStepNote(true); });
  }, [changed]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = useAction(async () => {
    if (!tab?.id) return;
    const f = await send<{ field_id: string } | null>({ tabId: tab.id, frameId: frame }, { type: "gee:pick" });
    if (!f) return;
    setFocusField(f.field_id);
    const snap = await read.run(tab, frame);
    if (snap) await detect.run(snap);
  });

  // ── render ──
  if (!tab) return <main><Busy label="Looking at your tab…" /></main>;
  // Chrome hides a tab's address until Gee is given that tab (toolbar click, Alt+G,
  // right-click menu) or that site.
  if (!tab.url) return (
    <main>
      <Gee>I can't see this tab yet. Click my icon in the toolbar (or press Alt+G) on the funding page, and I'll read it straight away.</Gee>
      <Notice tone="info">Gee only reads a page when you ask, or on sites you chose to keep Gee on. Chrome forgets a one-time permission when the page changes, so after you move to another page, click my icon again.</Notice>
    </main>
  );
  const unsupported = unsupportedReason(tab.url);
  if (unsupported) return <main><Gee>Open a funding opportunity or an application form, and I'll read it with you.</Gee><Notice tone="info">{unsupported}</Notice></main>;
  const host = (() => { try { return new URL(tab.url!).host; } catch { return "this site"; } })();

  const ordered = questions && focusField ? [...questions].sort((a, b) => (a.field_id === focusField ? -1 : b.field_id === focusField ? 1 : 0)) : questions;

  return (
    <main>
      {!premium && <Notice tone="info">Gee reads pages and writes answers for accounts whose package includes Gee.</Notice>}

      {premium && access === "needed" && (
        <div className="card col">
          <Gee>I can't read {host} yet. Allow me on this site and I'll only read it when you ask.</Gee>
          <button className="btn primary" onClick={() => allow.run()} disabled={allow.busy}>Allow Gee on {host}</button>
          <p className="muted small">Or click Gee's toolbar icon while you're on the page. You can remove access in Chrome's extension settings.</p>
          <ErrorBox error={allow.error} />
        </div>
      )}

      {read.busy && <Busy label="Reading this page…" />}
      <ErrorBox error={read.error} onRetry={() => read.run(tab, frame)} />

      {page && (
        <div className="card col">
          <div className="spread">
            <strong style={{ fontSize: 14 }}>{page.snap.title || host}</strong>
            <button className="link" onClick={reread}>Read again</button>
          </div>
          <p className="muted">
            {page.info.kind === "opportunity_with_form" && "This looks like a funding opportunity with an application form."}
            {page.info.kind === "opportunity" && "This looks like a funding opportunity."}
            {page.info.kind === "application_form" && `This looks like an application form (${page.info.form.questions} questions).`}
            {page.info.kind === "none" && "This page doesn't look like a funding opportunity or an application form."}
          </p>
          {page.info.deadline.passed && <Notice tone="bad">The deadline on this page has passed.</Notice>}
          {page.info.embedded_forms.map((f, i) => {
            const fhost = (() => { try { return new URL(f.origin).host; } catch { return f.origin; } })();
            const name = formPlatform(f.origin);
            return (
              <Notice key={i} tone="info">
                The application form on this page {name === fhost ? `comes from ${fhost}` : `is ${/^[AEIOU]/.test(name) ? "an" : "a"} ${name} form (${fhost})`}. {granted.has(f.origin) ? "Gee can read it now." : `Gee can read it once you allow ${fhost}.`}
                <div><button className="btn primary" disabled={openFrame.busy} onClick={() => openFrame.run(f.origin)}>{openFrame.busy ? "Reading the form…" : `Read the ${name === fhost ? "form" : `${name} form`}`}</button></div>
              </Notice>
            );
          })}
          {openFrame.error ? <Notice tone="bad">{(openFrame.error as Error).message}</Notice> : null}
          <div className="row">
            {page.info.kind !== "none" && !analysis && (
              <button className="btn primary" disabled={!ai || analyse.busy} onClick={() => analyse.run(false)}>Check this opportunity (1 use)</button>
            )}
            {(page.info.form.questions > 0 || page.info.kind !== "none") && !questions && (
              <button className="btn" disabled={detect.busy} onClick={() => detect.run()}>{detect.busy ? "Finding questions…" : "Help with the questions"}</button>
            )}
          </div>
          {analyse.busy && <div className="row"><Busy label="Gee is reading the opportunity…" /><button className="link" onClick={() => abort.current?.abort()}>Cancel</button></div>}
          <ErrorBox error={analyse.error} onRetry={() => analyse.run(false)} />
          <ErrorBox error={detect.error} onRetry={() => detect.run()} />
        </div>
      )}

      {page && premium && (page.info.form.questions > 0 || page.info.embedded_forms.length > 0) && tab.url && <InBox url={tab.url} host={host} />}

      {analysis?.status === "no_opportunity" && <Notice tone="info">{analysis.message}</Notice>}
      {analysis?.status === "analysed" && (
        <>
          <AnalysisView a={analysis} canPremium={premium} />
          {analysis.cached && <button className="link" disabled={!ai} onClick={() => analyse.run(true)}>Check again from scratch (1 use)</button>}
        </>
      )}

      {ordered && target && (
        <div className="card col">
          <div className="spread">
            <h2>Questions ({ordered.length})</h2>
            <button className="link" onClick={() => pick.run()}>Choose a box on the page</button>
          </div>
          {stepNote && <Notice tone="info">The form moved on, so Gee read the new questions. Press Next on the form yourself when you're ready; Gee never does.</Notice>}
          {ordered.length === 0 && <p className="muted">Gee didn't find any questions to answer here. If the form is on another page or step, open it and press Read again.</p>}
          <ErrorBox error={pick.error} />
          {ordered.map((q) => (
            <AnswerCard key={`${q.field_id}:${q.question}`} q={q} pageField={page?.snap.fields.find((f) => f.field_id === q.field_id)} target={target} applicationId={analysis?.application_id} opportunityId={analysis?.opportunity_id}
              canAi={ai} canPremium={premium} onUsed={onUsed} startOpen={q.field_id === focusField} />
          ))}
          <p className="muted small">Gee never presses submit. When every answer is in, check the form and submit it yourself.</p>
        </div>
      )}
    </main>
  );
}

/** Gee in the answer boxes: works on this page now; "keep" makes it come back on every visit. */
function InBox({ url, host }: { url: string; host: string }) {
  const [kept, setKept] = useState<boolean | null>(null);
  useEffect(() => { hasSiteAccess(url).then(setKept).catch(() => setKept(false)); }, [url]);
  const keep = useAction(async () => {
    if (!(await requestSiteAccess(url))) throw new Error(`Chrome didn't allow it. You can try again any time.`);
    setKept(true);
  });
  return (
    <div className="card col">
      <Gee>Click into any question on the page and I'll be right there in the box: your details from your Vault and deck, or a draft to edit. Nothing goes in until you click Insert.</Gee>
      {kept === false && (
        <>
          <button className="btn" onClick={() => keep.run()} disabled={keep.busy}>Keep Gee in the answer boxes on {host}</button>
          <p className="muted small">Without this, Gee is in the boxes on this page only, until you leave it.</p>
        </>
      )}
      {kept && <p className="muted small">Gee is in the answer boxes on {host} every time you visit. Turn this off in Account.</p>}
      <ErrorBox error={keep.error} />
    </div>
  );
}

/** The page plus the form in one of its frames. Questions come from the frame only,
 *  because answers are inserted into that frame. */
function joinFrame(top: Snapshot, inner: Snapshot): Snapshot {
  const origin = (() => { try { return new URL(inner.url).origin; } catch { return ""; } })();
  return {
    ...top,
    main_text: `${top.main_text}\n\n${inner.main_text}`.slice(0, 80_000),
    headings: [...top.headings, ...inner.headings].slice(0, 80),
    sections: [...top.sections, ...inner.sections].slice(0, 60),
    fields: inner.fields.map((f) => ({ ...f, frame: f.frame ?? origin })).slice(0, 150),
    iframes: top.iframes.map((i) => (i.origin === origin ? { ...i, readable: true } : i)),
    links_accepted_hint: top.links_accepted_hint || inner.links_accepted_hint,
  };
}
