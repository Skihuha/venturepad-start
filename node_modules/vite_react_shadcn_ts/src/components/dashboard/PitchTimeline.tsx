import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ChevronDown, ChevronUp, Mic, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { cn } from "@/lib/utils";
import { useNavigate } from "react-router-dom";

interface TimelineSession {
  id: string;
  status: string;
  created_at: string;
  overall_score: number | null;
  deep_analysis: any;
  dimensions_score: any;
}

interface TimelineData {
  timeline: TimelineSession[];
}

// ── SVG line chart (no external lib) ─────────────────────────────────────────
function MiniLineChart({
  values,
  width = 200,
  height = 60,
  color = "hsl(var(--accent))",
}: {
  values: number[];
  width?: number;
  height?: number;
  color?: string;
}) {
  if (values.length < 2) return null;

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const padding = 6;

  const points = values.map((v, i) => {
    const x = padding + (i / (values.length - 1)) * (width - padding * 2);
    const y = padding + ((max - v) / range) * (height - padding * 2);
    return `${x},${y}`;
  });

  const polyline = points.join(" ");
  const lastPt = points[points.length - 1].split(",");

  return (
    <svg width={width} height={height} className="overflow-visible">
      <polyline
        points={polyline}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {values.map((v, i) => {
        const [x, y] = points[i].split(",").map(Number);
        return (
          <circle
            key={i}
            cx={x}
            cy={y}
            r="3"
            fill={color}
            stroke="white"
            strokeWidth="1.5"
          />
        );
      })}
    </svg>
  );
}

// ── Sparkline row ─────────────────────────────────────────────────────────────
function SparklineRow({
  label,
  values,
}: {
  label: string;
  values: number[];
}) {
  const last = values[values.length - 1] ?? 0;
  const prev = values[values.length - 2] ?? last;
  const diff = last - prev;

  return (
    <div className="flex items-center gap-3">
      <span className="text-xs text-muted-foreground w-28 flex-shrink-0">{label}</span>
      <MiniLineChart values={values} width={120} height={32} />
      <span className="text-sm font-semibold tabular-nums w-8">{last.toFixed(1)}</span>
      {diff > 0.3 ? (
        <TrendingUp className="h-3.5 w-3.5 text-green-500" />
      ) : diff < -0.3 ? (
        <TrendingDown className="h-3.5 w-3.5 text-red-500" />
      ) : (
        <Minus className="h-3.5 w-3.5 text-muted-foreground" />
      )}
    </div>
  );
}

function extractScore(session: TimelineSession, key: string): number | null {
  const da = session.deep_analysis;
  if (!da) return session.overall_score ?? null;

  // Try delivery / content sub-scores
  if (da.delivery?.[key] !== undefined) return da.delivery[key];
  if (da.content?.[key] !== undefined) return da.content[key];
  return null;
}

