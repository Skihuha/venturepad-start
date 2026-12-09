import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Users2, MapPin, ArrowRight, Info, TrendingUp } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { companyHref, investorHref } from "@/lib/profile-links";

// ── Raising like you ─────────────────────────────────────────────────────────
// Companies in the founder's sector and country, most recent round first, with
// who backed that round. Lives on the Funding page (tab "Raising like you") and,
// as a 3-company teaser, in the Investor Agent. Was "Similar Companies" on
// Market Intelligence. Data: cloud route /market-intel/raising-like-you.

export interface RaisingCompany {
  id: string;
  slug: string | null;
  name: string;
  description: string;
  website: string;
  sectors: string[];
  countries: string[];
  rounds: number;
  total_raised_usd: number;
  latest_round: { stage: string | null; amount_usd: number | null; date: string | null };
  backers: { id: string; slug: string | null; name: string }[];
}

interface RaisingResponse {
  items: RaisingCompany[];
  total: number;
  scope: { sector: string | null; country: string | null; from_profile: boolean; widened: boolean };
}

const PAGE = 20;

function usd(n: number | null): string {
  if (!n) return "Undisclosed";
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `$${Math.round(n / 1_000)}K`;
  return `$${n}`;
}

function when(date: string | null): string {
  if (!date) return "";
  return new Date(date).toLocaleDateString("en-GB", { month: "short", year: "numeric" });
}

export function useRaisingLikeYou(limit: number, sector?: string, country?: string) {
  return useQuery({
    queryKey: ["raising-like-you", limit, sector || "", country || ""],
    queryFn: () => apiClient.get<RaisingResponse>("/market-intel/raising-like-you", { limit, sector: sector || undefined, country: country || undefined }),
    staleTime: 5 * 60_000,
    retry: 1,
  });
}

function scopeLine(s: RaisingResponse["scope"]): string {
  const where = [s.sector, s.country].filter(Boolean).join(" · ");
  if (!where) return "All companies we track";
  return s.from_profile ? `${where} (from your profile)` : where;
}

function RaisingCard({ c }: { c: RaisingCompany }) {
  return (
    <Card className="p-4 flex flex-col gap-2 min-w-0">
      <div className="flex items-start justify-between gap-2">
        <Link to={companyHref(c.slug || c.id)} className="font-bold leading-tight hover:text-accent min-h-[40px] flex items-center">{c.name}</Link>
        <span className="text-xs font-semibold rounded-full bg-accent/15 px-2 py-0.5 shrink-0">{c.latest_round.stage || "Round"}</span>
      </div>
      <p className="text-xs text-muted-foreground flex items-center gap-1">
        <TrendingUp className="h-3 w-3" /> {usd(c.latest_round.amount_usd)}{c.latest_round.date ? ` · ${when(c.latest_round.date)}` : ""}
        {c.rounds > 1 && <span> · {c.rounds} rounds, {usd(c.total_raised_usd)} total</span>}
      </p>
      {c.description && <p className="text-sm text-muted-foreground line-clamp-2">{c.description}</p>}
      <p className="text-xs text-muted-foreground flex items-center gap-1"><MapPin className="h-3 w-3" /> {c.countries.slice(0, 2).join(", ") || "—"}</p>
      <div className="text-xs pt-2 border-t mt-auto">
        <span className="text-muted-foreground">Backed by </span>
        {c.backers.length ? c.backers.slice(0, 3).map((b, i) => (
          <span key={b.id}>
            {i > 0 && ", "}
            <Link to={investorHref(b.slug || b.id)} className="font-semibold hover:text-accent">{b.name}</Link>
          </span>
        )) : <span className="text-muted-foreground">investors not disclosed</span>}
        {c.backers.length > 3 && <span className="text-muted-foreground"> +{c.backers.length - 3}</span>}
      </div>
    </Card>
  );
}

/** Full tab on the Funding page. */
export function RaisingLikeYouPanel() {
  const [limit, setLimit] = useState(PAGE);
  const { data, isLoading, isError, refetch } = useRaisingLikeYou(limit);

  if (isLoading && !data) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-56 rounded-[8px] border bg-card animate-pulse" />)}
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div className="text-center py-20 bg-card border rounded-[8px]">
        <Users2 className="h-10 w-10 text-destructive mx-auto mb-3 opacity-50" />
        <h3 className="font-semibold">Couldn't load companies</h3>
        <Button variant="outline" size="sm" className="mt-3 h-10" onClick={() => refetch()}>Try again</Button>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <p className="text-sm">
          <span className="font-semibold">{data.total}</span> companies like yours that raised · <span className="text-muted-foreground">{scopeLine(data.scope)}</span>
        </p>
        <Link to="/investor-agent" className="inline-flex items-center gap-1 text-sm font-semibold min-h-[40px] underline underline-offset-2">
          Find investors for you <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
      {data.scope.widened && (
        <p className="text-xs text-muted-foreground flex items-center gap-1"><Info className="h-3.5 w-3.5" /> No tracked deals in your country for this sector yet, so this shows the sector across Africa.</p>
      )}
      {!data.scope.from_profile && !data.scope.sector && !data.scope.country && (
        <p className="text-xs text-muted-foreground flex items-center gap-1"><Info className="h-3.5 w-3.5" /> Add your sector and country to your profile (Founder DNA asks for them) to narrow this to companies like yours.</p>
      )}
      {data.items.length === 0 ? (
        <div className="text-center py-20 bg-card border rounded-[8px] px-4">
          <Users2 className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-50" />
          <h3 className="font-semibold">No tracked raises like yours yet</h3>
          <p className="text-sm text-muted-foreground mt-1">Companies appear here as we track their funding rounds.</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.items.map((c) => <RaisingCard key={c.id} c={c} />)}
          </div>
          {data.total > data.items.length && (
            <div className="flex justify-center">
              <Button variant="outline" className="h-11 px-6" onClick={() => setLimit((n) => n + PAGE)} disabled={isLoading} data-testid="raising-more">
                Show {Math.min(PAGE, data.total - data.items.length)} more <span className="text-muted-foreground ml-1">({data.total - data.items.length} left)</span>
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Short block in the Investor Agent: three companies like yours and who backed them. */
export function RaisingLikeYouTeaser({ sector, country }: { sector?: string; country?: string }) {
  const { data } = useRaisingLikeYou(3, sector, country);
  if (!data || data.items.length === 0) return null;
  return (
    <Card className="p-4 sm:p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold text-sm flex items-center gap-2"><Users2 className="h-4 w-4 text-accent" /> Companies like yours, and who backed them</h3>
        <Link to="/opportunities?tab=raising" className="text-xs font-semibold underline underline-offset-2 min-h-[40px] flex items-center shrink-0">See all {data.total}</Link>
      </div>
      <ul className="divide-y">
        {data.items.map((c) => (
          <li key={c.id} className="py-2.5 text-sm">
            <div className="flex items-baseline justify-between gap-2">
              <Link to={companyHref(c.slug || c.id)} className="font-semibold hover:text-accent truncate">{c.name}</Link>
              <span className="text-xs text-muted-foreground shrink-0">{c.latest_round.stage || "Round"} · {usd(c.latest_round.amount_usd)}{c.latest_round.date ? ` · ${when(c.latest_round.date)}` : ""}</span>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5 truncate">
              {c.backers.length ? <>Backed by {c.backers.slice(0, 3).map((b) => b.name).join(", ")}</> : "Investors not disclosed"}
            </p>
          </li>
        ))}
      </ul>
    </Card>
  );
}
