// ── Joining a programme (/join#<token>) ──────────────────────────────────────
// The link in a hub's invite. Shows who invited you and to what, then: sign in or sign up with
// the invited email, choose what to share (founders; everything starts off), join.
// The token stays after the # and is kept on this device through sign-up (lib/cohort.ts).
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Mail } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { GSpeechBubble } from "@/components/g/GSpeechBubble";
import { Loading } from "@/components/cohort/Parts";
import { G_COHORT } from "@/content/g-copy";
import { authCallbackUrl } from "@/lib/auth-redirect";
import { plural, type Unit } from "@/lib/billing";
import { ALWAYS_SEEN, cohortCall, CohortError, errorText, fmtDay, forgetJoin, type InvitePreview, joinPath, rememberJoin, ROLE_NAME, type Scope, SHARING, tokenIn } from "@/lib/cohort";
import { trackEvent } from "@/lib/funnel";
import { MIN_PASSWORD } from "@/lib/password";
import { supabase } from "@/lib/supabase";
import { useAuthStore } from "@/stores/auth-store";

const CLOSED: Record<string, string> = {
  used: "This invite has already been used. If that was you, sign in and open your programme from the menu.",
  cancelled: "This invite was cancelled. Ask your programme for a new one.",
  expired: "This invite has expired. Ask your programme to send it again.",
  over: "This programme has ended.",
};

export default function JoinPage() {
  const { hash } = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user, isLoading, token: session } = useAuthStore();
  const token = tokenIn(hash) ?? tokenIn(joinPath()?.split("#")[1] ?? "");
  const [share, setShare] = useState<Record<Scope, boolean>>({ progress: false, tracker: false, numbers: false });
  useEffect(() => { if (token) rememberJoin(token); }, [token]);

  const { data: inv, error, refetch } = useQuery({ queryKey: ["join", token], queryFn: () => cohortCall<InvitePreview>("preview", { token }), enabled: !!token, retry: false });
  // Nothing to wait for any more: don't send them back here after their next sign-in.
  useEffect(() => { if ((inv && inv.state !== "open") || (error as CohortError | null)?.status === 404) forgetJoin(); }, [inv, error]);

  const join = useMutation({
    mutationFn: () => cohortCall<{ cohort_id: string; role: string; account_role?: string }>("accept", { token, sharing: share }),
    onSuccess: async (r) => {
      forgetJoin();
      trackEvent("cohort_joined", { role: r.role });
      if (user && r.account_role && r.account_role !== user.role) useAuthStore.getState().setUser({ ...user, role: r.account_role as typeof user.role }, session, true);
      await qc.invalidateQueries({ queryKey: ["cohorts"] });
      void qc.invalidateQueries({ queryKey: ["billing"] });
      navigate(r.role === "founder" ? "/programme" : `/portal/${r.cohort_id}/today`, { replace: true });
    },
  });

  if (!token) return <Shell title="Join a programme"><p>Open the link in your invite email. If you've lost it, ask your programme to send it again.</p></Shell>;
  if (error) {
    const gone = (error as CohortError).status === 404;
    return <Shell title={gone ? "This link doesn't work" : "We couldn't open your invite"}><p>{errorText(error)}</p>{!gone && <Button className="h-11" onClick={() => void refetch()}>Try again</Button>}</Shell>;
  }
  if (!inv || isLoading) return <div className="mx-auto max-w-lg"><Loading what="your invite" /></div>;
  if (inv.state !== "open") return <Shell title={`${inv.hub}: ${inv.cohort}`}><p>{CLOSED[inv.state]}</p><Button className="h-11" onClick={() => navigate(user ? "/" : "/login")}>{user ? "Go to VenturePrep" : "Sign in"}</Button></Shell>;

  const founder = inv.role === "founder", right = !!user && user.email.toLowerCase() === inv.email.toLowerCase();
  const pack = (["deck", "meeting", "investor", "dna", "gee"] as Unit[]).filter((u) => inv.allowances[u] > 0).map((u) => plural(u, inv.allowances[u]));
  return (
    <Shell title={`${inv.hub} invited you${founder && inv.startup ? ` and ${inv.startup}` : ""}`}>
      <div>
        <p className="text-lg font-semibold">{inv.cohort}</p>
        <p className="text-sm text-muted-foreground">{fmtDay(inv.start_date)} to {fmtDay(inv.end_date)}{founder ? "" : ` · You'd join as ${/^[aeiou]/i.test(ROLE_NAME[inv.role]) ? "an" : "a"} ${ROLE_NAME[inv.role].toLowerCase()}`}</p>
        {inv.about && <p className="mt-2 text-sm">{inv.about}</p>}
      </div>
      {founder && <p className="text-sm"><b>Paid by your programme:</b> {pack.join(", ")}, until {fmtDay(inv.end_date)}. You pay nothing.</p>}

      {!user ? (founder ? (
        <div className="space-y-3">
          <p className="text-sm">First, an account with <b>{inv.email}</b>. After you confirm your email you'll come back here.</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button className="h-11 flex-1" onClick={() => navigate("/login?signup=1", { state: { join: { email: inv.email, full_name: inv.name ?? "", startup_name: inv.startup ?? "" } } })}>Create my account</Button>
            <Button variant="outline" className="h-11 flex-1" onClick={() => navigate("/login", { state: { join: { email: inv.email } } })}>I have an account</Button>
          </div>
        </div>
      ) : <StaffSignUp inv={inv} onSignIn={() => navigate("/login", { state: { join: { email: inv.email } } })} />
      ) : !right ? (
        <div className="space-y-3" role="alert">
          <p className="text-sm">This invite is for <b>{inv.email}</b>. You're signed in as <b>{user.email}</b>.</p>
          <Button className="h-11" onClick={() => void supabase.auth.signOut({ scope: "local" }).then(() => navigate("/login", { state: { join: { email: inv.email } } }))}>Sign out and use the invited email</Button>
          <p className="text-sm text-muted-foreground">Or ask your programme to invite {user.email} instead.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {founder && <>
            <GSpeechBubble message={G_COHORT.join} />
            <fieldset className="space-y-3">
              <legend className="text-sm font-bold">What do you want to share with {inv.hub}?</legend>
              <p className="text-sm text-muted-foreground">Everything starts off. You can change each one at any time in My programme.</p>
              <SharingSwitches value={share} onChange={(s, on) => setShare({ ...share, [s]: on })} />
              <p className="text-sm text-muted-foreground">{ALWAYS_SEEN}</p>
            </fieldset>
          </>}
          {join.error && <p role="alert" className="text-sm text-destructive">{errorText(join.error)}</p>}
          <Button className="h-12 w-full" disabled={join.isPending} onClick={() => join.mutate()} data-testid="join-accept">{join.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Join {inv.cohort}</Button>
        </div>
      )}
    </Shell>
  );
}

