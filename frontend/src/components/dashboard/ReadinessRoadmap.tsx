import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Mic, Wand2, Target, Stethoscope, BookOpen,
  ChevronRight, Loader2, RefreshCw, Info, Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useNavigate } from "react-router-dom";

interface PriorityAction {
  rank: number;
  tool: string;
  dimension: string;
  current_score: number;
  target_score: number;
  action: string;
  why: string;
  estimated_sessions: number;
}

interface RoadmapData {
  priority_actions: PriorityAction[];
  weekly_focus: string;
  investor_readiness_level: "early" | "mid" | "late" | "ready";
  next_milestone: string;
}

const TOOL_ICONS: Record<string, React.ElementType> = {
  voice: Mic,
  deck: Wand2,
  simulation: Target,
  video: Mic,
  advisor: BookOpen,
  default: Zap,
};

const TOOL_HREFS: Record<string, string> = {
  // Pitch Master (voice/video) and Deck Maker are parked for the MVP (lib/mvp.ts).
  voice: "/simulation",
  deck: "/deck/review",
  simulation: "/simulation",
  video: "/simulation",
  advisor: "/advisors",
};

const READINESS_LEVELS = ["early", "mid", "late", "ready"] as const;
const READINESS_LABELS: Record<string, string> = {
  early: "Early Stage",
  mid: "Mid Stage",
  late: "Late Stage",
  ready: "Investor Ready",
};

function ScorePill({ score }: { score: number }) {
  const color =
    score >= 8
      ? "bg-green-500/15 text-green-600 dark:text-green-400"
      : score >= 6
      ? "bg-brand-500/15 text-brand-600 dark:text-brand-400"
      : "bg-red-500/15 text-red-600 dark:text-red-400";
  return (
    <span className={cn("text-xs font-bold px-2 py-0.5 rounded-full", color)}>
      {score}/10
    </span>
  );
}

function ActionCard({ action }: { action: PriorityAction }) {
  const [showWhy, setShowWhy] = useState(false);
  const navigate = useNavigate();
  const Icon = TOOL_ICONS[action.tool] ?? TOOL_ICONS.default;
  const href = TOOL_HREFS[action.tool] ?? "/dashboard";

  return (
    <div className="flex items-start gap-3 p-4 rounded-lg border border-border bg-card hover:border-primary/30 transition-colors">
      <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
        <Icon className="h-4 w-4 text-primary" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1 flex-wrap">
          <span className="font-semibold text-sm">{action.dimension}</span>
          <div className="flex items-center gap-1">
            <ScorePill score={action.current_score} />
            <ChevronRight className="h-3 w-3 text-muted-foreground" />
            <ScorePill score={action.target_score} />
          </div>
        </div>
        <p className="text-sm text-muted-foreground mb-2 leading-snug">{action.action}</p>
        <div className="flex items-center gap-3 flex-wrap">
          <span className="text-xs text-muted-foreground">
            ~{action.estimated_sessions} session{action.estimated_sessions !== 1 ? "s" : ""}
          </span>
          <button
            className="text-xs text-primary flex items-center gap-1 hover:underline"
            onClick={() => setShowWhy((v) => !v)}
          >
            <Info className="h-3 w-3" />
            Why this matters
          </button>
          <Button
            size="sm"
            variant="outline"
            className="h-6 text-xs px-2 ml-auto"
            onClick={() => navigate(href)}
          >
            Start <ChevronRight className="h-3 w-3 ml-1" />
          </Button>
        </div>
        {showWhy && (
          <p className="text-xs text-muted-foreground mt-2 p-2 rounded bg-muted/50 border border-border/50">
            {action.why}
          </p>
        )}
      </div>
    </div>
  );
}

