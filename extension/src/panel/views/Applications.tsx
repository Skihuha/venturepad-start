// The founder's applications. Status changes are the founder's; "Submitted" needs
// their explicit confirmation, because MyGee never submits anything.
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import type { ApplicationDetail, ApplicationRow } from "../../lib/types";
import { Busy, Confirm, ErrorBox, fmtDate, STATUS_LABEL, useAction } from "../ui";
import { ApplicationsDrawing } from "./Drawings";

const SETTABLE = ["considering", "in_progress", "awaiting_documents", "successful", "unsuccessful", "withdrawn"];

export function Applications() {
  const [rows, setRows] = useState<ApplicationRow[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState<ApplicationDetail | null>(null);
  const load = useAction(async (p: number) => {
    const r = await api.history(p);
    setRows(p === 1 ? r.items : (old) => [...old, ...r.items]);
    setPage(p); setMore(r.has_more);
  });
  const view = useAction(async (id: string) => setOpen(await api.application(id)));
  useEffect(() => { load.run(1); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (open) return <Detail app={open} onBack={() => { setOpen(null); load.run(1); }} />;
  return (
    <main>
      <h1>My applications</h1>
      {load.busy && rows.length === 0 && <Busy label="Loading…" />}
      <ErrorBox error={load.error ?? view.error} onRetry={() => load.run(1)} />
      {!load.busy && rows.length === 0 && !load.error && <p className="muted">When you check an opportunity with MyGee, it's tracked here.</p>}
      <ApplicationsDrawing rows={rows} more={more} />
      {rows.map((r) => (
        <button key={r.id} className="card tight col" style={{ textAlign: "left", cursor: "pointer" }} onClick={() => view.run(r.id)}>
          <strong>{r.name}</strong>
          <span className="row small">
            <span className="pill">{STATUS_LABEL[r.status] ?? r.status}</span>
            {r.deadline && <span className="muted">Deadline {fmtDate(r.deadline)}</span>}
            {r.fit_score !== null && <span className="muted">Fit {r.fit_score}/100</span>}
          </span>
        </button>
      ))}
      {more && <button className="btn ghost" disabled={load.busy} onClick={() => load.run(page + 1)}>Show 20 more</button>}
    </main>
  );
}

function Detail({ app: initial, onBack }: { app: ApplicationDetail; onBack: () => void }) {
  const [app, setApp] = useState(initial);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notes, setNotes] = useState(app.notes ?? "");
  const patch = useAction(async (b: Record<string, unknown>) => {
    const r = await api.patchTracking(app.id, b);
    setApp({ ...app, ...r });
  });
  const del = useAction(async () => { await api.deleteTracking(app.id); onBack(); });

  return (
    <main>
      <button className="link" onClick={onBack}>← All applications</button>
      <div className="card col">
        <h2>{app.name}</h2>
        {app.organisation && <p className="muted">{app.organisation}</p>}
        <div className="row">
          <span className="pill">{STATUS_LABEL[app.status] ?? app.status}</span>
          {app.deadline && <span className="pill">Deadline {fmtDate(app.deadline)}</span>}
          {app.submitted_at && <span className="pill good">Submitted {fmtDate(app.submitted_at)}</span>}
        </div>
        {app.url && <a href={app.url} target="_blank" rel="noreferrer noopener">Open the page</a>}
        <label className="field">Status
          <select value={SETTABLE.includes(app.status) ? app.status : ""} onChange={(e) => e.target.value && patch.run({ status: e.target.value })} disabled={patch.busy}>
            {!SETTABLE.includes(app.status) && <option value="">{STATUS_LABEL[app.status] ?? app.status}</option>}
            {SETTABLE.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </label>
        {!app.submitted_at && <button className="btn" onClick={() => setConfirmSubmit(true)}>I submitted this application</button>}
        <label className="field">Notes
          <textarea value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 4000))} style={{ minHeight: 80 }} />
        </label>
        <button className="btn ghost" disabled={patch.busy || notes === (app.notes ?? "")} onClick={() => patch.run({ notes })}>Save notes</button>
        <ErrorBox error={patch.error} />
      </div>
      {app.answers.length > 0 && (
        <div className="card col">
          <h3>Answers written ({app.answers.length})</h3>
          {app.answers.slice(0, 20).map((a) => <p key={a.id} className="small" style={{ whiteSpace: "pre-wrap" }}>{a.answer}{a.inserted_at ? <span className="muted"> · inserted</span> : null}</p>)}
        </div>
      )}
      <button className="btn danger" onClick={() => setConfirmDelete(true)}>Delete this application</button>
      <ErrorBox error={del.error} />

      {confirmSubmit && (
        <Confirm title="Mark as submitted?" confirmLabel="Yes, I submitted it" onCancel={() => setConfirmSubmit(false)}
          onConfirm={() => { setConfirmSubmit(false); patch.run({ status: "submitted", confirm_submitted: true }); }}>
          <p className="muted">Only confirm if you pressed submit on the funder's site yourself. MyGee doesn't submit forms.</p>
        </Confirm>
      )}
      {confirmDelete && (
        <Confirm title="Delete this application?" danger confirmLabel="Delete" onCancel={() => setConfirmDelete(false)} onConfirm={() => { setConfirmDelete(false); del.run(); }}>
          <p className="muted">Its tracking, questions and answers are removed from MyGee. Answers you saved to "my answers" stay.</p>
        </Confirm>
      )}
    </main>
  );
}