export function PitchTimeline() {
  const [expanded, setExpanded] = useState(false);
  const navigate = useNavigate();

  const { data, isLoading } = useQuery({
    queryKey: ["pitchTimeline"],
    queryFn: () => apiClient.get<TimelineData>("/personalization/pitch-timeline"),
    staleTime: 60_000,
  });

  const sessions = (data?.timeline ?? []).filter((s) => s.status === "completed" && s.overall_score != null);

  const overallScores = sessions.map((s) => s.overall_score ?? 0);
  const contentScores = sessions.map((s) => extractScore(s, "problem_clarity") ?? s.overall_score ?? 0);
  const tractionScores = sessions.map((s) => extractScore(s, "traction_signal") ?? s.overall_score ?? 0);
  const deliveryScores = sessions.map((s) => {
    const da = s.deep_analysis;
    if (!da?.delivery) return s.overall_score ?? 0;
    const vals = Object.values(da.delivery) as number[];
    return vals.reduce((a, b) => a + b, 0) / (vals.length || 1);
  });
  const energyScores = sessions.map((s) => extractScore(s, "energy") ?? s.overall_score ?? 0);

  // Insights
  const bestIdx = overallScores.indexOf(Math.max(...overallScores));
  const bestSession = sessions[bestIdx];

  let mostImproved = "";
  let consistentWeakness = "";
  if (sessions.length >= 2) {
    const lastContent = contentScores[contentScores.length - 1];
    const prevContent = contentScores[contentScores.length - 2];
    const lastTraction = tractionScores[tractionScores.length - 1];
    const prevTraction = tractionScores[tractionScores.length - 2];

    mostImproved =
      lastContent - prevContent > lastTraction - prevTraction
        ? "Content Clarity"
        : "Traction Signals";

    const avgContent = contentScores.reduce((a, b) => a + b, 0) / contentScores.length;
    const avgEnergy = energyScores.reduce((a, b) => a + b, 0) / energyScores.length;
    consistentWeakness = avgContent < avgEnergy ? "Content Depth" : "Energy & Delivery";
  }

  return (
    <Card className="p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="font-semibold text-base">Pitch Progress Timeline</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            {sessions.length} completed session{sessions.length !== 1 ? "s" : ""}
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 gap-1 text-xs"
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          {expanded ? "Collapse" : "Expand"}
        </Button>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-8 rounded bg-muted animate-pulse" />
          ))}
        </div>
      ) : sessions.length < 2 ? (
        <div className="text-center py-8 text-muted-foreground">
          <Mic className="h-10 w-10 mx-auto mb-3 opacity-30" />
          <p className="text-sm font-medium">Record at least 2 pitches to see your progress</p>
          <p className="text-xs mt-1 mb-4">Each session builds your improvement timeline</p>
          <Button
            size="sm"
            className="bg-[hsl(var(--accent))] text-black hover:opacity-90"
            onClick={() => navigate("/pitch?tab=voice")}
          >
            Record a Pitch
          </Button>
        </div>
      ) : (
        <>
          {/* Overall score chart */}
          <div className="mb-4">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
              Overall Score
            </p>
            <div className="flex items-end gap-2">
              <MiniLineChart values={overallScores} width={240} height={70} />
              <div className="text-right">
                <p className="text-2xl font-bold text-[hsl(var(--accent))]">
                  {overallScores[overallScores.length - 1].toFixed(1)}
                </p>
                <p className="text-xs text-muted-foreground">Latest</p>
              </div>
            </div>
          </div>

          {/* Insights row */}
          <div className="grid grid-cols-3 gap-3 mb-4">
            {bestSession && (
              <div className="p-2.5 rounded-lg bg-green-500/10 border border-green-500/20">
                <p className="text-xs text-green-600 dark:text-green-400 font-semibold">Best Session</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {new Date(bestSession.created_at).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "short",
                  })}
                  {" — "}
                  {(bestSession.overall_score ?? 0).toFixed(1)}/10
                </p>
              </div>
            )}
            {mostImproved && (
              <div className="p-2.5 rounded-lg bg-blue-500/10 border border-blue-500/20">
                <p className="text-xs text-blue-600 dark:text-blue-400 font-semibold">Most Improved</p>
                <p className="text-xs text-muted-foreground mt-0.5">{mostImproved}</p>
              </div>
            )}
            {consistentWeakness && (
              <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20">
                <p className="text-xs text-amber-600 dark:text-amber-400 font-semibold">Watch Area</p>
                <p className="text-xs text-muted-foreground mt-0.5">{consistentWeakness}</p>
              </div>
            )}
          </div>

          {/* Sparklines — shown when expanded */}
          {expanded && (
            <div className="space-y-2 border-t border-border/50 pt-4">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                Dimension Trends
              </p>
              <SparklineRow label="Content Clarity" values={contentScores} />
              <SparklineRow label="Traction Signal" values={tractionScores} />
              <SparklineRow label="Delivery Avg" values={deliveryScores} />
              <SparklineRow label="Energy" values={energyScores} />
            </div>
          )}
        </>
      )}
    </Card>
  );
}