export function SharingSwitches({ value, onChange, disabled }: { value: Record<Scope, boolean>; onChange: (s: Scope, on: boolean) => void; disabled?: boolean }) {
  return (
    <div className="divide-y divide-border/50 rounded-lg border border-border">
      {(Object.keys(SHARING) as Scope[]).map((s) => (
        <div key={s} className="flex items-start gap-3 p-3">
          <div className="min-w-0 flex-1"><Label htmlFor={`share-${s}`} className="text-sm font-semibold">{SHARING[s].title}</Label><p id={`share-${s}-about`} className="text-sm text-muted-foreground">{SHARING[s].body}</p></div>
          <span className="flex h-10 items-center"><Switch id={`share-${s}`} aria-describedby={`share-${s}-about`} checked={value[s]} disabled={disabled} onCheckedChange={(on) => onChange(s, on)} /></span>
        </div>
      ))}
    </div>
  );
}

const Shell = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <Card className="mx-auto max-w-lg space-y-4 p-5 sm:p-6" data-testid="join-page"><h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>{children}</Card>
);

/** Programme staff need a name and a password, not a founder's profile. */
function StaffSignUp({ inv, onSignIn }: { inv: InvitePreview; onSignIn: () => void }) {
  const [name, setName] = useState(inv.name ?? ""), [password, setPassword] = useState("");
  const [sent, setSent] = useState(false);
  const up = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.auth.signUp({ email: inv.email, password, options: { emailRedirectTo: authCallbackUrl(), data: { full_name: name.trim() } } });
      if (error) throw error;
      if (!data.session) setSent(true);
    },
  });
  if (sent) return <div role="status" className="space-y-2"><p className="flex items-center gap-2 font-semibold"><Mail className="h-5 w-5" />Check your email</p><p className="text-sm">We sent a link to <b>{inv.email}</b>. Open it on this device and you'll come back here to join. Already have an account? <button type="button" className="min-h-10 font-semibold text-accent" onClick={onSignIn}>Sign in</button></p></div>;
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); up.mutate(); }}>
      <p className="text-sm">Create your account with <b>{inv.email}</b>.</p>
      <div><Label htmlFor="join-name">Your name</Label><Input id="join-name" autoComplete="name" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} className="mt-1 h-11" /></div>
      <input type="hidden" name="username" autoComplete="username" value={inv.email} readOnly />
      <div><Label htmlFor="join-password">Choose a password ({MIN_PASSWORD} characters or more)</Label><Input id="join-password" type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 h-11" /></div>
      {up.error && <p role="alert" className="text-sm text-destructive">{errorText(up.error)}</p>}
      <div className="flex flex-col gap-2 sm:flex-row"><Button type="submit" className="h-11 flex-1" disabled={up.isPending}>{up.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Create my account</Button>
        <Button type="button" variant="outline" className="h-11 flex-1" onClick={onSignIn}>I have an account</Button></div>
    </form>
  );
}
