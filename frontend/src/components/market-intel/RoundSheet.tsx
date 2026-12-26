// ── Market › Deals: one round with everything behind it ───────────────────────
// Opened by ?round=<id> so a round can be linked. Shows the amount as the article
// wrote it, every investor with their role and the words that say so, each fact
// with its source, where two articles disagree, and fixes made after a report.
import { safeUrl } from "@/lib/safe-url";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ResponsiveModal } from "@/components/ui/responsive-modal";
import { Badge } from "@/components/ui/badge";
import { BadgeCheck, ExternalLink, Quote } from "@/components/icons";
import { ReportError } from "@/components/market-intel/ReportError";
import { explorer, usd, asWritten, roundDate, ROLE_LABEL, stageText } from "@/lib/market-explorer";

const FIELD_LABEL: Record<string, string> = {
  amount: "Amount", amount_usd: "Amount", stage: "Stage", round_label: "Round", instrument: "Instrument",
  date: "Date", date_announced: "Date", lead: "Lead", country: "Country", scope: "Kind of deal", valuation: "Valuation",
};
/** Amounts in a disagreement are stored as plain numbers: show them as money. */
const shown = (field: string, v: string | null) => (v != null && field === "amount_usd" && /^\d+(\.\d+)?$/.test(v) ? usd(Number(v)) : v);
const siteOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

export function RoundSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data: r, isLoading, error } = useQuery({
    queryKey: ["market-round", id], queryFn: () => explorer.round(id!), enabled: !!id, staleTime: 5 * 60_000, retry: 1,
  });
  const written = r ? asWritten(r.amount_original, r.currency) : null;
  return (
    <ResponsiveModal open={!!id} onOpenChange={(o) => !o && onClose()}
      title={r ? r.company : "Round"}
      description={r ? [r.scope === "exit" ? "Exit" : stageText(r) ?? "Stage not stated", roundDate(r.date, r.date_precision)].join(" · ") : undefined}>
      <div className="space-y-5 pb-4" data-testid="round-sheet">
        {isLoading && <p className="text-sm text-muted-foreground animate-pulse">Loading the round…</p>}
        {error && <p className="text-sm text-destructive">We couldn't open this round. It may have been removed.</p>}
        {r && <>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-2xl font-semibold">{usd(r.amount_usd)}</span>
            {written && <span className="text-sm text-muted-foreground">as written: {written}{r.amount_usd != null ? " (converted at that day's rate)" : ""}</span>}
            {r.instrument && <Badge variant="outline">{r.instrument}</Badge>}
            {r.scope === "exit" && <Badge variant="secondary">Exit</Badge>}
          </div>
          {r.scope === "exit" && <p className="text-sm text-muted-foreground">This is an exit, not a funding round. Exits are counted apart{r.scope_reason ? `: ${r.scope_reason}` : "."}</p>}
          <p className="text-sm">
            <Link to={`/market-intelligence/company?id=${encodeURIComponent(r.company_slug)}`} className="underline font-medium">{r.company}</Link>
            {r.country ? ` · ${r.country}` : ""}{r.sectors.length ? ` · ${r.sectors.slice(0, 3).join(", ")}` : ""}
            {r.company_rounds > 1 ? ` · ${r.company_rounds} rounds on record` : ""}
            {r.website && <> · <a href={safeUrl(r.website)} target="_blank" rel="noopener noreferrer" className="underline">website</a></>}
          </p>

          <section className="space-y-2">
            <h3 className="font-semibold">Investors</h3>
            {r.investors.length === 0 && <p className="text-sm text-muted-foreground">The articles we read don't name the investors.</p>}
            <ul className="space-y-3">
              {r.investors.map((i) => (
                <li key={i.slug + i.role} className="text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/market-intelligence/investor/${encodeURIComponent(i.slug)}`} className="font-medium underline">{i.name}</Link>
                    <Badge variant={i.role === "lead" ? "default" : "outline"}>{i.co_lead ? "Co-led" : ROLE_LABEL[i.role] ?? i.role}</Badge>
                    {i.confirmed && <span className="inline-flex items-center gap-1 text-xs text-primary"><BadgeCheck className="h-3.5 w-3.5" /> confirmed by the fund</span>}
                  </div>
                  {i.quote && (
                    <p className="mt-1 text-muted-foreground flex gap-1.5"><Quote className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>“{i.quote}”{i.source_url && <> — <a href={safeUrl(i.source_url)} target="_blank" rel="noopener noreferrer" className="underline">{siteOf(i.source_url)}</a></>}</span>
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </section>

          {r.facts.length > 0 && (
            <section className="space-y-2">
              <h3 className="font-semibold">What the articles say</h3>
              <ul className="space-y-2 text-sm">
                {r.facts.map((f, k) => (
                  <li key={k}>
                    <span className="font-medium">{FIELD_LABEL[f.field] ?? f.field}:</span> {f.value}
                    {f.quote && <span className="text-muted-foreground"> — “{f.quote}”</span>}
                    {" "}<a href={safeUrl(f.source_url)} target="_blank" rel="noopener noreferrer" className="underline text-muted-foreground">{siteOf(f.source_url)}</a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {r.disagreements.length > 0 && (
            <section className="space-y-2 rounded-md border border-amber-500/40 bg-amber-500/5 p-3">
              <h3 className="font-semibold">Where sources disagree</h3>
              <ul className="space-y-1 text-sm">
                {r.disagreements.map((d, k) => (
                  <li key={k}>{FIELD_LABEL[d.field] ?? d.field}: we show <b>{shown(d.field, d.ours) ?? "nothing"}</b>, another source says <b>{shown(d.field, d.other) ?? "nothing"}</b>
                    {d.source && <> (<a href={d.source} target="_blank" rel="noopener noreferrer" className="underline">{siteOf(d.source)}</a>)</>}. Being checked.</li>
                ))}
              </ul>
            </section>
          )}

          {r.corrections.length > 0 && (
            <section className="space-y-1">
              <h3 className="font-semibold">Corrected after a report</h3>
              <ul className="text-sm space-y-1">
                {r.corrections.map((c, k) => <li key={k}>{c.note} <span className="text-muted-foreground">({c.date})</span>{c.source_url && <> · <a href={safeUrl(c.source_url)} target="_blank" rel="noopener noreferrer" className="underline">source</a></>}</li>)}
              </ul>
            </section>
          )}

          <section className="space-y-1">
            <h3 className="font-semibold">Sources ({r.sources.length})</h3>
            <ul className="text-sm space-y-1">
              {r.sources.map((s) => (
                <li key={s.url}>
                  <a href={safeUrl(s.url)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline min-h-10">
                    {s.site ?? siteOf(s.url)} <ExternalLink className="h-3.5 w-3.5" />
                  </a>{s.date && <span className="text-muted-foreground"> · {roundDate(s.date)}</span>}
                </li>
              ))}
            </ul>
          </section>

          <div className="pt-2 border-t">
            <ReportError kind="deal" id={r.id} label={`${r.company}, ${roundDate(r.date, r.date_precision)}`} />
          </div>
        </>}
      </div>
    </ResponsiveModal>
  );
}
