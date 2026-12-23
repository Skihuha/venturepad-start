import { useEffect, useState } from "react";
import { NewAccountError, sendCode, signInWithGoogle, verifyCode } from "../../lib/auth";
import { MyGee, Notice, openSite, useAction } from "../ui";

/** Google in the worker: Chrome's sign-in window would close the toolbar popup. */
async function googleViaWorker() {
  const r = await chrome.runtime.sendMessage({ type: "gee:signin:google" }) as { ok?: boolean; error?: string; unfinished?: boolean } | undefined;
  if (r?.unfinished) throw new NewAccountError();
  if (!r?.ok) throw new Error(r?.error ?? "Google sign-in didn't finish. Try again, or use a code by email.");
}

const PENDING = "gee.signin"; // the email a code was sent to, so the popup can be closed while the founder checks their email

export function SignIn({ onSignedIn, reason, viaWorker, compact }: { onSignedIn: () => Promise<void>; reason?: string | null; viaWorker?: boolean; compact?: boolean }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  useEffect(() => {
    chrome.storage.session.get(PENDING).then((v) => {
      const p = v[PENDING] as { email: string; at: number } | undefined;
      if (p && Date.now() - p.at < 10 * 60_000) { setEmail(p.email); setSent(true); }
    }).catch(() => undefined);
  }, []);
  const send = useAction(async () => {
    const e = email.trim().toLowerCase();
    await sendCode(e);
    await chrome.storage.session.set({ [PENDING]: { email: e, at: Date.now() } }).catch(() => undefined);
    setSent(true);
  });
  const verify = useAction(async () => { await verifyCode(email.trim().toLowerCase(), code.trim()); await chrome.storage.session.remove(PENDING).catch(() => undefined); await onSignedIn(); });
  const google = useAction(async () => { if (viaWorker) await googleViaWorker(); else await signInWithGoogle(); await onSignedIn(); });
  const unfinished = google.error instanceof NewAccountError;
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  return (
    <main>
      {!compact && <MyGee>Hi, I'm MyGee. I read funding pages with you and write answers from your Founder Vault. You check every word before anything goes in a form.</MyGee>}
      {compact && <p className="muted">Sign in, then MyGee appears in application answer boxes with suggestions from your pitch deck.</p>}
      {reason && <Notice tone="warn">{reason}</Notice>}
      <div className="card col">
        <h2>Sign in with your VenturePrep account</h2>
        {!sent && (
          <>
            <button className="btn google block" onClick={() => google.run()} disabled={google.busy}>
              <GoogleMark />{google.busy ? "Waiting for Google…" : "Continue with Google"}
            </button>
            {unfinished ? (
              <Notice tone="warn">
                {(google.error as Error).message}
                <div><button className="btn ghost" onClick={() => openSite("/auth")}>Finish on VenturePrep</button></div>
              </Notice>
            ) : google.error ? <Notice tone="bad">{(google.error as Error).message}</Notice> : null}
            {google.busy && <p className="muted small" data-gee="google-help">Finish in the Google window. If it takes you to the VenturePrep website instead of back here, close that window and use a code by email below: this copy of MyGee isn't set up for Google sign-in yet.</p>}
            <p className="or"><span>or get a code by email</span></p>
          </>
        )}
        {!sent ? (
          <form className="col" onSubmit={(e) => { e.preventDefault(); if (emailOk) send.run(); }}>
            <label className="field">Email
              <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" required />
            </label>
            <button className="btn primary block" disabled={!emailOk || send.busy}>{send.busy ? "Sending…" : "Email me a sign-in code"}</button>
            {send.error ? <Notice tone="bad">{(send.error as Error).message}</Notice> : null}
          </form>
        ) : (
          <form className="col" onSubmit={(e) => { e.preventDefault(); verify.run(); }}>
            <p className="muted">We sent a code to <strong>{email}</strong>. It works once and expires soon.</p>
            <label className="field">Code
              <input type="text" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 10))} required />
            </label>
            <button className="btn primary block" disabled={code.length < 6 || verify.busy}>{verify.busy ? "Checking…" : "Sign in"}</button>
            {verify.error ? <Notice tone="bad">{(verify.error as Error).message}</Notice> : null}
            <button type="button" className="link" onClick={() => { setSent(false); setCode(""); chrome.storage.session.remove(PENDING).catch(() => undefined); }}>Use a different email</button>
          </form>
        )}
      </div>
      {!compact && <div className="card col">
        <h3>New to VenturePrep?</h3>
        <p className="muted">MyGee uses your VenturePrep account and Founder Vault. Create the account on VenturePrep, then sign in here.</p>
        <button className="btn ghost" onClick={() => openSite("/auth?signup=1")}>Create a VenturePrep account</button>
      </div>}
      {compact && <button className="link" onClick={() => openSite("/auth?signup=1")}>New to VenturePrep? Create an account</button>}
      <p className="muted small">MyGee never submits forms for you, and never shares a document until you confirm. <button className="link" onClick={() => openSite("/privacy")}>Privacy</button></p>
    </main>
  );
}

/** Google's "G", as its sign-in guidelines ask for on a Google button. */
function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z"/>
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z"/>
      <path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z"/>
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.2 0-11.5-4.1-13.4-9.8l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/>
    </svg>
  );
}
