// ── /investors/:country/:sector (public) ─────────────────────────────────────
// "Who invests in fintech startups in Kenya?" Up to 10 investors, each with the startups they
// backed and the articles. The full list and the reasons each fits stay behind sign-up.
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { AnswerHead, Article, Gone, Loading, NextStep, Wrap } from "@/components/public/blocks";
import { loadPageIndex, loadPublicPage, PAGE_INDEX_KEY, publicPageKey, shownDate, type SectorPage } from "@/lib/public-pages";
import { usd } from "@/lib/market-explorer";
import { sectorSeo, useSeo } from "@/lib/seo";

export default function WhoInvestsPage() {
  const { country = "", sector = "" } = useParams();
  const key = `investors/${country}/${sector}`;
  const q = useQuery({ queryKey: publicPageKey(key), queryFn: () => loadPublicPage<SectorPage>(key), staleTime: 60 * 60_000 });
  const index = useQuery({ queryKey: PAGE_INDEX_KEY, queryFn: loadPageIndex, staleTime: 60 * 60_000 });
  const p = q.data;
  useSeo(`/${key}`, p ? sectorSeo(p) : null);
  if (p === null) return <Gone />;
  if (!p) return <Loading error={q.error} retry={() => void q.refetch()} />;
  const near = (index.data ?? []).filter((x) => x.kind === "sector" && x.key !== key && (x.country === p.country || x.noun === p.noun));
  const repeat = p.top.filter((x) => x.startups > 1);
  return (
    <Wrap testid="who-invests">
      <AnswerHead title={`Who invests in ${p.noun} startups in ${p.country}?`} updated={p.updated}
        answer={<>VenturePrep's records show {p.investors} investors in {p.rounds} published rounds for {p.startups} {p.noun} startups in {p.country} over the last three years. {repeat.length
          ? <>{repeat.slice(0, 3).map((x) => x.name).join(", ")} backed more than one.</>
          : <>They include {p.top.slice(0, 3).map((x) => x.name).join(", ")}.</>}</>} />
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">{p.top.length} investors, and what they backed</h2>
        <p className="text-sm text-muted-foreground">Most startups backed here first, then the most active across Africa.</p>
        <ol className="space-y-3">
          {p.top.map((i) => (
            <li key={i.name}><Card className="p-4 space-y-1">
              <h3 className="font-semibold">{i.page ? <Link to={`/investors/fund/${i.page}`} className="underline inline-flex min-h-10 items-center">{i.name}</Link> : i.name}</h3>
              <ul className="text-sm">
                {i.backed.map((b) => <li key={b.company + b.date} className="flex flex-wrap items-center gap-x-2"><Article url={b.url}>{b.company}</Article><span className="text-muted-foreground">{[b.stage, shownDate(b.date)].filter(Boolean).join(", ")}</span></li>)}
              </ul>
            </Card></li>
          ))}
        </ol>
      </section>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Latest {p.noun} rounds in {p.country}</h2>
        <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Latest rounds">
          <table className="w-full text-sm"><thead><tr className="text-left text-muted-foreground"><th className="py-2 pr-3 font-medium">Startup</th><th className="py-2 pr-3 font-medium">Stage</th><th className="py-2 pr-3 font-medium">Amount</th><th className="py-2 font-medium">Date</th></tr></thead>
            <tbody>{p.latest.map((r) => <tr key={r.company + r.date + r.url} className="border-t border-border/50"><td className="pr-3"><Article url={r.url}>{r.company}</Article></td><td className="pr-3">{r.stage ?? "Not stated"}</td><td className="pr-3 tabular-nums">{usd(r.usd)}</td><td className="whitespace-nowrap">{shownDate(r.date)}</td></tr>)}</tbody></table>
        </div>
        {p.median && <p className="text-sm">The median round here is {usd(p.median.usd)}, from the {p.median.n} rounds that gave an amount. <Link to="/seed-round-size" className="underline inline-flex min-h-10 items-center">Compare seed rounds across Africa</Link></p>}
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-semibold">What this list leaves out</h2>
        <p className="text-sm leading-relaxed">Rounds nobody announced, grants and loans, individual angels, and investors whose type we haven't confirmed. Having backed a startup here doesn't mean a fund is investing now: check its own site before you write.</p>
      </section>
      <NextStep line={`Raising for a ${p.noun} startup? See which investors fit your stage, and why.`} />
      {near.length > 0 && (
        <nav aria-label="Related pages" className="space-y-2">
          <h2 className="text-xl font-semibold">Related</h2>
          <ul>{near.slice(0, 8).map((x) => <li key={x.key}><Link to={`/${x.key}`} className="underline inline-flex min-h-10 items-center">Who invests in {x.noun} startups in {x.country}?</Link></li>)}</ul>
        </nav>
      )}
    </Wrap>
  );
}
