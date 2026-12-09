import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";

// "Count me for investors": opt-in behind the investor view of Market Signals
// (RPC investor_ready_founders). Only counts by sector and stage are ever shown,
// and only for founders with a readiness score of 75 or more. Off by default.
async function readVisibility(): Promise<boolean> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return false;
  const { data } = await supabase.from("founder_profiles").select("visible_to_investors").eq("user_id", session.user.id).maybeSingle();
  return !!data?.visible_to_investors;
}

async function writeVisibility(on: boolean) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Sign in first");
  const uid = session.user.id;
  const { data: row } = await supabase.from("founder_profiles").select("id").eq("user_id", uid).maybeSingle();
  const { error } = row
    ? await supabase.from("founder_profiles").update({ visible_to_investors: on }).eq("id", row.id)
    : await supabase.from("founder_profiles").insert({ user_id: uid, visible_to_investors: on });
  if (error) throw error;
}

export function InvestorVisibilityCard() {
  const qc = useQueryClient();
  const { data: on = false, isLoading } = useQuery({ queryKey: ["investor-visibility"], queryFn: readVisibility, staleTime: 60_000 });
  const save = useMutation({
    mutationFn: writeVisibility,
    onMutate: (next) => qc.setQueryData(["investor-visibility"], next),
    onSuccess: (_d, next) => toast.success(next ? "You'll be counted once your readiness score reaches 75." : "You're no longer counted."),
    onError: (e: any) => {
      toast.error(e?.message || "Couldn't save");
      qc.invalidateQueries({ queryKey: ["investor-visibility"] });
    },
  });

  return (
    <Card className="p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-medium text-sm">Count me for investors</p>
          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
            Investors on VenturePrep see how many investor-ready founders there are in each sector and stage.
            Turn this on to be included once your readiness score reaches 75. They see numbers only, never your name or company.
          </p>
        </div>
        <Switch
          checked={on}
          disabled={isLoading || save.isPending}
          onCheckedChange={(v) => save.mutate(v)}
          aria-label="Count me for investors"
          className="shrink-0 mt-1"
        />
      </div>
    </Card>
  );
}
