// ── Advisor setup checklist ──────────────────────────────────────────────────
// Complete profiles get booked; this shows what's missing and links to it.
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Circle, ArrowRight } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/lib/utils";

export function advisorSetupSteps(advisor: any, articleCount: number) {
  const expertise = advisor?.expertise ?? advisor?.expertise_areas;
  return [
    { key: "fee", label: "Set your fee (founders can't ask for a review without one)", done: Number(advisor?.pricing?.standard_usd) > 0, tab: "profile" },
    { key: "photo", label: "Add a photo", done: !!advisor?.avatar_url, tab: "profile" },
    { key: "bio", label: "Write a bio founders can judge you by (80+ characters)", done: (advisor?.bio || "").trim().length >= 80, tab: "profile" },
    { key: "expertise", label: "List your expertise", done: Array.isArray(expertise) ? expertise.length > 0 : !!expertise, tab: "profile" },
    { key: "calendar", label: "Add a booking calendar link", done: !!advisor?.calendar_link, tab: "profile" },
    { key: "linkedin", label: "Add your LinkedIn", done: !!advisor?.linkedin_url, tab: "profile" },
    { key: "article", label: "Publish your first article", done: articleCount > 0, tab: "insights" },
  ];
}

export function AdvisorSetupChecklist({ advisor, onOpenTab }: { advisor: any; onOpenTab: (tab: string) => void }) {
  const { data: myArticles = [] } = useQuery({
    queryKey: ["myArticles"],
    queryFn: () => apiClient.get<any[]>("/articles/my"),
    staleTime: 60_000,
  });
  const steps = advisorSetupSteps(advisor, Array.isArray(myArticles) ? myArticles.length : 0);
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  return (
    <Card className="p-5" data-testid="advisor-setup">
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold text-sm">Finish your profile</p>
        <span className="text-xs text-muted-foreground tabular-nums">{done} of {steps.length}</span>
      </div>
      <div className="mt-2 h-1.5 rounded-full bg-muted overflow-hidden">
        <div className="h-full bg-primary transition-all" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ul className="mt-3 divide-y divide-border/50">
        {steps.map((s) => (
          <li key={s.key}>
            <button type="button" disabled={s.done} onClick={() => onOpenTab(s.tab)}
              className="w-full flex items-center gap-2 py-2.5 min-h-[40px] text-left text-sm disabled:cursor-default">
              {s.done ? <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" /> : <Circle className="h-4 w-4 text-muted-foreground shrink-0" />}
              <span className={cn("flex-1", s.done && "text-muted-foreground line-through")}>{s.label}</span>
              {!s.done && <ArrowRight className="h-3.5 w-3.5 text-primary shrink-0" />}
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
