// ── Opt in to the Monday market email (email_prefs.weekly_market, off by default) ─
// "card": a Home card until they answer. "tick": a box on the welcome screen.
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Mail } from "@/components/icons";
import { useToast } from "@/hooks/use-toast";
import { loadEmailPrefs, saveEmailPref } from "@/lib/email";
import { trackEvent } from "@/lib/funnel";

const ANSWERED = "vp-weekly-answered";
const BLURB = "Every Monday: new funding calls that fit you, recent deals, active investors and next week's events.";

export function WeeklyOptIn({ variant }: { variant: "card" | "tick" }) {
  const { toast } = useToast();
  const [on, setOn] = useState<boolean | null>(null);
  const [answered, setAnswered] = useState(() => { try { return !!localStorage.getItem(ANSWERED); } catch { return false; } });
  useEffect(() => { loadEmailPrefs().then((p) => setOn(p.weekly_market)).catch(() => setOn(null)); }, []);

  const set = async (v: boolean) => {
    try { localStorage.setItem(ANSWERED, "1"); } catch { /* storage blocked */ }
    setAnswered(true);
    if (!v && !on) return; // "No thanks" with nothing to change
    setOn(v);
    try {
      await saveEmailPref("weekly_market", v);
      if (v) trackEvent("weekly_optin", { from: variant });
      if (variant === "card") toast({ title: v ? "You're in. First one arrives Monday." : "Okay, no weekly email." });
    } catch (e) {
      setOn(!v);
      toast({ title: (e as Error).message, variant: "destructive" });
    }
  };

  if (variant === "tick") {
    if (on === null) return null;
    return (
      <label className="flex items-start gap-3 rounded-[10px] border border-border p-3 min-h-[52px] cursor-pointer" data-testid="weekly-optin-tick">
        <Checkbox checked={on} onCheckedChange={(v) => set(v === true)} className="mt-0.5" aria-label="Weekly market email" />
        <span className="text-sm"><span className="font-semibold block">Email me the weekly market roundup</span><span className="text-xs text-muted-foreground">{BLURB} Stop any time.</span></span>
      </label>
    );
  }
  if (on !== false || answered) return null;
  return (
    <Card className="p-4" data-testid="weekly-optin-card">
      <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5"><Mail className="h-3.5 w-3.5" /> Monday market email</p>
      <p className="text-sm mt-1">{BLURB}</p>
      <div className="flex gap-2 mt-3">
        <Button size="sm" className="h-10 flex-1" onClick={() => set(true)}>Yes, send it</Button>
        <Button size="sm" variant="ghost" className="h-10" onClick={() => set(false)}>No thanks</Button>
      </div>
    </Card>
  );
}
