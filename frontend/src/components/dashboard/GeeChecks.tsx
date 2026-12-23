// ── "MyGee checked for you" on Home ─────────────────────────────────────────────
// What gee-checks (scheduled) found for this founder: new strong-fit investors since
// last week, new funding calls that fit their Founder DNA, a deck older than the
// numbers in their Vault. MyGee reports and links to the tool; the founder decides.
// Shown only once there is something; the founder can dismiss each one.
import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Users, CalendarDays, FileText, X } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { supabase } from "@/lib/supabase";
import { GAvatar } from "@/components/g/GAvatar";
import { G_DASHBOARD } from "@/content/g-copy";

interface GeeCheck {
  id: string; kind: "investors" | "call" | "deck_stale"; title: string; body: string; link: string;
  action_label: string; created_at: string; seen_at: string | null;
}
const ICON = { investors: Users, call: CalendarDays, deck_stale: FileText } as const;

async function loadChecks(): Promise<GeeCheck[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.from("gee_checks" as any) as any)
    .select("id, kind, title, body, link, action_label, created_at, seen_at")
    .is("dismissed_at", null).order("created_at", { ascending: false }).limit(5);
  if (error) return [];
  return (data ?? []) as GeeCheck[];
}

export function GeeChecks() {
  const qc = useQueryClient();
  const { data: checks } = useQuery({ queryKey: ["gee-checks"], queryFn: loadChecks, staleTime: 60_000 });
  const unseen = (checks ?? []).filter((c) => !c.seen_at).map((c) => c.id);

  // Opening Home counts as seeing them (the dot goes; they stay until dismissed).
  useEffect(() => {
    if (!unseen.length) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    void (supabase.from("gee_checks" as any) as any).update({ seen_at: new Date().toISOString() }).in("id", unseen);
  }, [unseen.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!checks?.length) return null;
  const dismiss = async (id: string) => {
    qc.setQueryData<GeeCheck[]>(["gee-checks"], (old) => (old ?? []).filter((c) => c.id !== id));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase.from("gee_checks" as any) as any).update({ dismissed_at: new Date().toISOString() }).eq("id", id);
  };
  return (
    <Card className="p-4" data-testid="home-gee-checks">
      <div className="flex items-center gap-2">
        <GAvatar size="sm" />
        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{G_DASHBOARD.checksTitle}</p>
      </div>
      <p className="text-xs text-muted-foreground mt-1">{G_DASHBOARD.checksHow}</p>
      <ul className="mt-3 space-y-3">
        {checks.map((c) => {
          const Icon = ICON[c.kind] ?? FileText;
          return (
            <li key={c.id} className="flex items-start gap-2.5">
              <Icon className="h-5 w-5 shrink-0 mt-0.5 text-accent" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">
                  {!c.seen_at && <span className="inline-block h-2 w-2 rounded-full bg-accent mr-1.5 align-middle" aria-label="New" />}
                  {c.title}
                </p>
                <p className="text-sm text-muted-foreground">{c.body}</p>
                <Link to={c.link} className="text-sm text-accent font-bold inline-flex items-center gap-1 min-h-10">
                  {c.action_label} <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <button type="button" onClick={() => dismiss(c.id)} aria-label={`Dismiss: ${c.title}`}
                className="h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-md text-muted-foreground hover:bg-muted">
                <X className="h-4 w-4" />
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
