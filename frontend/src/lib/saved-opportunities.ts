// Founders save funding calls; the opportunity-reminders Edge Function emails
// them 7 days and 1 day before each saved call closes.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

const KEY = ["saved-opportunities"];

async function loadSavedIds(): Promise<Set<string>> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return new Set();
  const { data, error } = await supabase.from("saved_opportunities" as never).select("opportunity_id");
  if (error) throw error;
  return new Set(((data ?? []) as { opportunity_id: string }[]).map((r) => r.opportunity_id));
}

export function useSavedOpportunities() {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: KEY, queryFn: loadSavedIds, staleTime: 60_000 });
  const toggle = useMutation({
    mutationFn: async (id: string) => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Sign in to save funding calls.");
      const saved = query.data?.has(id);
      const { error } = saved
        ? await supabase.from("saved_opportunities" as never).delete().eq("opportunity_id", id)
        : await supabase.from("saved_opportunities" as never).insert({ user_id: session.user.id, opportunity_id: id } as never);
      if (error && !/duplicate key/i.test(error.message)) throw error;
      return !saved;
    },
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: KEY });
      const prev = qc.getQueryData<Set<string>>(KEY);
      const next = new Set(prev ?? []);
      if (next.has(id)) next.delete(id); else next.add(id);
      qc.setQueryData(KEY, next);
      return { prev };
    },
    onError: (_e, _id, ctx) => { if (ctx?.prev) qc.setQueryData(KEY, ctx.prev); },
    onSettled: () => qc.invalidateQueries({ queryKey: KEY }),
  });
  return { saved: query.data ?? new Set<string>(), toggle };
}
