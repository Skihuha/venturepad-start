// ── What MyGee's background checks found (gee_checks, written by gee-checks) ──
// New strong-fit investors, new funding calls that fit, a deck older than the
// Vault's numbers. Shown in Home's list until the founder dismisses them.
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

export interface GeeCheck {
  id: string; kind: "investors" | "call" | "deck_stale"; title: string; body: string; link: string;
  action_label: string; created_at: string; seen_at: string | null;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = () => supabase.from("gee_checks" as any) as any;

async function loadChecks(): Promise<GeeCheck[]> {
  const { data, error } = await table().select("id, kind, title, body, link, action_label, created_at, seen_at")
    .is("dismissed_at", null).order("created_at", { ascending: false }).limit(5);
  if (error) return [];
  return (data ?? []) as GeeCheck[];
}

export function useGeeChecks() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["gee-checks"], queryFn: loadChecks, staleTime: 60_000 });
  const checks = data ?? [];
  const unseen = checks.filter((c) => !c.seen_at).map((c) => c.id);
  // Opening Home counts as seeing them ("New" goes next time; they stay until dismissed).
  useEffect(() => {
    if (unseen.length) void table().update({ seen_at: new Date().toISOString() }).in("id", unseen).then(() => {});
  }, [unseen.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const dismiss = async (id: string) => {
    qc.setQueryData<GeeCheck[]>(["gee-checks"], (old) => (old ?? []).filter((c) => c.id !== id));
    await table().update({ dismissed_at: new Date().toISOString() }).eq("id", id);
  };
  return { checks, loading: isLoading, dismiss };
}
