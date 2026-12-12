import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { VERSION } from "../../lib/config";
import type { FactsView, Me, MemoryMatch, SessionRow } from "../../lib/types";
import { Busy, Confirm, ErrorBox, fmtDate, openSite, useAction } from "../ui";

const STATE_LABEL: Record<string, string> = {
  active: "Gee is on", allowance_used: "All Gee uses spent", no_subscription: "No package", expired: "Package ended", no_entitlement: "Package doesn't include Gee", suspended: "Suspended",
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
  useEffect(() => { loadSessions.run(); onRefresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <main>
      <div className="card col">
        <h2>{me.user.name || me.user.email}</h2>
        {me.user.name && <p className="muted">{me.user.email}</p>}
        <div className="row"><span className={`pill ${e.state === "active" ? "good" : "warn"}`}>{STATE_LABEL[e.state] ?? e.state}</span></div>
        {e.package && <p className="small">Package: {e.package.name}, until {fmtDate(e.package.ends_at)}. Packages are one-off; nothing renews automatically.</p>}
        {e.uses && <p className="small">Gee uses: {e.uses.used} of {e.uses.allowance} used, {e.uses.remaining} left.</p>}
        {e.message && <p className="small">{e.message}</p>}
        <button className="btn ghost" onClick={() => openSite("/credits")}>Packages on VenturePrep</button>
      </div>

      <div className="card col">
        <div className="spread"><h3>Your Vault facts</h3><button className="link" onClick={() => loadFacts.run()}>{facts ? "Refresh" : "Show"}</button></div>
        {loadFacts.busy && <Busy label="Loading…" />}
        <ErrorBox error={loadFacts.error} />
        {facts && (
          <>
            {facts.conflicts.map((c) => <p key={c.key} className="small" style={{ color: "var(--red)" }}>Different values for {c.label.toLowerCase()}: {c.values.map((v) => v.value).join(" vs ")}</p>)}
            <ul className="plain">{facts.facts.slice(0, 40).map((f) => (
              <li key={f.id}>{f.label}: {f.value.slice(0, 120)}<span className="muted small">{f.outdated ? " · may be out of date" : ""}{f.verification !== "verified" ? " · not verified" : ""}</span></li>
            ))}</ul>
            <button className="btn ghost" onClick={() => openSite("/project")}>Edit in Founder Vault</button>
          </>
        )}
      </div>

      <div className="card col">
        <div className="spread"><h3>My saved answers</h3><button className="link" onClick={() => loadMemory.run()}>{memory ? "Refresh" : "Show"}</button></div>
        {loadMemory.busy && <Busy label="Loading…" />}
        <ErrorBox error={loadMemory.error ?? remove.error} />
        {memory && memory.length === 0 && <p className="muted">Answers you save after writing them appear here, and Gee offers them again for similar questions.</p>}
        {memory && memory.slice(0, 20).map((m) => (
          <div key={m.id} className="card tight col">
            <strong className="small">{m.question}</strong>
            <span className="small" style={{ whiteSpace: "pre-wrap" }}>{m.answer.slice(0, 400)}{m.answer.length > 400 ? "…" : ""}</span>
            <button className="link" onClick={() => setForget(m)}>Delete</button>
          </div>
        ))}
      </div>

      <div className="card col">
        <h3>Where you're signed in to Gee</h3>
        {loadSessions.busy && !sessions && <Busy label="Loading…" />}
        <ErrorBox error={loadSessions.error ?? revoke.error} />
        {sessions?.filter((s) => !s.revoked_at).map((s) => (
          <div key={s.id} className="spread">
            <span className="small">{s.device_label}{s.current ? " (this one)" : ""}<br /><span className="muted">Last used {fmtDate(s.last_seen_at)}</span></span>
            {!s.current && <button className="btn danger" onClick={() => revoke.run(s.id)}>Sign out</button>}
          </div>
        ))}
      </div>

      <button className="btn ghost" onClick={onSignOut}>Sign out of Gee</button>
      <p className="muted small">Gee {VERSION} · <button className="link" onClick={() => openSite("/privacy")}>Privacy</button> · <button className="link" onClick={() => openSite("/terms")}>Terms</button></p>

      {forget && (
        <Confirm title="Delete this saved answer?" danger confirmLabel="Delete" onCancel={() => setForget(null)} onConfirm={() => remove.run(forget.id)}>
          <p className="muted">{forget.question}</p>
        </Confirm>
      )}
    </main>
  );
}
