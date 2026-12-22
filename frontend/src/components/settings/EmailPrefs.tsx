// ── Email settings: one switch per kind of email (email_prefs) ───────────────
// Receipts, sign-in codes and the welcome email always go; everything else here
// can be switched off, also from the "Stop these" link in each email.
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { useAuthStore } from "@/stores/auth-store";
import { loadEmailPrefs, PREF_LIST, saveEmailPref, type EmailPrefRow, type PrefKey } from "@/lib/email";

export function EmailPrefs() {
  const { toast } = useToast();
  const role = useAuthStore((s) => s.user?.role) ?? "founder";
  const [prefs, setPrefs] = useState<EmailPrefRow | null>(null);
  useEffect(() => { loadEmailPrefs().then(setPrefs).catch(() => setPrefs(null)); }, []);

  const change = async (key: PrefKey, on: boolean) => {
    if (!prefs) return;
    setPrefs({ ...prefs, [key]: on });
    try {
      await saveEmailPref(key, on);
      toast({ title: on ? "Turned on" : "Turned off" });
    } catch (e) {
      setPrefs((p) => (p ? { ...p, [key]: !on } : p));
      toast({ title: (e as Error).message, variant: "destructive" });
    }
  };

  const rows = PREF_LIST.filter((p) => !p.roles || role === "admin" || p.roles.includes(role as "founder"));
  return (
    <Card className="p-4 sm:p-6" data-testid="email-prefs">
      <h2 className="font-semibold">Emails</h2>
      <p className="text-sm text-muted-foreground mb-2">Receipts, sign-in codes and your welcome email always arrive. Choose the rest.</p>
      <ul className="divide-y">
        {rows.map((p) => (
          <li key={p.key}>
            <label className="flex items-start justify-between gap-4 py-3 min-h-[48px] cursor-pointer">
              <span>
                <span className="block font-medium text-sm">{p.label}</span>
                <span className="block text-xs text-muted-foreground mt-0.5">{p.help}</span>
              </span>
              <Switch
                checked={!!prefs?.[p.key]} disabled={!prefs}
                onCheckedChange={(v) => change(p.key, v)} aria-label={p.label}
                data-testid={`pref-${p.key}`} className="mt-0.5 shrink-0"
              />
            </label>
          </li>
        ))}
      </ul>
    </Card>
  );
}
