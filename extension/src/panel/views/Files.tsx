// ── Your files: the deck, model and cap table MyGee writes from ───────────────
// Added here, a file goes to the founder's Founder Vault on VenturePrep (private to
// them) and MyGee reads it at once. The pitch deck is the base; the model and cap table
// make money and ownership answers exact. Uploading is free for signed-in founders;
// the server decides, this view only shows its answer. An empty Vault gets a
// first-run card: without files MyGee has nothing true to write from.
import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import type { Slot, SlotFile, Uploaded, VaultFiles } from "../../lib/types";
import { Busy, ErrorBox, Notice, openSite } from "../ui";

const SLOTS: Array<{ slot: Exclude<Slot, "other">; label: string; why: string }> = [
  { slot: "pitch_deck", label: "Pitch deck", why: "Needed: MyGee's base for every answer" },
  { slot: "financial_model", label: "Financial model", why: "Optional: revenue, costs, unit economics" },
  { slot: "cap_table", label: "Cap table", why: "Optional: who owns what" },
];
const ACCEPT = ".pdf,.pptx,.docx,.xlsx,.csv,.txt,.md";

function status(f: SlotFile): string {
  if (!f.read) return `${f.pages ? `${f.pages} page${f.pages === 1 ? "" : "s"} · ` : ""}MyGee reads it when it next writes`;
  if (f.read.status === "read") return `Read · ${f.read.facts} fact${f.read.facts === 1 ? "" : "s"} found`;
  if (f.read.status === "empty") return "No text found (a scanned file?)";
  return "Couldn't be read yet";
}

/**
 * canUpload: what the server said about this account (a package with MyGee).
 * pickInWindow: in the toolbar popup on systems where a file dialog closes the popup,
 * Add opens MyGee in its own small window instead, where choosing a file is safe.
 */
export function YourFiles({ canUpload, pickInWindow, compact }: { canUpload: boolean; pickInWindow?: () => void; compact?: boolean }) {
  const [list, setList] = useState<VaultFiles | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState<{ slot: Slot; name: string } | null>(null);
  const [done, setDone] = useState<Uploaded | null>(null);
  const [upErr, setUpErr] = useState<unknown>(null);
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<{ slot: Exclude<Slot, "other">; replace?: string } | null>(null);

  const load = () => api.vaultFiles().then((l) => { setList(l); setErr(null); }, setErr);
  useEffect(() => { load(); }, []);

  const choose = (slot: Exclude<Slot, "other">, replace?: string) => {
    if (pickInWindow) { pickInWindow(); return; }
    target.current = { slot, replace };
    input.current?.click();
  };

  const upload = async (file: File | undefined) => {
    const t = target.current;
    if (!file || !t) return;
    setDone(null); setUpErr(null);
    if (list && file.size > list.max_bytes) { setUpErr(new Error("Files can be up to 20 MB here. Add bigger files on the VenturePrep website.")); return; }
    setBusy({ slot: t.slot, name: file.name });
    try {
      const r = await api.upload(file, t.slot, t.replace);
      setDone(r);
      await load();
    } catch (e) { setUpErr(e); } finally { setBusy(null); if (input.current) input.current.value = ""; }
  };

  const empty = !!list && !list.slots.pitch_deck && !list.slots.financial_model && !list.slots.cap_table && list.other_files === 0;
  return (
    <div className="card col" data-gee="files">
      {empty && (
        <div className="col" data-gee="first-run">
          <h3>Start here: add your pitch deck</h3>
          <p className="small">MyGee writes only from your own files, so it never makes up numbers. With your deck added, MyGee can draft most application answers. It takes about a minute.</p>
          <button className="btn primary" disabled={!canUpload || !!busy} onClick={() => choose("pitch_deck")}>Add your pitch deck</button>
          <p className="muted small">No deck yet? <button className="link" onClick={() => openSite("/project")}>Fill in your Founder Vault on VenturePrep</button> instead.</p>
        </div>
      )}
      <div className="spread"><h3>Your files</h3>{list && list.facts_from_documents > 0 && <span className="pill">{list.facts_from_documents} facts from files</span>}</div>
      {!compact && <p className="muted small">MyGee writes from these. A pitch deck is enough to start; add the others when you have them.</p>}
      <input ref={input} type="file" accept={ACCEPT} hidden aria-hidden="true" tabIndex={-1} onChange={(e) => upload(e.target.files?.[0])} data-gee="file-input" />
      {err ? <ErrorBox error={err} onRetry={load} /> : !list ? <Busy label="Looking at your Vault…" /> : (
        <ul className="files">
          {SLOTS.map(({ slot, label, why }) => {
            const f = list.slots[slot];
            return (
              <li key={slot} data-slot={slot}>
                <div className="grow">
                  <div className="fname">{label}{f ? <span className="ok" aria-label="added"> ✓</span> : null}</div>
                  <div className="muted small">{f ? <><span className="ftitle">{f.title}</span> · {status(f)}</> : why}</div>
                </div>
                <button className={`btn ${f ? "ghost" : slot === "pitch_deck" ? "primary" : "ghost"}`} disabled={!canUpload || !!busy}
                  onClick={() => choose(slot, f?.id)} aria-label={`${f ? "Replace" : "Add"} ${label.toLowerCase()}`}>{f ? "Replace" : "Add"}</button>
              </li>
            );
          })}
        </ul>
      )}
      {list?.slots.pitch_deck && (
        <p className="muted small" data-gee="rewrite-deck">Want the deck's own words improved? <button className="link" onClick={() => openSite("/deck/review")}>Rewrite my deck in Deck Doctor</button>: it keeps your design and changes only the wording, slide by slide, for you to accept.</p>
      )}
      {busy && <Busy label={`MyGee is reading ${busy.name}…`} />}
      {done && (
        <Notice tone={done.read?.status === "read" ? "good" : "warn"}>
          <p>{done.file.already_in_vault ? `"${done.file.title}" is already in your Vault. ` : ""}{done.message}</p>
          {done.note && <p className="small">{done.note}</p>}
        </Notice>
      )}
      <ErrorBox error={upErr} />
      {list && list.gaps.length > 0 && (
        <div className="small muted">
          {list.gaps.slice(0, compact ? 1 : 3).map((g) => <p key={g}>{g}</p>)}
        </div>
      )}
      {!canUpload && <p className="muted small">This account can't add files right now. <button className="link" onClick={() => openSite("/account/settings")}>Account</button></p>}
      <p className="muted small">PDF, PowerPoint, Word, Excel or CSV, up to 20 MB. Files are kept in your Founder Vault, private to you. <button className="link" onClick={() => openSite("/project")}>Open Vault</button></p>
    </div>
  );
}
