// ── Opt in to the Monday market email (email_prefs.weekly_market, off by default) ─
// "card": a Home card until they answer. "tick": a box on the welcome screen.
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
      <label className="flex items-start gap-3 rounded-lg border border-border p-3 min-h-[52px] cursor-pointer" data-testid="weekly-optin-tick">
        <Checkbox checked={on} onCheckedChange={(v) => set(v === true)} className="mt-0.5" aria-label="Weekly market email" />
        <span className="text-sm"><span className="font-semibold block">Email me the weekly market roundup</span><span className="text-xs text-muted-foreground">{BLURB} Stop any time.</span></span>
      </label>
    );
  }
  if (on !== false || answered) return null;
  return (
    <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center" data-testid="weekly-optin-card">
      <p className="min-w-0 flex-1 text-sm"><span className="font-medium">Monday market email.</span> <span className="text-muted-foreground">{BLURB}</span></p>
      <div className="flex shrink-0 gap-2">
        <Button size="sm" variant="outline" className="h-10" onClick={() => set(true)}>Yes, send it</Button>
        <Button size="sm" variant="ghost" className="h-10" onClick={() => set(false)}>No thanks</Button>
      </div>
    </Card>
  );
}
