// ── What to fix, across Founder DNA, the deck and practice (lib/fix-first.ts) ─
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { loadFixInput, rankFixes, unchecked } from "@/lib/fix-first";

export function useFixes() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["fix-first"], queryFn: loadFixInput, staleTime: 60_000 });
  const [busy, setBusy] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ id: string; title: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const i = q.data;
  const checked = !!i && (i.dna.length > 0 || !!i.deck || !!i.sim);
  const setDone = async (id: string, title: string, done: boolean) => {
    setBusy(id); setFailed(false);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase.from("dna_fixes" as any) as any).update({ done_at: done ? new Date().toISOString() : null }).eq("id", id);
    if (error) setFailed(true); else setUndo(done ? { id, title } : null);
    await qc.invalidateQueries({ queryKey: ["fix-first"] });
    setBusy(null);
  };
  return {
    loading: q.isLoading, error: q.isError, retry: () => q.refetch(), checked,
    items: i ? rankFixes(i) : [],
    todo: i ? unchecked({ dnaAny: i.dna.length > 0, deck: i.deck, sim: i.sim }) : [],
    busy, undo, failed, setDone,
  };
}
export type Fixes = ReturnType<typeof useFixes>;
