// A Data Room from Founder Vault documents. Nothing is shared until the founder
// ticks the confirmation and presses Share; every link expires and can be turned off.
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import type { ClassifiedDoc, Room, ShareResult } from "../../lib/types";
import { Busy, Confirm, ErrorBox, fmtDate, Notice, openSite, useAction } from "../ui";

export function DataRoom({ opportunityId, name, suggested }: { opportunityId?: string; name: string; suggested: string[] }) {
  const [docs, setDocs] = useState<ClassifiedDoc[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set(suggested));
  const [room, setRoom] = useState<Room | null>(null);
  const [sharing, setSharing] = useState(false);
  const [link, setLink] = useState<ShareResult | null>(null);
  const [opts, setOpts] = useState({ days: 14, download: false, password: "", email: "", ok: false });
  const [copied, setCopied] = useState(false);

  const load = useAction(async () => { setDocs((await api.availability()).items); });
  useEffect(() => { load.run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const create = useAction(async () => {
    const r = await api.createRoom({ name: `${name}`.slice(0, 120), opportunity_id: opportunityId, file_ids: [...picked] });
    setRoom(await api.room(r.id));
  });
  const share = useAction(async () => {
    if (!room) return;
    const r = await api.share(room.id, {
      confirmed: true, expires_in_days: opts.days, allow_download: opts.download,
      password: opts.password || undefined, recipient_email: opts.email.trim() || undefined,
    });
    setSharing(false); setLink(r);
    setRoom(await api.room(room.id));
  });
  const revoke = useAction(async (shareId?: string) => {
    if (!room) return;
    await api.revoke(room.id, shareId);
    setRoom(await api.room(room.id));
    if (!shareId || shareId === link?.share_id) setLink(null);
  });

  const toggle = (id: string) => { const n = new Set(picked); if (n.has(id)) n.delete(id); else n.add(id); setPicked(n); };
  const copy = async (u: string) => { await navigator.clipboard.writeText(u); setCopied(true); setTimeout(() => setCopied(false), 1500); };

  return (
    <div className="card col">
      <h3>Data Room</h3>
      {!room && (
        <>
          <p className="muted">Choose the Vault documents to put in the room. Nothing is shared yet.</p>
          {load.busy && <Busy label="Loading your Vault documents…" />}
          <ErrorBox error={load.error} onRetry={() => load.run()} />
          {docs && docs.length === 0 && <Notice tone="info">Your Vault has no documents yet. <button className="link" onClick={() => openSite("/project")}>Add some on VenturePrep</button></Notice>}
          {docs && docs.map((d) => (
            <label key={d.id} className="check">
              <input type="checkbox" checked={picked.has(d.id)} onChange={() => toggle(d.id)} />
              <span>{d.title}{d.dated ? <span className="muted small"> · {fmtDate(d.dated)}</span> : null}
                {d.problems.length > 0 && <><br /><span className="small" style={{ color: "var(--amber)" }}>{d.problems.join("; ")}</span></>}
              </span>
            </label>
          ))}
          <button className="btn" disabled={!picked.size || create.busy} onClick={() => create.run()}>{create.busy ? "Making the room…" : `Make the room (${picked.size})`}</button>
          <ErrorBox error={create.error} />
        </>
      )}

      {room && (
        <>
          <p><strong>{room.name}</strong> · {room.documents.length} documents</p>
          <ul className="plain">{room.documents.map((d) => <li key={d.file_id}>• {d.title}</li>)}</ul>
          {link && (
            <Notice tone="good">
              <p><strong>Your link</strong> (expires {fmtDate(link.expires_at)}{link.has_password ? ", password protected" : ""})</p>
              <p style={{ wordBreak: "break-all" }}>{link.url}</p>
              <div className="row"><button className="btn ghost" onClick={() => copy(link.url)}>{copied ? "Copied" : "Copy link"}</button></div>
              <p className="small">{link.note}</p>
            </Notice>
          )}
          <button className="btn primary" onClick={() => setSharing(true)}>Create a share link</button>
          {room.links.length > 0 && (
            <div className="col">
              <h3>Links</h3>
              {room.links.map((l) => (
                <div key={l.id} className="spread card tight">
                  <span className="small">
                    <span className={`pill ${l.state === "active" ? "good" : "bad"}`}>{l.state === "active" ? "On" : l.state === "expired" ? "Expired" : "Off"}</span>{" "}
                    {l.expires_at ? `until ${fmtDate(l.expires_at)}` : ""} · {l.total_views} views{l.has_password ? " · password" : ""}
                  </span>
                  {l.state === "active" && <button className="btn danger" disabled={revoke.busy} onClick={() => revoke.run(l.id)}>Turn off</button>}
                </div>
              ))}
              <button className="link" onClick={() => openSite("/project?tab=activity")}>See who opened it</button>
            </div>
          )}
          <ErrorBox error={revoke.error} />
        </>
      )}

      {sharing && room && (
        <Confirm title="Share this Data Room?" confirmLabel={share.busy ? "Sharing…" : "Share"} disabled={!opts.ok || share.busy || (opts.password.length > 0 && opts.password.length < 6)}
          onConfirm={() => share.run()} onCancel={() => setSharing(false)}>
          <p className="muted">Anyone with the link can open these {room.documents.length} documents until it expires or you turn it off.</p>
          <label className="field">Link expires after
            <select value={opts.days} onChange={(e) => setOpts({ ...opts, days: Number(e.target.value) })}>
              {[7, 14, 30, 60, 90].map((d) => <option key={d} value={d}>{d} days</option>)}
            </select>
          </label>
          <label className="field">Password (optional, 6+ characters)
            <input type="password" autoComplete="new-password" value={opts.password} onChange={(e) => setOpts({ ...opts, password: e.target.value.slice(0, 100) })} />
          </label>
          <label className="field">Who is it for? (optional email; they'll be asked for it)
            <input type="email" value={opts.email} onChange={(e) => setOpts({ ...opts, email: e.target.value })} />
          </label>
          <label className="check"><input type="checkbox" checked={opts.download} onChange={(e) => setOpts({ ...opts, download: e.target.checked })} /> Allow downloads (copies can't be taken back)</label>
          <label className="check"><input type="checkbox" checked={opts.ok} onChange={(e) => setOpts({ ...opts, ok: e.target.checked })} /> I want to share these documents</label>
          <ErrorBox error={share.error} />
        </Confirm>
      )}
    </div>
  );
}
