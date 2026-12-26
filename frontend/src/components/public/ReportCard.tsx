// One published report: rounds, countries, sectors, largest rounds, most rounds led.
import { Link } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { periodLabel } from "@/components/market-intel/MonthlyReports";
import { reportSlug, type PublicReport } from "@/lib/public-pages";
import { usd } from "@/lib/market-explorer";

export function ReportCard({ r, link = false }: { r: PublicReport; link?: boolean }) {
  return (
    <Card className="p-4 space-y-3">
      {link && <h3 className="font-semibold"><Link to={`/africa-funding/${reportSlug(r)}`} className="underline inline-flex min-h-10 items-center">{periodLabel(r.month, r.period)}</Link></h3>}
      <p className="text-sm">
        {r.body.rounds} startup rounds{r.body.sized ? `, ${usd(r.body.usd)} across the ${r.body.sized} with a known size` : ""}.
        {r.body.exits?.count ? ` Also ${r.body.exits.count} ${r.body.exits.count === 1 ? "exit" : "exits"}, counted apart.` : ""}
      </p>
      <div className="grid sm:grid-cols-2 gap-4 text-sm">
        {r.body.by_country.length > 0 && <div><h4 className="font-semibold mb-1">Countries</h4>
          <ul>{r.body.by_country.slice(0, 5).map((x) => <li key={x.country} className="flex justify-between"><span>{x.country}</span><span className="text-muted-foreground tabular-nums">{x.rounds} · {usd(x.usd || null)}</span></li>)}</ul></div>}
        {r.body.by_sector.length > 0 && <div><h4 className="font-semibold mb-1">Sectors</h4>
          <ul>{r.body.by_sector.slice(0, 5).map((x) => <li key={x.sector} className="flex justify-between"><span>{x.sector}</span><span className="text-muted-foreground tabular-nums">{x.rounds} · {usd(x.usd || null)}</span></li>)}</ul></div>}
        {r.body.largest.length > 0 && <div><h4 className="font-semibold mb-1">Largest rounds</h4>
          <ul>{r.body.largest.slice(0, 5).map((x) => <li key={x.company} className="flex justify-between gap-2"><span>{x.company}</span><span className="text-muted-foreground tabular-nums">{usd(x.usd)}{x.stage ? ` · ${x.stage}` : ""}</span></li>)}</ul></div>}
        {r.body.top_leads.length > 0 && <div><h4 className="font-semibold mb-1">Most rounds led</h4>
          <ul>{r.body.top_leads.slice(0, 5).map((x) => <li key={x.name} className="flex justify-between gap-2"><span>{x.name}</span><span className="text-muted-foreground tabular-nums">{x.rounds}</span></li>)}</ul></div>}
      </div>
      {r.note && <p className="text-sm text-muted-foreground">{r.note}</p>}
    </Card>
  );
}
