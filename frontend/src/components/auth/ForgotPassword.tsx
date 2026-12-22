// ── "Forgot your password?" ──────────────────────────────────────────────────
// Sends Supabase's reset email. It says the same thing whether or not the address
// has an account, so nobody can use it to find out who is on VenturePrep.
import { useState } from "react";
import { Loader2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/lib/supabase";
import { passwordResetUrl } from "@/lib/auth-redirect";
import { resetRequestMessage } from "@/lib/password";

export function ForgotPassword({ startEmail, onBack }: { startEmail: string; onBack: (email: string) => void }) {
  const [email, setEmail] = useState(startEmail);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setErr(null);
    const to = email.trim();
    const { error } = await supabase.auth.resetPasswordForEmail(to, { redirectTo: passwordResetUrl() });
    setBusy(false);
    if (error) setErr(resetRequestMessage(error)); else setSentTo(to);
  };

  return (
    <div className="space-y-5" data-testid="forgot-form">
      <h1 className="text-center text-2xl font-extrabold tracking-tight">Reset your password</h1>
      {sentTo ? (
        <div role="status" className="space-y-2 text-sm text-center">
          <p>If <strong className="break-words">{sentTo}</strong> has a VenturePrep account, a link is on its way. It works once, for one hour.</p>
          <p className="text-muted-foreground">Nothing after a few minutes? Check your spam folder. If you signed up with Google, go back and use “Continue with Google” instead.</p>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <p className="text-center text-sm text-muted-foreground">Enter your email address and we'll send you a link to choose a new one.</p>
          <div className="space-y-1.5">
            <Label htmlFor="reset-email">Email address</Label>
            <Input id="reset-email" name="email" type="email" autoComplete="username" inputMode="email" autoCapitalize="none" required className="h-11"
              value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!err} aria-describedby={err ? "reset-email-error" : undefined} />
          </div>
          {err && <p id="reset-email-error" role="alert" className="text-sm text-destructive">{err}</p>}
          <Button type="submit" className="w-full h-11" disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />} Email me a link</Button>
        </form>
      )}
      <Button type="button" variant="outline" className="w-full h-11" onClick={() => onBack(email)}>Back to log in</Button>
    </div>
  );
}
