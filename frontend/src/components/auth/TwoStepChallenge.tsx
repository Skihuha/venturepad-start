// Asks for the authenticator-app code when the account has two-step sign-in
// and this session has only passed the first step.
import { useState } from "react";
import { ShieldCheck, Loader2, LogOut } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { verifyCode, useRefreshAal } from "@/lib/two-step";
import { humanDetail } from "@/lib/human-error";
import { useAuthStore } from "@/stores/auth-store";
import { supabase } from "@/lib/supabase";

export function TwoStepChallenge({ reason }: { reason?: string }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const refresh = useRefreshAal();
  const logout = useAuthStore((s) => s.logout);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await verifyCode(code);
      await refresh();
    } catch (x) {
      setErr(humanDetail((x as Error)?.message || "That code didn't work. Try the newest one.", 400));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[70vh] flex items-center justify-center p-4">
      <Card className="w-full max-w-sm p-6 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-primary" />
          <h2 className="font-semibold">Enter your sign-in code</h2>
        </div>
        <p className="text-sm text-muted-foreground">
          {reason ?? "Your account uses two-step sign-in."} Open your authenticator app and type the 6-digit code for VenturePrep.
        </p>
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="two-step-code">Code</Label>
            <Input
              id="two-step-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              className="h-11 text-lg tracking-widest"
              autoFocus
            />
          </div>
          {err && <p className="text-sm text-destructive">{err}</p>}
          <Button type="submit" className="w-full h-11" disabled={busy || code.length !== 6}>
            {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
            Continue
          </Button>
        </form>
        <Button variant="ghost" className="w-full h-11 gap-2" onClick={async () => { await supabase.auth.signOut(); logout(); }}>
          <LogOut className="h-4 w-4" /> Sign out
        </Button>
      </Card>
    </div>
  );
}
