// ── /investors/fund/:slug (public) ───────────────────────────────────────────
// What a fund has backed, from published rounds: up to 10 startups with their articles.
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { AnswerHead, Article, Gone, Loading, NextStep, Wrap } from "@/components/public/blocks";
import { loadPublicPage, publicPageKey, shownDate, type FundPageData } from "@/lib/public-pages";
import { usd } from "@/lib/market-explorer";
import { fundSeo, useSeo } from "@/lib/seo";

const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

export default function PublicFundPage() {
  const { slug = "" } = useParams();
  const key = `investors/fund/${slug}`;
  const q = useQuery({ queryKey: publicPageKey(key), queryFn: () => loadPublicPage<FundPageData>(key), staleTime: 60 * 60_000 });
  const f = q.data;
  useSeo(`/${key}`, f ? fundSeo(f) : null);
  if (f === null) return <Gone />;
  if (!f) return <Loading error={q.error} retry={() => void q.refetch()} />;
  return (
    <Wrap testid="public-fund">
      <Link to="/investors" className="text-sm underline inline-flex min-h-10 items-center">All investors</Link>
      <AnswerHead title={`${f.name}: African startups it has backed`} updated={f.updated}
        answer={<>VenturePrep's records show {f.name} in {f.rounds} published African startup rounds over the last three years, backing {f.startups} startups{f.countries.length ? `, most often in ${list(f.countries.slice(0, 3).map((c) => c.name))}` : ""}.</>} />
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Startups backed most recently</h2>
        <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Startups backed">
          <table className="w-full text-sm"><thead><tr className="text-left text-muted-foreground"><th className="py-2 pr-3 font-medium">Startup</th><th className="py-2 pr-3 font-medium">Country</th><th className="py-2 pr-3 font-medium">Stage</th><th className="py-2 pr-3 font-medium">Round size</th><th className="py-2 font-medium">Date</th></tr></thead>
            <tbody>{f.recent.map((r) => <tr key={r.company + r.url} className="border-t border-border/50"><td className="pr-3"><Article url={r.url}>{r.company}</Article></td><td className="pr-3">{r.country ?? "Not stated"}</td><td className="pr-3">{r.stage ?? "Not stated"}</td><td className="pr-3 tabular-nums">{usd(r.usd)}</td><td className="whitespace-nowrap">{shownDate(r.date)}</td></tr>)}</tbody></table>
        </div>
        <p className="text-sm text-muted-foreground">Round size is the whole round, not this investor's share.</p>
      </section>
      <div className="grid gap-8 sm:grid-cols-2">
        {f.stages.length > 0 && <section className="space-y-2"><h2 className="text-xl font-semibold">Stages</h2>
          <ul className="text-sm">{f.stages.map((s) => <li key={s.name} className="flex justify-between border-b border-border/50 py-2"><span>{s.name}</span><span className="text-muted-foreground">{s.rounds} {s.rounds === 1 ? "round" : "rounds"}</span></li>)}</ul>
          <p className="text-xs text-muted-foreground">Only rounds whose article names a stage.</p></section>}
        {f.countries.length > 0 && <section className="space-y-2"><h2 className="text-xl font-semibold">Countries</h2>
          <ul className="text-sm">{f.countries.map((c) => <li key={c.name} className="flex justify-between border-b border-border/50 py-2"><span>{c.name}</span><span className="text-muted-foreground">{c.startups} {c.startups === 1 ? "startup" : "startups"}</span></li>)}</ul></section>}
      </div>
      <p className="text-sm">{f.website ? <>Check what it invests in today on <Article url={f.website}>its own site</Article>. </> : "Check what it invests in today on its own site. "}VenturePrep is not connected to {f.name}. If you work there and something is wrong, sign up as an investor to claim the fund and correct it.</p>
      <NextStep line={`Would ${f.name} fit your startup? Check it against your sector, stage and country.`} label="Check my fit" />
    </Wrap>
  );
}
