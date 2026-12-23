import { useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError } from "../lib/api";
import { SITE_URL } from "../lib/config";

export function MyGee({ children }: { children: ReactNode }) {
  return (
    <div className="say">
      <img src="gee-avatar.svg" alt="" />
      <div className="bubble" role="status">{children}</div>
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "bad" | "good"; children: ReactNode }) {
  return <div className={`notice ${tone}`} role={tone === "bad" ? "alert" : undefined}>{children}</div>;
}

export function Busy({ label }: { label: string }) {
  return <div className="row" aria-live="polite"><div className="spinner" aria-hidden="true" /><span className="muted">{label}</span></div>;
}

export function openSite(path: string) {
  chrome.tabs.create({ url: `${SITE_URL}${path}` });
}

/** Shows any error in plain words; access errors point to the packages page. */
export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  if (!error) return null;
  const e = error instanceof ApiError ? error : null;
  const msg = e ? e.message : error instanceof Error && error.message !== "no_access" ? error.message : "Something went wrong.";
  const pay = e && e.status === 402;
  return (
    <Notice tone={pay ? "warn" : "bad"}>
      <p>{msg}</p>
      {e?.code === "rate_limited" && <p className="small">Wait a moment, then try again.</p>}
      <div className="row">
        {pay && <button className="btn primary" onClick={() => openSite("/credits?need=gee")}>See VenturePrep packages</button>}
        {onRetry && !pay && <button className="btn ghost" onClick={onRetry}>Try again</button>}
      </div>
    </Notice>
  );
}

export function Confirm({ title, children, confirmLabel, onConfirm, onCancel, danger, disabled }: {
  title: string; children: ReactNode; confirmLabel: string; onConfirm: () => void; onCancel: () => void; danger?: boolean; disabled?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("button, input")?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onCancel(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onCancel]);
  return (
    <div className="dialog-back" onClick={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <h2>{title}</h2>
        {children}
        <div className="row">
          <button className={`btn ${danger ? "danger" : "primary"}`} onClick={onConfirm} disabled={disabled}>{confirmLabel}</button>
          <button className="btn ghost" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

/** Runs an async action with busy and error state; ignores results after unmount. */
export function useAction<A extends unknown[], R>(fn: (...a: A) => Promise<R>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const run = async (...a: A): Promise<R | undefined> => {
    setBusy(true); setError(null);
    try { return await fn(...a); }
    catch (e) { if (alive.current && !(e instanceof ApiError && e.code === "cancelled")) setError(e); return undefined; }
    finally { if (alive.current) setBusy(false); }
  };
  return { run, busy, error, setError };
}

export const fmtDate = (d: string | null | undefined) => d ? new Date(d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";

export const STATUS_LABEL: Record<string, string> = {
  discovered: "Found", analysing: "Checking", eligible: "Eligible", not_eligible: "Not eligible", considering: "Considering",
  in_progress: "In progress", awaiting_documents: "Waiting for documents", submitted: "Submitted", successful: "Successful",
  unsuccessful: "Not successful", withdrawn: "Withdrawn",
};
