import { useState } from "react";
import { sendCode, verifyCode } from "../../lib/auth";
import { Gee, Notice, openSite, useAction } from "../ui";

export function SignIn({ onSignedIn, reason }: { onSignedIn: () => Promise<void>; reason?: string | null }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const send = useAction(async () => { await sendCode(email.trim().toLowerCase()); setSent(true); });
  const verify = useAction(async () => { await verifyCode(email.trim().toLowerCase(), code.trim()); await onSignedIn(); });
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  return (
    <main>
      <Gee>Hi, I'm Gee. I read funding pages with you and write answers from your Founder Vault. You check every word before anything goes in a form.</Gee>
      {reason && <Notice tone="warn">{reason}</Notice>}
      <div className="card col">
        <h2>Sign in with your VenturePrep account</h2>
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
