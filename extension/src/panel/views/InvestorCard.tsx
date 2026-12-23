// ── Investor outreach mode: MyGee on a fund's own website ─────────────────────
// Shows what Investor Match knows (focus, cheque, deal team with source links),
// drafts a first email from the founder's Vault (one MyGee use) and adds the fund
// to the Investor tracker. Nothing is sent: the founder copies the email.
import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import type { InvestorAtPage, Outreach } from "../../lib/types";
import { Busy, ErrorBox, Notice, openSite, useAction } from "../ui";
import { FundRecordDrawing } from "./Drawings";

const fitLabel = (v: boolean | null | undefined, yes: string, no: string) => (v == null ? null : v ? yes : no);

export function InvestorCard({ url, canAi }: { url: string | undefined; canAi: boolean }) {
  const [found, setFound] = useState<InvestorAtPage | null>(null);
  const [draft, setDraft] = useState<Outreach | null>(null);
  const [tracked, setTracked] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!url || !/^https?:/.test(url)) return;
    api.investorAtPage(url).then((r) => { setFound(r); setTracked(!!r.in_tracker); }).catch(() => setFound(null));
  }, [url]);
  const write = useAction(async () => setDraft(await api.outreach(found!.investor!.id, found?.team?.[0]?.name)));
  const add = useAction(async () => { await api.trackInvestor(found!.investor!.id, found?.team?.[0]?.name); setTracked(true); });

  const inv = found?.investor;
  if (!inv) return null;
  const fits = [fitLabel(found?.fit?.sector, "Your sector", "Not your sector"), fitLabel(found?.fit?.stage, "Your stage", "Not your stage"), fitLabel(found?.fit?.country, "Your country", "Not your country")].filter(Boolean) as string[];
  const copy = async () => {
    if (draft?.status !== "ready") return;
    try { await navigator.clipboard.writeText(`Subject: ${draft.subject}\n\n${draft.body}`); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* blocked */ }
  };

  return (
    <div className="card col" data-gee="investor">
      <div className="spread"><h3>{inv.name}</h3><span className="pill">In Investor Match</span></div>
      <p className="small">{[inv.stages_focus.slice(0, 3).join(", "), inv.sectors_focus.slice(0, 3).join(", "), inv.ticket_display ? `Cheque ${inv.ticket_display}` : ""].filter(Boolean).join(" · ") || "Focus not recorded yet."}</p>
      {fits.length > 0 && <div className="row">{fits.map((f) => <span key={f} className={`pill ${f.startsWith("Not") ? "warn" : "good"}`}>{f}</span>)}</div>}
      {!!found?.team?.length && (
        <ul className="small">
          {found.team.map((p) => (
            <li key={p.name}>{p.name}{p.title ? `, ${p.title}` : ""}{p.email ? ` · ${p.email}` : ""}{p.source && <> · <a href={p.source} target="_blank" rel="noreferrer">source</a></>}</li>
          ))}
        </ul>
      )}
      <FundRecordDrawing record={found?.record} slug={inv.slug} />
      <div className="row">
        <button className="btn primary" disabled={!canAi || write.busy} onClick={() => write.run()}>Draft an intro email</button>
        <button className="btn ghost" disabled={tracked || add.busy} onClick={() => add.run()}>{tracked ? "In your tracker" : "Add to tracker"}</button>
      </div>
      {write.busy && <Busy label="MyGee is writing from your Vault…" />}
      <ErrorBox error={write.error ?? add.error} />
      {draft?.status === "insufficient_information" && <Notice tone="warn">{draft.message}</Notice>}
      {draft?.status === "ready" && (
        <div className="col">
          <p className="small"><strong>Subject:</strong> {draft.subject}</p>
          <p className="small" style={{ whiteSpace: "pre-wrap" }}>{draft.body}</p>
          {draft.missing.length > 0 && <Notice tone="warn">Fill in the [brackets]: {draft.missing.slice(0, 3).join("; ")}</Notice>}
          <div className="row"><button className="btn ghost" onClick={copy}>{copied ? "Copied" : "Copy email"}</button></div>
          <p className="muted small">Read it before sending. MyGee wrote it from your Vault and doesn't send anything.</p>
        </div>
      )}
      <button className="link" onClick={() => openSite(`/market-intelligence/investor?slug=${encodeURIComponent(inv.slug)}`)}>Full profile on VenturePrep</button>
    </div>
  );
}
