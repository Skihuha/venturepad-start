import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { VERSION } from "../../lib/config";
import type { FactsView, Me, MemoryMatch, SessionRow } from "../../lib/types";
import { Busy, Confirm, ErrorBox, fmtDate, Notice, openSite, useAction } from "../ui";
import { YourFiles } from "./Files";
import { Team } from "./Team";
import { canUsePremium } from "./Gate";

const STATE_LABEL: Record<string, string> = {
  active: "MyGee is on", free: "Free uses", allowance_used: "All MyGee uses spent", no_subscription: "No package", expired: "Package ended", no_entitlement: "Package doesn't include MyGee", suspended: "Suspended",
};

export function Account({ me, onSignOut, onRefresh }: { me: Me; onSignOut: () => void; onRefresh: () => void }) {
  const e = me.entitlement;
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [facts, setFacts] = useState<FactsView | null>(null);
  const [memory, setMemory] = useState<MemoryMatch[] | null>(null);
  const [forget, setForget] = useState<MemoryMatch | null>(null);
  const loadSessions = useAction(async () => setSessions((await api.sessions()).items));
  const loadFacts = useAction(async () => setFacts(await api.facts()));
  const loadMemory = useAction(async () => setMemory((await api.searchMemory("")).items));
  const revoke = useAction(async (id: string) => { await api.revokeSession(id); await loadSessions.run(); });
  const remove = useAction(async (id: string) => { setForget(null); await api.deleteMemory(id); await loadMemory.run(); });
  const [answers, setAnswers] = useState<{ drafted: number; reused: number } | null>(null);
  useEffect(() => { loadSessions.run(); onRefresh(); api.usage().then((u) => setAnswers(u.answers ?? null)).catch(() => undefined); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <main>
      <div className="card col">
        <h2>{me.user.name || me.user.email}</h2>
        {me.user.name && <p className="muted">{me.user.email}</p>}
        <div className="row"><span className={`pill ${e.state === "active" ? "good" : "warn"}`}>{STATE_LABEL[e.state] ?? e.state}</span></div>
        {e.package && <p className="small">Package: {e.package.name}, until {fmtDate(e.package.ends_at)}. Packages are one-off; nothing renews automatically.</p>}
        {e.free && e.state === "free" && <p className="small">Free MyGee uses: {e.free.used} of {e.free.allowance} used, {e.free.remaining} left. One application counts as one use.</p>}
        {e.uses && <p className="small">MyGee uses: {e.uses.used} of {e.uses.allowance} used, {e.uses.remaining} left.</p>}
        {e.message && <p className="small">{e.message}</p>}
        {answers && answers.reused > 0 && <Notice tone="good">Last 30 days: {answers.reused} saved {answers.reused === 1 ? "answer" : "answers"} reused at no charge, {answers.drafted} new.</Notice>}
        <button className="btn ghost" onClick={() => openSite("/credits?need=gee")}>Packages on VenturePrep</button>
      </div>

      <YourFiles canUpload={canUsePremium(me.entitlement)} />
      <InBoxSettings />
      <Team />

      <div className="card col">
        <div className="spread"><h3>Your Vault facts</h3><button className="link" onClick={() => loadFacts.run()}>{facts ? "Refresh" : "Show"}</button></div>
        {loadFacts.busy && <Busy label="Loading…" />}
        <ErrorBox error={loadFacts.error} />
        {facts && (
          <>
            {facts.conflicts.map((c) => <p key={c.key} className="small" style={{ color: "var(--red)" }}>Different values for {c.label.toLowerCase()}: {c.values.map((v) => v.value).join(" vs ")}</p>)}
            <ul className="plain">{facts.facts.slice(0, 40).map((f) => (
              <li key={f.id}>{f.label}: {f.value.slice(0, 120)}<span className="muted small">{f.from ? ` · from ${f.from}` : ""}{f.outdated ? " · may be out of date" : ""}{f.verification !== "verified" ? " · not verified" : ""}</span></li>
            ))}</ul>
            <button className="btn ghost" onClick={() => openSite("/project")}>Edit in Founder Vault</button>
          </>
        )}
      </div>

      <div className="card col">
        <div className="spread"><h3>My saved answers</h3><button className="link" onClick={() => loadMemory.run()}>{memory ? "Refresh" : "Show"}</button></div>
        {loadMemory.busy && <Busy label="Loading…" />}
        <ErrorBox error={loadMemory.error ?? remove.error} />
        {memory && memory.length === 0 && <p className="muted">Answers you save after writing them appear here, and MyGee offers them again for similar questions.</p>}
        {memory && memory.slice(0, 20).map((m) => (
          <div key={m.id} className="card tight col">
            <strong className="small">{m.question}</strong>
            <span className="small" style={{ whiteSpace: "pre-wrap" }}>{m.answer.slice(0, 400)}{m.answer.length > 400 ? "…" : ""}</span>
            <button className="link" onClick={() => setForget(m)}>Delete</button>
          </div>
        ))}
      </div>

      <div className="card col">
        <h3>Where you're signed in to MyGee</h3>
        {loadSessions.busy && !sessions && <Busy label="Loading…" />}
        <ErrorBox error={loadSessions.error ?? revoke.error} />
        {sessions?.filter((s) => !s.revoked_at).map((s) => (
          <div key={s.id} className="spread">
            <span className="small">{s.device_label}{s.current ? " (this one)" : ""}<br /><span className="muted">Last used {fmtDate(s.last_seen_at)}</span></span>
            {!s.current && <button className="btn danger" onClick={() => revoke.run(s.id)}>Sign out</button>}
          </div>
        ))}
      </div>

      <button className="btn ghost" onClick={onSignOut}>Sign out of MyGee</button>
      <p className="muted small">MyGee {VERSION} · <button className="link" onClick={() => openSite("/privacy")}>Privacy</button> · <button className="link" onClick={() => openSite("/terms")}>Terms</button></p>

      {forget && (
        <Confirm title="Delete this saved answer?" danger confirmLabel="Delete" onCancel={() => setForget(null)} onConfirm={() => remove.run(forget.id)}>
          <p className="muted">{forget.question}</p>
        </Confirm>
      )}
    </main>
  );
}

/** MyGee in the answer boxes: on/off, and the sites where it comes back by itself. */
function InBoxSettings() {
  const [on, setOn] = useState(true);
  const [sites, setSites] = useState<string[]>([]);
  const load = async () => {
    const v = await chrome.storage.local.get("gee.inline.off");
    setOn(!v["gee.inline.off"]);
    const { origins = [] } = await chrome.permissions.getAll();
    setSites(origins.filter((o) => /^https?:\/\//.test(o)));
  };
  useEffect(() => { load(); }, []);
  const toggle = async () => {
    if (on) await chrome.storage.local.set({ "gee.inline.off": true }); else await chrome.storage.local.remove("gee.inline.off");
    setOn(!on);
  };
  const drop = async (o: string) => { await chrome.permissions.remove({ origins: [o] }); await load(); };
  const label = (o: string) => (o === "https://*/*" || o === "http://*/*" ? "All websites" : o.replace(/^https?:\/\//, "").replace(/\/\*$/, ""));
  return (
    <div className="card col">
      <h3>MyGee in answer boxes</h3>
      <label className="row small" style={{ alignItems: "center", minHeight: 40 }}>
        <input type="checkbox" checked={on} onChange={toggle} style={{ width: 20, height: 20 }} /> Show MyGee when I click into an application question
      </label>
      {sites.length > 0 ? (
        <>
          <p className="muted small">MyGee comes back by itself on:</p>
          {sites.map((o) => (
            <div key={o} className="spread"><span className="small">{label(o)}</span><button className="btn ghost" onClick={() => drop(o)}>Remove</button></div>
          ))}
        </>
      ) : <p className="muted small">MyGee appears in the boxes of a page when you open MyGee on it. On a form's page, choose "Keep MyGee in the answer boxes" to have it come back by itself.</p>}
    </div>
  );
}
