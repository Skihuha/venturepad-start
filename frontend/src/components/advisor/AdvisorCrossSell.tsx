/**
 * Compact advisor recommendation strip shown at the bottom of an AI report
 * (Deck Doctor, Voice Coach, Video Review, Simulation, Founder DNA).
 *
 * Renders nothing while loading or if no advisors match — this is a
 * cross-sell, not a core part of the report, so it should never look broken.
 */
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Star, ArrowRight, BadgeCheck } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";

type CrossSellContext = "deck" | "voice" | "video" | "simulation" | "agent0";

interface RecommendedAdvisor {
  id: string;
  full_name: string;
  avatar_url?: string | null;
  verified?: boolean;
  avg_rating?: number;
  rating?: number;
  expertise?: string[];
  expertise_areas?: string[];
  review_price_usd?: number;
}

const CONTEXT_COPY: Record<CrossSellContext, string> = {
  deck: "Want a human to go deeper on this deck?",
  voice: "Want a human to coach your delivery?",
  video: "Want a human to coach your delivery?",
  simulation: "Want to prep further with a human advisor?",
  agent0: "Want an advisor who matches your founder profile?",
};

export default function AdvisorCrossSell({ context }: { context: CrossSellContext }) {
  const navigate = useNavigate();

  const { data, isLoading } = useQuery({
    queryKey: ["advisorRecommendations", context],
    queryFn: () =>
      apiClient.get<{ context: string; advisors: RecommendedAdvisor[] }>(
        "/advisor/recommendations",
        { context }
      ),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const advisors = data?.advisors ?? [];
  if (isLoading || advisors.length === 0) return null;

  return (
    <Card className="p-4 border-primary/20 bg-primary/5">
      <div className="flex items-center justify-between mb-3">
        <p className="text-sm font-semibold text-foreground/90">{CONTEXT_COPY[context]}</p>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-xs gap-1 text-primary hover:text-primary"
          onClick={() => navigate("/advisors")}
        >
          View all advisors <ArrowRight className="h-3 w-3" />
        </Button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {advisors.map((a) => {
          const rating = a.avg_rating || a.rating || 0;
          const areas = a.expertise_areas || a.expertise || [];
          return (
            <button
              key={a.id}
              onClick={() => navigate("/advisors")}
              className="flex items-center gap-2.5 p-2.5 rounded-[8px] border bg-background hover:border-primary/40 transition-colors text-left"
            >
              {a.avatar_url ? (
                <img src={a.avatar_url} alt={a.full_name} className="h-9 w-9 rounded-full object-cover shrink-0" />
              ) : (
                <div className="h-9 w-9 rounded-full bg-primary/10 text-primary font-bold text-xs flex items-center justify-center shrink-0">
                  {a.full_name.split(" ").map((n) => n[0]).join("").slice(0, 2)}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <span className="text-xs font-semibold truncate">{a.full_name}</span>
                  {a.verified && <BadgeCheck className="h-3 w-3 text-primary shrink-0" />}
                </div>
                <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                  {rating > 0 && (
                    <span className="flex items-center gap-0.5">
                      <Star className="h-2.5 w-2.5 fill-brand-400 text-brand-400" /> {rating.toFixed(1)}
                    </span>
                  )}
                  {areas[0] && <span className="truncate">{rating > 0 ? "· " : ""}{areas[0]}</span>}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </Card>
  );
}
