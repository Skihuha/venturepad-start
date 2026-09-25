import { cn } from "@/lib/utils";
import {
  RadialBarChart,
  RadialBar,
  ResponsiveContainer,
  PolarAngleAxis,
} from "recharts";

interface ReadinessRingProps {
  score: number;
  size?: "sm" | "md" | "lg";
  className?: string;
}

function getScoreTier(score: number) {
  if (score >= 85) return { label: "Investment Ready", className: "text-score-ready" };
  if (score >= 70) return { label: "Strong Progress", className: "text-score-high" };
  if (score >= 40) return { label: "Building", className: "text-score-mid" };
  return { label: "Getting Started", className: "text-score-low" };
}

const sizeClasses = {
  sm: "h-24 w-24",
  md: "h-40 w-40",
  lg: "h-56 w-56",
};

export function ReadinessRing({ score, size = "md", className }: ReadinessRingProps) {
  const tier = getScoreTier(score);
  const data = [{ value: score, fill: "hsl(var(--primary))" }];

  return (
    <div className={cn("relative flex flex-col items-center", className)}>
      <div className={cn("relative", sizeClasses[size])}>
        <ResponsiveContainer width="100%" height="100%">
          <RadialBarChart
            cx="50%"
            cy="50%"
            innerRadius="75%"
            outerRadius="100%"
            barSize={size === "lg" ? 14 : size === "md" ? 10 : 6}
            data={data}
            startAngle={90}
            endAngle={-270}
          >
            <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
            <RadialBar
              dataKey="value"
              background={{ fill: "hsl(var(--muted))" }}
              cornerRadius={10}
            />
          </RadialBarChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className={cn("font-sans font-bold", size === "lg" ? "text-4xl" : size === "md" ? "text-2xl" : "text-lg")}>
            {score}
          </span>
        </div>
      </div>
      <span className={cn("mt-2 text-sm font-medium", tier.className)}>
        {tier.label}
      </span>
    </div>
  );
}
