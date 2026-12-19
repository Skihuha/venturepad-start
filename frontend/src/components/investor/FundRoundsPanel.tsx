// ── Investor dashboard: "Your rounds in our data" (claimed funds only) ───────
// The fund confirms the rounds it was in ("confirmed by the fund" on company pages) or
// reports one that is wrong. Shown only when the person has claimed a fund.
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { companyHref } from "@/lib/profile-links";
import { usd } from "@/lib/investor-insights";
import { trust, type FundRound } from "@/lib/data-trust";
import { ReportError } from "@/components/market-intel/ReportError";

function Row({ r }: { r: FundRound }) {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: () => trust.confirm(r.deal_id, r.investor_id, !r.confirmed),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fund-my-rounds"] }),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't save"),
  });
  return (
    <li className="py-2 flex flex-col sm:flex-row sm:items-center gap-2 text-sm">
      <div className="flex-1 min-w-0">
        <Link to={companyHref(r.company_slug)} className="font-medium hover:underline">{r.company}</Link>
        <span className="text-muted-foreground"> · {r.stage ?? "round"} · {usd(r.amount_usd)} · {r.date ?? "date not known"} · {r.role.replace("_", " ")}</span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <ReportError kind="deal" id={r.deal_id} label={`${r.company}, ${r.stage ?? "round"}`} compact />
        <Button variant={r.confirmed ? "outline" : "default"} className="h-10" disabled={m.isPending} onClick={() => m.mutate()}>
          {r.confirmed ? "Confirmed — undo" : "We were in this round"}
        </Button>
      </div>
    </li>
  );
}

export function FundRoundsPanel() {
  const { data } = useQuery({ queryKey: ["fund-my-rounds"], queryFn: trust.myRounds, staleTime: 60_000 });
  const [n, setN] = useState(20);
  if (!data?.length) return null;
  const confirmed = data.filter((r) => r.confirmed).length;
  return (
    <Card className="p-4 space-y-2" data-testid="fund-rounds">
      <h2 className="font-semibold">Your rounds in our data</h2>
      <p className="text-sm text-muted-foreground">
        {confirmed} of {data.length} confirmed. Confirmed rounds show "confirmed by the fund" on company pages. If a round is wrong, report it and we'll correct it.
      </p>
      <ul className="divide-y">{data.slice(0, n).map((r) => <Row key={`${r.deal_id}:${r.investor_id}`} r={r} />)}</ul>
      {data.length > n && <Button variant="outline" className="h-10 w-full" onClick={() => setN(n + 20)}>Show 20 more ({data.length - n} left)</Button>}
    </Card>
  );
}