export function ReadinessRoadmap() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const { data, isLoading, error } = useQuery({
    queryKey: ["roadmap"],
    queryFn: () => apiClient.get<{ roadmap_data: RoadmapData | null }>("/personalization/roadmap"),
    staleTime: 300_000,
  });

  const generateMutation = useMutation({
    mutationFn: () => apiClient.post<{ roadmap_data: RoadmapData }>("/personalization/roadmap/generate", {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["roadmap"] }),
  });

  const roadmap = data?.roadmap_data;
  const readinessIndex = READINESS_LEVELS.indexOf(
    (roadmap?.investor_readiness_level as any) ?? "early"
  );
  const readinessProgress = ((readinessIndex + 1) / READINESS_LEVELS.length) * 100;

  if (isLoading) {
    return (
      <Card className="p-6">
        <div className="flex items-center gap-2 mb-4">
          <div className="h-5 w-5 rounded bg-muted animate-pulse" />
          <div className="h-4 w-40 rounded bg-muted animate-pulse" />
        </div>
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 rounded-lg bg-muted animate-pulse" />
          ))}
        </div>
      </Card>
    );
  }

  if (!roadmap) {
    return (
      <Card className="p-6 border-dashed">
        <div className="text-center py-4">
          <Zap className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-50" />
          <h3 className="font-semibold mb-1">No roadmap yet</h3>
          <p className="text-sm text-muted-foreground mb-4 max-w-xs mx-auto">
            Run Agent 0 or record a pitch to generate your personalized readiness roadmap.
          </p>
          <div className="flex gap-3 justify-center">
            <Button size="sm" variant="outline" onClick={() => navigate("/agent0")}>
              Run Agent 0
            </Button>
            <Button
              size="sm"
              className="bg-[hsl(var(--accent))] text-black hover:opacity-90"
              onClick={() => generateMutation.mutate()}
              disabled={generateMutation.isPending}
            >
              {generateMutation.isPending ? (
                <Loader2 className="h-3 w-3 animate-spin mr-1" />
              ) : null}
              Generate Roadmap
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-6">
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div>
          <h3 className="font-semibold text-base">Adaptive Readiness Roadmap</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Personalized steps to become investor-ready
          </p>
        </div>
        <Button
          size="sm"
          variant="ghost"
          className="h-8 w-8 p-0"
          onClick={() => generateMutation.mutate()}
          disabled={generateMutation.isPending}
          title="Regenerate roadmap"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", generateMutation.isPending && "animate-spin")} />
        </Button>
      </div>

      {/* Readiness level progress */}
      <div className="mb-5 p-3 rounded-lg bg-muted/40 border border-border/50">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium text-muted-foreground">Investor Readiness</span>
          <Badge
            variant="outline"
            className="text-xs border-[hsl(var(--accent))]/40 text-[hsl(var(--accent))]"
          >
            {READINESS_LABELS[roadmap.investor_readiness_level] ?? roadmap.investor_readiness_level}
          </Badge>
        </div>
        <Progress
          value={readinessProgress}
          className="h-2 [&>div]:bg-[hsl(var(--accent))]"
        />
        <div className="flex justify-between mt-1">
          {READINESS_LEVELS.map((lvl) => (
            <span
              key={lvl}
              className={cn(
                "text-[10px]",
                lvl === roadmap.investor_readiness_level
                  ? "text-[hsl(var(--accent))] font-semibold"
                  : "text-muted-foreground"
              )}
            >
              {lvl === "early" ? "Early" : lvl === "mid" ? "Mid" : lvl === "late" ? "Late" : "Ready"}
            </span>
          ))}
        </div>
      </div>

      {/* Weekly focus */}
      <div className="mb-4 p-3 rounded-lg bg-[hsl(var(--accent))]/10 border border-[hsl(var(--accent))]/20">
        <p className="text-xs font-semibold text-[hsl(var(--accent))] mb-1 flex items-center gap-1">
          <Zap className="h-3 w-3" /> This Week's Focus
        </p>
        <p className="text-sm text-foreground">{roadmap.weekly_focus}</p>
      </div>

      {/* Priority actions */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
          Priority Actions
        </p>
        {(roadmap.priority_actions || []).slice(0, 5).map((action) => (
          <ActionCard key={action.rank} action={action} />
        ))}
      </div>

      {/* Next milestone */}
      {roadmap.next_milestone && (
        <div className="mt-4 pt-4 border-t border-border/50">
          <p className="text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">Next milestone: </span>
            {roadmap.next_milestone}
          </p>
        </div>
      )}
    </Card>
  );
}
