// ── Admin › Health ─────────────────────────────────────────────────────────
// 1. Scheduled jobs: last run and failures in the last 24h (admin_job_health()).
// 2. Hidden funding calls: calls the daily link check (opportunities-verify)
//    or an import put in needs_review. Restore one (back to open) or close it.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, RotateCcw, XCircle } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

type Job = {
  jobname: string; schedule: string; active: boolean; last_start: string | null;
  last_status: string | null; last_message: string | null; runs_24h: number; failures_24h: number;
};
type HiddenCall = {
  id: string; title: string; organization: string | null; deadline: string | null; is_rolling: boolean;
  application_url: string | null; source_url: string | null; data_source: string | null;
  last_link_status: number | null; link_check_failures: number | null; verification_note: string | null;
};

const PAGE = 20;
const ago = (iso: string | null) => {
  if (!iso) return "never";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};

export function AdminHealth() {
  const qc = useQueryClient();
  const [shown, setShown] = useState(PAGE);

  const jobs = useQuery({
    queryKey: ["adminJobHealth"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_job_health" as never);
      if (error) throw error;
      return (data ?? []) as Job[];
    },
  });

  const hidden = useQuery({
    queryKey: ["adminHiddenCalls"],
    queryFn: async () => {
      const { data, error, count } = await supabase.from("opportunities")
        .select("id, title, organization, deadline, is_rolling, application_url, source_url, data_source, last_link_status, link_check_failures, verification_note", { count: "exact" })
        .eq("status", "needs_review").order("updated_at", { ascending: false }).limit(500);
      if (error) throw error;
      return { rows: (data ?? []) as HiddenCall[], total: count ?? 0 };
    },
  });

  const decide = useMutation({
    mutationFn: async ({ id, restore }: { id: string; restore: boolean }) => {
      const patch = restore
        ? { status: "open", link_check_failures: 0, verification_note: "Restored by admin", last_verified_at: new Date().toISOString() }
        : { status: "closed", verification_note: "Closed by admin after review" };
      const { error } = await supabase.from("opportunities").update(patch as never).eq("id", id);
      if (error) {
        if (/check constraint/i.test(error.message)) {
          throw new Error("Can't restore: it needs a deadline (or rolling) and an application link or email. Fix it in the funding calls editor first.");
        }
        throw error;
      }
    },
    onSuccess: (_, v) => {
      toast.success(v.restore ? "Restored — it's back in the funding list" : "Closed — it stays hidden");
      qc.invalidateQueries({ queryKey: ["adminHiddenCalls"] });
    },
    onError: (e: any) => toast.error(e?.message || "Could not update"),
  });

  const jobRows = jobs.data ?? [];
  const failing = jobRows.filter((j) => j.failures_24h > 0 || j.last_status === "failed" || !j.active);

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold">Scheduled jobs</h2>
          {jobs.isSuccess && (failing.length === 0
            ? <span className="flex items-center gap-1 text-xs font-semibold text-green-600"><CheckCircle2 className="h-4 w-4" /> All running</span>
            : <span className="flex items-center gap-1 text-xs font-semibold text-red-600"><AlertTriangle className="h-4 w-4" /> {failing.length} need a look</span>)}
        </div>
        <p className="text-xs text-muted-foreground">"Succeeded" means the job started its function. A function's own errors show in the Supabase function logs.</p>
        {jobs.isLoading ? <Loader2 className="h-6 w-6 animate-spin text-primary" /> : jobs.isError ? (
          <p className="text-sm text-red-600">Could not load jobs: {(jobs.error as any)?.message}</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {jobRows.map((j) => {
              const bad = j.failures_24h > 0 || j.last_status === "failed" || !j.active;
              return (
                <Card key={j.jobname} className={cn("p-3 text-sm", bad && "border-red-300")}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold truncate">{j.jobname}</span>
                    <span className={cn("text-xs font-semibold", bad ? "text-red-600" : "text-green-600")}>
                      {!j.active ? "paused" : j.last_status ?? "not run yet"}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    <code>{j.schedule}</code> · last run {ago(j.last_start)} · {j.runs_24h} runs, {j.failures_24h} failed (24h)
                  </p>
                  {bad && j.last_message && <p className="text-xs text-red-600 mt-1 break-words">{j.last_message}</p>}
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Hidden funding calls {hidden.data ? `(${hidden.data.total})` : ""}</h2>
        <p className="text-xs text-muted-foreground">
          Hidden after two failed link checks, or imported without enough detail to show. Restore one only after opening its link.
        </p>
        {hidden.isLoading ? <Loader2 className="h-6 w-6 animate-spin text-primary" /> : hidden.isError ? (
          <p className="text-sm text-red-600">Could not load: {(hidden.error as any)?.message}</p>
        ) : !hidden.data?.rows.length ? (
          <Card className="p-6 text-center text-sm text-muted-foreground">Nothing hidden.</Card>
        ) : (
          <>
            {hidden.data.rows.slice(0, shown).map((c) => {
              const link = c.application_url || c.source_url;
              return (
                <Card key={c.id} className="p-4">
                  <div className="flex flex-col sm:flex-row sm:items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold break-words">{c.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {c.organization || "Unknown organisation"} · {c.deadline ? `closes ${c.deadline}` : c.is_rolling ? "rolling" : "no deadline"} · {c.data_source || "unknown source"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Link check: {c.last_link_status ?? "not checked"}{c.link_check_failures ? ` · ${c.link_check_failures} failures` : ""}
                        {c.verification_note ? ` · ${c.verification_note}` : ""}
                      </p>
                      {link && (
                        <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-primary underline min-h-[40px] sm:min-h-0">
                          Open link <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <Button size="sm" variant="outline" className="h-10 sm:h-8" disabled={decide.isPending}
                        onClick={() => decide.mutate({ id: c.id, restore: true })}>
                        <RotateCcw className="h-4 w-4 mr-1" /> Restore
                      </Button>
                      <Button size="sm" variant="outline" className="h-10 sm:h-8 text-red-700 border-red-300" disabled={decide.isPending}
                        onClick={() => decide.mutate({ id: c.id, restore: false })}>
                        <XCircle className="h-4 w-4 mr-1" /> Close
                      </Button>
                    </div>
                  </div>
                </Card>
              );
            })}
            {shown < hidden.data.rows.length && (
              <Button variant="outline" className="w-full h-10" onClick={() => setShown((n) => n + PAGE)}>
                Show {Math.min(PAGE, hidden.data.rows.length - shown)} more
              </Button>
            )}
          </>
        )}
      </section>
    </div>
  );
}
