import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { BookOpen, RefreshCw, Archive, TrendingUp, AlertCircle, BarChart3, FileEdit } from "@/components/icons";
import { cn } from "@/lib/utils";

interface PromptsStats {
  total_active: number;
  ai_generated: number;
  archived: number;
  top_prompts: Array<{ title: string; usage_count: number }>;
}

export default function AdminPromptsWorkflowPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [runLog, setRunLog] = useState<string[]>([]);

  const { data: stats, isLoading } = useQuery<PromptsStats>({
    queryKey: ["adminPromptsStats"],
    queryFn: () => apiClient.get("/admin/stats/prompts"),
    staleTime: 60_000,
  });

  const runWorkflow = useMutation({
    mutationFn: () => apiClient.post("/admin/triggers/prompts", {}),
    onMutate: () => {
      setRunLog((l) => [...l, `[${new Date().toLocaleTimeString()}] Starting prompts generation workflow...`]);
    },
    onSuccess: (data: any) => {
      const r = data?.result || {};
      setRunLog((l) => [
        ...l,
        `[${new Date().toLocaleTimeString()}] ✅ Complete — seeded: ${r.seeded ?? 0}, generated: ${r.generated ?? 0}, archived: ${r.archived ?? 0}`,
      ]);
      queryClient.invalidateQueries({ queryKey: ["adminPromptsStats"] });
      toast({ title: "Prompts workflow complete ✅" });
    },
    onError: (err: any) => {
      setRunLog((l) => [...l, `[${new Date().toLocaleTimeString()}] ❌ Error: ${err.detail || err.message}`]);
      toast({ title: "Workflow failed", variant: "destructive" });
    },
  });

  return (
    <div className="max-w-5xl mx-auto space-y-8 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-sans text-3xl font-bold tracking-tight">Prompts Workflow</h1>
          <p className="text-muted-foreground mt-1">Manage AI prompt generation, seeding, and archival</p>
        </div>
        <button
          onClick={() => runWorkflow.mutate()}
          disabled={runWorkflow.isPending}
          className={cn(
            "flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold text-white transition-all",
            runWorkflow.isPending
              ? "bg-primary/60 cursor-not-allowed"
              : "bg-primary hover:bg-primary/90 shadow-sm"
          )}
        >
          <RefreshCw className={cn("h-4 w-4", runWorkflow.isPending && "animate-spin")} />
          {runWorkflow.isPending ? "Running..." : "Run Workflow Now"}
        </button>
      </div>

      {/* Stats */}
      {isLoading ? (
        <div className="grid grid-cols-3 gap-4">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="bg-card border rounded-[8px] p-5 animate-pulse h-28" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-4">
          {[
            { label: "Active Prompts", value: stats?.total_active ?? 0, icon: BookOpen, color: "text-primary" },
            { label: "AI Generated", value: stats?.ai_generated ?? 0, icon: FileEdit, color: "text-violet-600" },
            { label: "Archived", value: stats?.archived ?? 0, icon: Archive, color: "text-muted-foreground" },
          ].map((s) => (
            <div key={s.label} className="bg-card border rounded-[8px] p-5 shadow-sm">
              <div className="flex items-center gap-3 mb-3">
                <s.icon className={cn("h-5 w-5", s.color)} />
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{s.label}</span>
              </div>
              <p className="font-sans text-3xl font-bold">{s.value}</p>
            </div>
          ))}
        </div>
      )}

      {/* Top prompts */}
      {(stats?.top_prompts?.length ?? 0) > 0 && (
        <div className="bg-card border rounded-[8px] p-6 shadow-sm">
          <h2 className="font-sans font-bold text-lg mb-4 flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-primary" />
            Most Used Prompts
          </h2>
          <div className="space-y-2">
            {stats!.top_prompts.map((p, i) => (
              <div key={i} className="flex items-center justify-between p-3 rounded-[8px] bg-muted/50">
                <div className="flex items-center gap-3">
                  <span className="h-6 w-6 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center shrink-0">
                    {i + 1}
                  </span>
                  <span className="text-sm font-medium">{p.title}</span>
                </div>
                <span className="text-xs text-muted-foreground font-mono">{p.usage_count} uses</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Workflow info */}
      <div className="bg-card border rounded-[8px] p-6 shadow-sm">
        <h2 className="font-sans font-bold text-lg mb-4 flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-primary" />
          Workflow Steps
        </h2>
        <div className="space-y-3 text-sm">
          {[
            { step: "1", label: "Seed categories", desc: "Creates the 9 prompt categories if they don't exist yet" },
            { step: "2", label: "Seed base prompts", desc: "Seeds 12 curated base prompts (Fundraising, Market Sizing, Pitch Deck, etc.) on first run" },
            { step: "3", label: "AI generation", desc: "Uses Claude Haiku to generate 3 new prompts for 3 randomly selected categories with Africa/emerging markets focus" },
            { step: "4", label: "Archive old prompts", desc: "Archives AI-generated prompts older than 60 days with zero usage count" },
          ].map((item) => (
            <div key={item.step} className="flex items-start gap-4 p-3 rounded-[8px] bg-muted/50">
              <span className="h-6 w-6 rounded-full bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                {item.step}
              </span>
              <div>
                <p className="font-semibold text-foreground">{item.label}</p>
                <p className="text-muted-foreground text-xs mt-0.5">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground mt-4 flex items-center gap-1.5">
          <AlertCircle className="h-3.5 w-3.5" />
          Scheduled automatically every Monday at 07:00 UTC
        </p>
      </div>

      {/* Run log */}
      {runLog.length > 0 && (
        <div className="bg-card border rounded-[8px] p-6 shadow-sm">
          <h2 className="font-sans font-bold text-lg mb-3">Run Log</h2>
          <div className="bg-muted/60 rounded-[8px] p-4 font-mono text-xs space-y-1.5">
            {runLog.map((line, i) => (
              <p key={i} className={cn(
                line.includes("✅") ? "text-emerald-600" :
                line.includes("❌") ? "text-destructive" :
                "text-muted-foreground"
              )}>
                {line}
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
