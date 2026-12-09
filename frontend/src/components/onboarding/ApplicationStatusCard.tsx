// ── Application status (advisors and investors awaiting approval) ────────────
// A clear timeline instead of a blank screen: applied → under review →
// approved, with the expected wait and what happens next.
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, XCircle, Circle } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/lib/utils";

type AppStatus = { status: string; rejection_reason?: string | null };

export function ApplicationStatusCard({ kind, verified = false }: { kind: "advisor" | "investor"; verified?: boolean }) {
  const { data } = useQuery({
    queryKey: [`${kind}ApplicationStatus`],
    queryFn: () => apiClient.get<AppStatus>(`/${kind}/application-status`),
    staleTime: 60_000,
  });
  const status = verified ? "approved" : data?.status;
  if (!status || status === "approved" || status === "not_applied") return null;

  if (status === "rejected") {
    return (
      <Card className="p-5 border-destructive/30 bg-destructive/5 flex items-start gap-3" data-testid="application-status">
        <XCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold text-sm">Your application wasn't approved</p>
          <p className="text-sm text-muted-foreground mt-1">
            {data?.rejection_reason || "Reply to the decision email if you think this is a mistake."}
          </p>
        </div>
      </Card>
    );
  }

  const steps = [
    { label: "Application sent", done: true },
    { label: "Under review (usually within 48 hours)", done: false, current: true },
    { label: kind === "advisor" ? "Approved: your profile goes live to founders" : "Approved: full investor tools open", done: false },
  ];
  return (
    <Card className="p-5 border-primary/30 bg-primary/5" data-testid="application-status">
      <p className="font-semibold text-sm flex items-center gap-2"><Clock className="h-4 w-4 text-primary" /> Your application is under review</p>
      <ol className="mt-3 space-y-2">
        {steps.map((s) => (
          <li key={s.label} className="flex items-center gap-2 text-sm">
            {s.done ? <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
              : <Circle className={cn("h-4 w-4 shrink-0", s.current ? "text-primary" : "text-muted-foreground/50")} />}
            <span className={cn(s.current ? "font-medium text-foreground" : s.done ? "text-foreground" : "text-muted-foreground")}>{s.label}</span>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground mt-3">
        {kind === "advisor"
          ? "Meanwhile, complete your profile below: photo, bio, price and availability. Complete profiles get booked first."
          : "Meanwhile, you can set your thesis and read the market signals below."}
      </p>
    </Card>
  );
}
