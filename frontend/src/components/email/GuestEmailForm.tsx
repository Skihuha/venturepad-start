// ── Founder DNA for guests: the report by email, no account needed ───────────
// The consent wording matches GUEST_CONSENT_TEXT in supabase/functions/founder-dna.
import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Loader2, Mail } from "@/components/icons";
import { founderDna, DnaError } from "@/lib/founder-dna";
import { trackEvent } from "@/lib/funnel";
import { HumanCheck, humanCheckOn } from "./HumanCheck";

export const GUEST_CONSENT_TEXT = "Email me my Founder DNA report. VenturePrep may also email me about funding and tools for founders like me. I can unsubscribe any time.";

type Payload = Omit<Parameters<typeof founderDna.guestReport>[0], "email" | "consent">;

export function GuestEmailForm({ payload }: { payload: () => Payload }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const onToken = useCallback((t: string | null) => setToken(t), []);

  if (done) {
    return (
      <div className="rounded-lg bg-muted p-4 text-left text-sm space-y-1" role="status" data-testid="dna-guest-sent">
        <p className="font-semibold">Sent to {done}.</p>
        <p className="text-muted-foreground">Check your inbox (and spam folder) in a minute. Sign up free to keep the full report and get your starter package.</p>
      </div>
    );
  }
  if (!open) {
    return (
      <Button variant="outline" className="min-h-[44px] gap-2" onClick={() => setOpen(true)} data-testid="dna-guest-open">
        <Mail className="h-4 w-4" /> Email it to me instead
      </Button>
    );
  }
  const submit = async () => {
    const e = email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(e)) { setErr("Enter a valid email address."); return; }
    if (!consent) { setErr("Tick the box so we can email you."); return; }
    if (humanCheckOn && !token) { setErr("Complete the check above the button first."); return; }
    setBusy(true); setErr("");
    try {
      await founderDna.guestReport({ ...payload(), email: e, consent: true, turnstile: token ?? undefined });
      trackEvent("dna_guest_emailed");
      setDone(e);
    } catch (x) {
      setErr(x instanceof DnaError || x instanceof Error ? x.message : "That didn't work. Try again.");
    } finally { setBusy(false); }
  };
  return (
    <div className="text-left space-y-3 rounded-lg border p-4" data-testid="dna-guest-form">
      <label className="block text-sm font-medium" htmlFor="dna-guest-email">Your email</label>
      <Input id="dna-guest-email" type="email" inputMode="email" autoComplete="email" placeholder="you@startup.com"
        value={email} onChange={(x) => setEmail(x.target.value)} onKeyDown={(x) => x.key === "Enter" && submit()} />
      <label className="flex items-start gap-3 text-sm cursor-pointer min-h-[40px]">
        <Checkbox checked={consent} onCheckedChange={(v) => setConsent(v === true)} className="mt-0.5" aria-label="I agree" data-testid="dna-guest-consent" />
        <span className="text-muted-foreground">{GUEST_CONSENT_TEXT}</span>
      </label>
      <HumanCheck onToken={onToken} />
      {err && <p className="text-sm text-destructive" role="alert">{err}</p>}
      <Button className="w-full min-h-[44px]" disabled={busy} onClick={submit}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null} Email my report
      </Button>
    </div>
  );
}
