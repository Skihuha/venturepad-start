// ── Reminder emails on/off (email_prefs.nudges; missing row = on) ─────────────
import { useEffect, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/hooks/use-toast";

export function NudgesSwitch() {
  const { toast } = useToast();
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    supabase.from("email_prefs" as never).select("nudges").maybeSingle()
      .then(({ data }) => setOn((data as { nudges?: boolean } | null)?.nudges ?? true));
  }, []);
  const change = async (v: boolean) => {
    setOn(v);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { error } = await supabase.from("email_prefs" as never)
      .upsert({ user_id: user.id, nudges: v, updated_at: new Date().toISOString() } as never, { onConflict: "user_id" });
    if (error) { setOn(!v); toast({ title: "Couldn't save that", variant: "destructive" }); }
    else toast({ title: v ? "Reminders on" : "Reminders off" });
  };
  return (
    <div className="flex items-center justify-between gap-4" data-testid="nudges-switch">
      <div>
        <p className="font-medium text-sm">Reminders and next steps</p>
        <p className="text-xs text-muted-foreground">Emails when an investor follow-up is due, and a short nudge with your next step if you've been away a while.</p>
      </div>
      <Switch checked={!!on} disabled={on === null} onCheckedChange={change} aria-label="Reminder emails" />
    </div>
  );
}
