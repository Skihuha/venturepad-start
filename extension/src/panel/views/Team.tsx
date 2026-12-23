// ── Team: a co-founder writes from your Vault ───────────────────────────────
// The owner makes a one-time code; the co-founder enters it in their own MyGee.
// Members read the owner's Vault (they can't change it) and use their own MyGee uses.
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import type { TeamView } from "../../lib/types";
import { Busy, Confirm, ErrorBox, fmtDate, Notice, useAction } from "../ui";

export function Team() {
  const [view, setView] = useState<TeamView | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [join, setJoin] = useState("");
  const [joined, setJoined] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const load = useAction(async () => setView(await api.team()));
  const invite = useAction(async () => { const r = await api.teamInvite(); setCode(r.code); await load.run(); });
  const enter = useAction(async () => { const r = await api.teamJoin(join); setJoined(r.owner.name ?? "your co-founder"); setJoin(""); await load.run(); });
  const remove = useAction(async (id: string) => { setRemoving(null); await api.teamRemove(id); await load.run(); });
  useEffect(() => { load.run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="card col" data-gee="team">
      <h3>Team</h3>
      {load.busy && !view && <Busy label="Loading…" />}
      <ErrorBox error={load.error ?? invite.error ?? enter.error ?? remove.error} />
      {view?.role === "member" && (
        <>
          <p className="small">You write from {view.owner?.name ?? "your co-founder"}'s Founder Vault. They add and change the files; your answers and MyGee uses are your own.</p>
          {view.id && <button className="btn ghost" onClick={() => setRemoving(view.id!)}>Leave this team</button>}
        </>
      )}
      {view && view.role !== "member" && (
        <>
          <p className="small muted">Let a co-founder use MyGee with your Founder Vault. They can't change your files, and they use their own MyGee answers.</p>
          {view.members.map((m) => (
            <div key={m.id} className="spread small">
              <span>{m.status === "member" ? m.name ?? "Co-founder" : `Invite${m.label ? ` for ${m.label}` : ""}, until ${fmtDate(m.expires_at)}`}</span>
              <button className="link" onClick={() => setRemoving(m.id)}>{m.status === "member" ? "Remove" : "Cancel"}</button>
            </div>
          ))}
          {code && <Notice tone="good"><p>Code for your co-founder: <strong data-gee="team-code">{code}</strong></p><p className="small">It works once, for 7 days. They enter it under Account, Team, in their own MyGee.</p></Notice>}
          {view.members.length < (view.max_members ?? 2) && <button className="btn ghost" disabled={invite.busy} onClick={() => invite.run()}>Invite a co-founder</button>}
          {view.role === "solo" && (
            <div className="row">
              <input aria-label="Team code" placeholder="Have a code? ABCD-EFGH" value={join} onChange={(e) => setJoin(e.target.value)} maxLength={9} />
              <button className="btn ghost" disabled={join.trim().length < 8 || enter.busy} onClick={() => enter.run()}>Join</button>
            </div>
          )}
        </>
      )}
      {joined && <Notice tone="good">You're in. MyGee now writes from {joined}'s Founder Vault.</Notice>}
      {removing && <Confirm title="Remove from the team?" confirmLabel="Remove" danger onConfirm={() => remove.run(removing)} onCancel={() => setRemoving(null)}>They stop writing from this Founder Vault straight away.</Confirm>}
    </div>
  );
}
