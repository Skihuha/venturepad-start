// ── "Share with my programme" on a deck review or a pitch debrief ────────────
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Share2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { cohortCall, currentCohort, errorText, type StartupView, useMyCohorts } from "@/lib/cohort";

export function ShareWithProgramme({ kind, reportId, className }: { kind: "deck" | "sim"; reportId: string; className?: string }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const c = currentCohort(useMyCohorts().data);
  const live = c?.status === "live";
  const { data: v } = useQuery({ queryKey: ["cohort", "home", c?.id], queryFn: () => cohortCall<StartupView>("home", { cohort_id: c!.id }), enabled: live, staleTime: 60_000, retry: false });
  const on = !!v?.reports.some((r) => r.report_id === reportId);
  const act = useMutation({
    mutationFn: () => cohortCall("share_report", { cohort_id: c!.id, kind, report_id: reportId, on: !on }),
    onSuccess: () => { toast({ title: on ? "Not shared any more" : `Shared with ${c!.hub}`, description: on ? undefined : "Its admins and your mentor can open this report and comment on it. Everyone who opens it is listed in My programme." }); void qc.invalidateQueries({ queryKey: ["cohort"] }); },
    onError: (e) => toast({ title: errorText(e), variant: "destructive" }),
  });
  if (!live || !v) return null;
  return <Button variant="outline" className={className ?? "h-11 gap-1.5"} disabled={act.isPending} aria-pressed={on} onClick={() => act.mutate()} data-testid="share-with-programme">{act.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}{on ? `Shared with ${c.hub}. Stop sharing` : `Share with ${c.hub}`}</Button>;
}
