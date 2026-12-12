import { useState } from "react";
import { NewAccountError, sendCode, signInWithGoogle, verifyCode } from "../../lib/auth";
import { Gee, Notice, openSite, useAction } from "../ui";

export function SignIn({ onSignedIn, reason }: { onSignedIn: () => Promise<void>; reason?: string | null }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const send = useAction(async () => { await sendCode(email.trim().toLowerCase()); setSent(true); });
  const verify = useAction(async () => { await verifyCode(email.trim().toLowerCase(), code.trim()); await onSignedIn(); });
  const google = useAction(async () => { await signInWithGoogle(); await onSignedIn(); });
  const unfinished = google.error instanceof NewAccountError;
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  return (
    <main>
      <Gee>Hi, I'm Gee. I read funding pages with you and write answers from your Founder Vault. You check every word before anything goes in a form.</Gee>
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
            <button type="button" className="link" onClick={() => { setSent(false); setCode(""); }}>Use a different email</button>
          </form>
        )}
      </div>
      <div className="card col">
        <h3>New to VenturePrep?</h3>
        <p className="muted">Gee uses your VenturePrep account and Founder Vault. Create the account on VenturePrep, then sign in here.</p>
        <button className="btn ghost" onClick={() => openSite("/auth?signup=1")}>Create a VenturePrep account</button>
      </div>
      <p className="muted small">Gee never submits forms for you, and never shares a document until you confirm. <button className="link" onClick={() => openSite("/privacy")}>Privacy</button></p>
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
