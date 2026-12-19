// ── Company profile: its rounds in order ─────────────────────────────────────
// Round, date, amount, lead and the others, months since the last round, size step-up,
// investors who came back, and every article that reported it (lib/investor-insights.ts).
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { investorHref } from "@/lib/profile-links";
import { insights, usd } from "@/lib/investor-insights";
import { trust } from "@/lib/data-trust";
import { Badge } from "@/components/ui/badge";
import { ReportError, Corrections } from "@/components/market-intel/ReportError";

const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return "source"; } };

export function RoundHistory({ companyId }: { companyId: string }) {
  const { data: h } = useQuery({ queryKey: ["company-round-history", companyId], queryFn: () => insights.company(companyId), staleTime: 10 * 60_000 });
  const dealIds = (h?.rounds ?? []).map((r) => r.deal_id);
  const { data: confirmed } = useQuery({ queryKey: ["fund-confirmed", dealIds.join(",")], queryFn: () => trust.confirmedIn(dealIds), enabled: dealIds.length > 0, staleTime: 10 * 60_000 });
  const mark = (deal: string, inv: string) => confirmed?.has(`${deal}:${inv}`) ? <Badge variant="outline" className="ml-1 text-xs">confirmed by the fund</Badge> : null;
  if (!h || !h.rounds.length) return null;
  return (
    <Card className="p-4 space-y-3">
      <h2 className="font-semibold">Rounds in order</h2>
      <ol className="space-y-3">
        {h.rounds.map((r) => (
          <li key={r.deal_id} className="border-l-2 border-primary/40 pl-3 text-sm space-y-1">
            <div className="font-medium">{r.round_no}. {r.stage ?? "Round"} · {usd(r.amount_usd)} · {r.date ?? "date not known"}</div>
            {(r.months_since_prev != null || r.step_up != null) && (
              <div className="text-muted-foreground">
                {r.months_since_prev != null ? `${Math.round(r.months_since_prev)} months after the last round` : ""}
                {r.step_up != null ? `${r.months_since_prev != null ? " · " : ""}${r.step_up}× its size` : ""}
              </div>
            )}
            {r.leads.length > 0 && (
              <div><span className="text-muted-foreground">Led by </span>{r.leads.map((i, k) => <span key={i.id}><Link className="underline" to={investorHref(i.slug)}>{i.name}</Link>{mark(r.deal_id, i.id)}{k < r.leads.length - 1 ? ", " : ""}</span>)}</div>
            )}
            {r.others.length > 0 && (
              <div><span className="text-muted-foreground">With </span>{r.others.map((i, k) => <span key={i.id}><Link className="hover:underline" to={investorHref(i.slug)}>{i.name}</Link>{mark(r.deal_id, i.id)}{k < r.others.length - 1 ? ", " : ""}</span>)}</div>
            )}
            {r.returning.length > 0 && <div className="text-muted-foreground">Came back: {r.returning.join(", ")}</div>}
            <div className="flex flex-wrap gap-x-3 text-xs items-center">
              {r.sources.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className="underline min-h-10 inline-flex items-center">{s.site || host(s.url)}</a>)}
              <ReportError kind="deal" id={r.deal_id} label={`${r.stage ?? "Round"}, ${r.date ?? "date not known"}`} compact />
            </div>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">
        {h.sized_rounds ? `${usd(h.total_raised_usd)} raised across ${h.sized_rounds} round${h.sized_rounds === 1 ? "" : "s"} with a known size.` : "No round with a known size."}
      </p>
      <Corrections kind="company" id={companyId} />
    </Card>
  );
}
