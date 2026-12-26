// ── /seed-round-size (public): how big is a seed round in Africa? ────────────
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { AnswerHead, Gone, Loading, NextStep, Wrap } from "@/components/public/blocks";
import { loadPublicPage, publicPageKey, type SeedSizePage, type SizeRow } from "@/lib/public-pages";
import { usd } from "@/lib/market-explorer";
import { seedSeo, useSeo } from "@/lib/seo";

function Sizes({ title, first, rows, note }: { title: string; first: string; rows: SizeRow[]; note?: string }) {
  if (!rows.length) return null;
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-semibold">{title}</h2>
      <div className="overflow-x-auto" tabIndex={0} role="group" aria-label={title}>
        <table className="w-full text-sm"><thead><tr className="text-left text-muted-foreground"><th className="py-2 pr-3 font-medium">{first}</th><th className="py-2 pr-3 font-medium">Median</th><th className="py-2 pr-3 font-medium">Middle half</th><th className="py-2 font-medium">Rounds</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.name} className="border-t border-border/50"><td className="py-3 pr-3 font-semibold">{r.name}</td><td className="py-3 pr-3 tabular-nums">{usd(r.median)}</td><td className="py-3 pr-3 tabular-nums whitespace-nowrap">{usd(r.low)} to {usd(r.high)}</td><td className="py-3 tabular-nums">{r.n}</td></tr>)}</tbody></table>
      </div>
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
    </section>
  );
}

export default function SeedRoundSizePage() {
  const q = useQuery({ queryKey: publicPageKey("seed-round-size"), queryFn: () => loadPublicPage<SeedSizePage>("seed-round-size"), staleTime: 60 * 60_000 });
  const s = q.data;
  useSeo("/seed-round-size", s ? seedSeo(s, usd) : null);
  if (s === null) return <Gone />;
  if (!s) return <Loading error={q.error} retry={() => void q.refetch()} />;
  const seed = s.stages.find((x) => x.name === "Seed")!;
  return (
    <Wrap testid="seed-size">
      <AnswerHead title="How big is a seed round in Africa?" updated={s.updated}
        answer={<>The median seed round in Africa is {usd(seed.median)}, from {seed.n} published rounds in VenturePrep's records over the last two years. Half of them were between {usd(seed.low)} and {usd(seed.high)}.</>} />
      <Sizes title="Pre-seed, seed and Series A" first="Stage" rows={s.stages} note="Last two years. The middle half leaves out the smallest and largest quarter of rounds." />
      <Sizes title="Seed rounds by country" first="Country" rows={s.countries} note="Last two years. Only countries with at least 10 seed rounds that gave an amount." />
      <Sizes title="Seed rounds by year" first="Year" rows={s.years} note="Only years with at least 10 seed rounds that gave an amount. Our older records are thinner, so read changes between years with care." />
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">How to read this</h2>
        <p className="text-sm leading-relaxed">We count equity rounds whose article names the stage and the amount. Larger rounds are announced more often than small ones, so the true middle is probably lower. Use it to check your number, not to set it: raise what gets you to your next milestone.</p>
      </section>
      <p><Link to="/tools/dilution-calculator" className="underline inline-flex min-h-10 items-center">How much of your company would that cost you? Try the calculator</Link></p>
      <NextStep line="See who led seed rounds in your sector and country." />
    </Wrap>
  );
}
