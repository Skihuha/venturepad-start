// ── Two-step sign-in + sign out everywhere (Settings → Account) ─────────────
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, Loader2, LogOut, Trash2 } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/lib/supabase";
import { humanDetail } from "@/lib/human-error";
import { useToast } from "@/hooks/use-toast";
import { useAuthStore } from "@/stores/auth-store";
import { useAdminMfaRequired, useAal } from "@/lib/two-step";

interface Enrolling { id: string; qr: string; secret: string }

export function TwoStepCard() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const isAdmin = user?.role === "admin";
  const aal = useAal(user?.id);

  const factors = useQuery({
    queryKey: ["mfa-factors", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) throw error;
      return data?.totp ?? [];
    },
  });

  const [enrolling, setEnrolling] = useState<Enrolling | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const fail = (x: unknown) =>
    toast({ title: "That didn't work", description: humanDetail((x as Error)?.message, 400), variant: "destructive" });
  const reload = () => {
    qc.invalidateQueries({ queryKey: ["mfa-factors"] });
    qc.invalidateQueries({ queryKey: ["aal"] });
  };

  const start = async () => {
    setBusy("start");
    try {
      // Drop any half-finished setup first: Supabase refuses a second unverified one.
      const { data: all } = await supabase.auth.mfa.listFactors();
      for (const f of all?.all ?? []) {
        if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Authenticator ${Date.now()}` });
      if (error) throw error;
      setEnrolling({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
      setCode("");
    } catch (x) { fail(x); } finally { setBusy(null); }
  };

  const confirm = async () => {
    if (!enrolling) return;
    setBusy("confirm");
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: enrolling.id, code });
      if (error) throw error;
      setEnrolling(null);
      reload();
      toast({ title: "Two-step sign-in is on", description: "Next time you sign in we'll ask for a code from your app." });
    } catch (x) { fail(x); } finally { setBusy(null); }
  };

  const remove = async (id: string) => {
    setBusy(id);
    try {
      const { error } = await supabase.auth.mfa.unenroll({ factorId: id });
      if (error) throw error;
      await supabase.auth.refreshSession();
      reload();
      toast({ title: "Two-step sign-in is off" });
    } catch (x) { fail(x); } finally { setBusy(null); }
  };

  const signOutEverywhere = async () => {
    setBusy("global");
    try {
      const { error } = await supabase.auth.signOut({ scope: "global" });
      if (error) throw error;
      logout();
      window.location.assign("/login");
    } catch (x) { fail(x); setBusy(null); }
  };

  const on = (factors.data?.length ?? 0) > 0;

  return (
    <Card className="p-6 space-y-4">
      <div className="flex items-start gap-3">
        <ShieldCheck className="h-5 w-5 mt-0.5 text-primary shrink-0" />
        <div>
          <h3 className="font-sans font-semibold">Two-step sign-in</h3>
          <p className="text-sm text-muted-foreground mt-0.5">
            After your email code, also ask for a code from an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…).
            {isAdmin && " Admin accounts should keep this on."}
          </p>
        </div>
      </div>

      {factors.isLoading ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : on ? (
        <div className="space-y-2">
          <p className="text-sm font-medium text-green-700 dark:text-green-400">On</p>
          {factors.data!.map((f) => (
            <div key={f.id} className="flex items-center justify-between gap-2 rounded-md border p-3">
              <span className="text-sm">Authenticator app · added {new Date(f.created_at).toLocaleDateString()}</span>
              <Button variant="outline" size="sm" className="h-10 gap-1" disabled={busy === f.id || aal.data?.current !== "aal2"}
                onClick={() => remove(f.id)} title={aal.data?.current !== "aal2" ? "Sign in with your code first" : undefined}>
                {busy === f.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Turn off
              </Button>
            </div>
          ))}
        </div>
      ) : enrolling ? (
        <div className="space-y-3">
          <p className="text-sm">1. Scan this with your authenticator app, or type the key by hand.</p>
          <img src={enrolling.qr} alt="QR code for your authenticator app" className="h-44 w-44 bg-white p-2 rounded-md border" />
          <p className="text-sm break-all">Key: <code className="font-mono">{enrolling.secret}</code></p>
          <div className="space-y-1">
            <Label htmlFor="two-step-new-code">2. Type the 6-digit code it shows</Label>
            <Input id="two-step-new-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="h-11 max-w-[12rem] tracking-widest" />
          </div>
          <div className="flex gap-2">
            <Button className="h-10" disabled={code.length !== 6 || busy === "confirm"} onClick={confirm}>
              {busy === "confirm" && <Loader2 className="h-4 w-4 animate-spin mr-2" />} Turn on
            </Button>
            <Button variant="ghost" className="h-10" onClick={() => setEnrolling(null)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <Button className="h-10" disabled={busy === "start"} onClick={start}>
          {busy === "start" && <Loader2 className="h-4 w-4 animate-spin mr-2" />} Set up two-step sign-in
        </Button>
      )}

      {isAdmin && <AdminMfaSwitch hasFactor={on} aal2={aal.data?.current === "aal2"} />}

      <div className="border-t pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Lost a phone or signed in somewhere public? End every session, including this one.</p>
        <Button variant="outline" className="h-10 gap-2 shrink-0" disabled={busy === "global"} onClick={signOutEverywhere}>
          {busy === "global" ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />} Sign out on all devices
        </Button>
      </div>
    </Card>
  );
}

function AdminMfaSwitch({ hasFactor, aal2 }: { hasFactor: boolean; aal2: boolean }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const required = useAdminMfaRequired();
  const [busy, setBusy] = useState(false);
  const flip = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("admin_set_setting", { _key: "admin_mfa_required", _value: !required.data });
    setBusy(false);
    if (error) {
      toast({ title: "Couldn't change it", description: humanDetail(error.message, 400), variant: "destructive" });
      return;
    }
    qc.invalidateQueries({ queryKey: ["app_settings"] });
  };
  const canTurnOn = hasFactor && aal2;
  return (
    <div className="rounded-md border p-3 space-y-2">
      <p className="text-sm font-medium">Require two-step sign-in for every admin: {required.data ? "on" : "off"}</p>
      <p className="text-sm text-muted-foreground">
        When on, admin powers only work after the authenticator code. Admins without an app set up lose admin access until they set one up.
      </p>
      <Button variant="outline" className="h-10" disabled={busy || required.isLoading || (!required.data && !canTurnOn)} onClick={flip}>
        {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
        {required.data ? "Turn off" : canTurnOn ? "Turn on" : "Set up and sign in with your code first"}
      </Button>
    </div>
  );
}
