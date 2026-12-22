// ── Choose a new password ────────────────────────────────────────────────────
// The link in the reset email signs the person in for this one job and opens this
// page (lib/auth-redirect.ts rerouteRecovery moves it here, wherever it lands).
// Accounts with two-step sign-in pass their code first: the server refuses a
// password change without it. A link that is old or already used says so and
// offers a new one.
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Loader2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { VenturePrepLogo } from "@/components/ui/VenturePrepLogo";
import { TwoStepChallenge } from "@/components/auth/TwoStepChallenge";
import { PageSkeleton } from "@/components/layout/PageSkeleton";
import { useAal } from "@/lib/two-step";
import { supabase } from "@/lib/supabase";
import { useAuthStore } from "@/stores/auth-store";
import { useToast } from "@/hooks/use-toast";
import { MIN_PASSWORD, newPasswordProblem, passwordUpdateMessage } from "@/lib/password";

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, isLoading } = useAuthStore();
  const aal = useAal(user?.id);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (isLoading || (user && aal.isLoading)) return <PageSkeleton full />;
  if (user && aal.data?.current === "aal1" && aal.data?.next === "aal2") {
    return <main id="main" tabIndex={-1} className="outline-none"><TwoStepChallenge reason="Before you change your password:" /></main>;
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const problem = newPasswordProblem(password, again);
    if (problem) { setErr(problem); return; }
    setBusy(true); setErr(null);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) { setErr(passwordUpdateMessage(error)); return; }
    toast({ title: "Password changed", description: "Use the new one next time you sign in." });
    navigate("/dashboard", { replace: true }); // each role is sent on to its own home from there
  };

  return (
    <main id="main" tabIndex={-1} className="outline-none min-h-screen flex items-center justify-center p-4 bg-background">
      <div className="w-full max-w-[440px]">
        <Link to="/" aria-label="VenturePrep home" className="flex items-center justify-center mb-6"><VenturePrepLogo size="lg" /></Link>
        <Card className="p-5 sm:p-8 rounded-2xl space-y-5">
          {!user ? (
            <div className="space-y-4 text-center" data-testid="reset-expired">
              <h1 className="text-2xl font-extrabold">This link has expired</h1>
              <p className="text-sm text-muted-foreground">Reset links work once and for one hour. Ask for a new one and open it from your email.</p>
              <Button asChild className="w-full h-11"><Link to="/login?reset=1">Send me a new link</Link></Button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4" data-testid="reset-form">
              <div className="text-center">
                <h1 className="text-2xl font-extrabold">Choose a new password</h1>
                <p className="mt-1 text-sm text-muted-foreground break-words">For {user.email}</p>
              </div>
              {/* Lets password managers save the new password against the right account. */}
              <input type="email" name="email" autoComplete="username" value={user.email} readOnly hidden />
              <div className="space-y-1.5">
                <Label htmlFor="new-password">New password (at least {MIN_PASSWORD} characters)</Label>
                <Input id="new-password" name="new-password" type={show ? "text" : "password"} autoComplete="new-password" className="h-11"
                  value={password} onChange={(e) => setPassword(e.target.value)} required
                  aria-invalid={!!err} aria-describedby={err ? "reset-error" : undefined} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-password-again">New password again</Label>
                <Input id="new-password-again" name="new-password-again" type={show ? "text" : "password"} autoComplete="new-password" className="h-11"
                  value={again} onChange={(e) => setAgain(e.target.value)} required
                  aria-invalid={!!err} aria-describedby={err ? "reset-error" : undefined} />
              </div>
              <label className="flex items-center gap-2 min-h-[40px] text-sm">
                <input type="checkbox" className="h-5 w-5" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show password
              </label>
              {err && <p id="reset-error" role="alert" className="text-sm text-destructive">{err}</p>}
              <Button type="submit" className="w-full h-11" disabled={busy}>
                {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />} Save new password
              </Button>
            </form>
          )}
        </Card>
      </div>
    </main>
  );
}
