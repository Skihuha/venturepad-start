// ── See who funds startups like yours, before signing up ─────────────────────
// The headline's promise, kept on the page: pick a sector, see three investors with
// a recorded round in it and the article behind the latest one. Real data only.
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ExternalLink } from "@/components/icons";
import { G_LANDING } from "@/content/g-copy";
import { trackEvent } from "@/lib/funnel";
import { safeUrl } from "@/lib/safe-url";
import { cn } from "@/lib/utils";
import { BACKER_SECTORS, backerType, loadSectorBackers, nameList, rememberMatchStart, roundWhen, type SectorKey } from "@/lib/sector-backers";
import { CTA_PRIMARY, SECTION, SectionHead, TINTED } from "./landing-ui";

const C = G_LANDING.backers;

export function BackersSection() {
  const [sector, setSector] = useState<SectorKey | null>(null);
  const q = useQuery({ queryKey: ["sector-backers", sector], queryFn: () => loadSectorBackers(sector!), enabled: !!sector, staleTime: 60 * 60_000, retry: 1 });
  const label = BACKER_SECTORS.find((s) => s.key === sector)?.label.toLowerCase();
  const pick = (key: SectorKey) => { setSector(key); trackEvent("backers_picked", { sector: key }); };
  return (
    <section id="backers" className={`${SECTION} ${TINTED}`} aria-labelledby="backers-title" data-testid="backers">
      <div className="max-w-6xl mx-auto">
        <SectionHead id="backers-title" kicker={C.kicker} title={C.heading} sub={C.sub} />
        <div role="group" aria-label="Your sector" className="flex flex-wrap gap-2">
          {BACKER_SECTORS.map((s) => (
            <button key={s.key} type="button" aria-pressed={sector === s.key} onClick={() => pick(s.key)}
              className={cn("min-h-[44px] rounded-full border px-4 text-sm font-bold transition-colors",
                sector === s.key ? "border-accent bg-accent text-black" : "border-border/70 bg-card hover:border-accent/60")}>
              {s.label}
            </button>
          ))}
        </div>
        <div aria-live="polite">
          {sector && q.isLoading && <div className="mt-6 grid gap-3 md:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-40 rounded-2xl bg-card/60 animate-pulse" />)}</div>}
          {q.isError && (
            <p className="mt-6 text-sm">The investors didn't load. <button type="button" onClick={() => void q.refetch()} className="min-h-[40px] font-bold text-accent underline">Try again</button></p>
          )}
          {q.data && (
            <>
              <p className="mt-6 font-semibold" data-testid="backers-total">
                {q.data.total.toLocaleString("en-KE")} investors have backed {label} startups in Africa, by the rounds we've recorded.{q.data.investors.length === 3 && " Here are three that backed one in the last 3 years."}
              </p>
              <ul className="mt-4 grid gap-3 md:grid-cols-3">
                {q.data.investors.map((b) => {
                  const url = b.latest ? safeUrl(b.latest.url) : null;
                  return (
                    <li key={b.name} className="flex flex-col rounded-2xl border border-border/60 bg-card p-5" data-testid="backer">
                      <p className="text-xs font-semibold text-muted-foreground">{backerType(b.type)}</p>
                      <h3 className="mt-1 text-lg font-bold break-words">{b.name}</h3>
                      {!!b.companies?.length && <p className="mt-2 flex-1 text-sm text-muted-foreground">Backed {nameList(b.companies)}</p>}
                      {b.latest && url && (
                        <a href={url} target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-accent hover:underline">
                          <span>{b.latest.company}, {roundWhen(b.latest.month)}: read the article</span> <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
              <div className="mt-6">
                <Link to="/login?signup=1" onClick={() => { rememberMatchStart(); trackEvent("backers_signup", { sector: sector! }); }} className={CTA_PRIMARY} data-testid="backers-signup">
                  {C.cta} <ArrowRight className="h-5 w-5" />
                </Link>
                <p className="mt-3 text-sm text-muted-foreground max-w-xl">{C.note}</p>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
