// ── /investors (public): every country, sector and fund page we publish ──────
import { useQuery } from "@tanstack/react-query";
import { Link, Navigate } from "react-router-dom";
import { AnswerHead, Loading, NextStep, Wrap } from "@/components/public/blocks";
import { loadPageIndex, PAGE_INDEX_KEY } from "@/lib/public-pages";
import { useAuthStore } from "@/stores/auth-store";

export default function InvestorsHubPage() {
  const signedIn = useAuthStore((s) => !!s.user);
  const q = useQuery({ queryKey: PAGE_INDEX_KEY, queryFn: loadPageIndex, staleTime: 60 * 60_000 });
  if (signedIn) return <Navigate to="/market-intelligence" replace />;
  if (!q.data) return <Loading error={q.error} retry={() => void q.refetch()} />;
  const sectors = q.data.filter((p) => p.kind === "sector"), funds = q.data.filter((p) => p.kind === "fund");
  const countries = [...new Set(sectors.map((s) => s.country!))].sort();
  return (
    <Wrap testid="investors-hub">
      <AnswerHead title="Who invests in African startups?"
        answer="Pick a country and sector to see investors who backed startups there in the last three years. Every name comes from a published funding round, with the article that reported it." />
      {countries.map((c) => (
        <section key={c} className="space-y-3">
          <h2 className="text-xl font-semibold">Investors in {c}</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {sectors.filter((s) => s.country === c).map((s) => (
              <li key={s.key}><Link to={`/${s.key}`} className="block rounded-lg border border-border p-4 min-h-[64px] hover:border-accent/50">
                <span className="block font-semibold">{s.sector} startups in {c}</span>
                <span className="block text-sm text-muted-foreground">{s.investors} investors in {s.rounds} rounds</span>
              </Link></li>
            ))}
          </ul>
        </section>
      ))}
      {funds.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">Investors in the most rounds</h2>
          <ul className="grid gap-x-6 sm:grid-cols-2">
            {funds.map((f) => <li key={f.key}><Link to={`/${f.key}`} className="flex min-h-11 items-center justify-between gap-3 border-b border-border/50 text-sm hover:text-accent"><span className="font-semibold">{f.name}</span><span className="text-muted-foreground shrink-0">{f.rounds} rounds</span></Link></li>)}
          </ul>
        </section>
      )}
      <p className="text-sm text-muted-foreground">We publish a country and sector once it has at least 8 rounds and 20 investors in three years. Fewer than that isn't a useful list.</p>
      <NextStep line="Your sector isn't here, or you want the ones that fit your stage?" />
    </Wrap>
  );
}
