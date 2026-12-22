import { useEffect } from "react";
import { setPageTitle } from "@/lib/page-title";
// ── Company profile ──────────────────────────────────────────────────────────
// Everything we know about a funded company, with where each fact comes from (company_profile,
// lib/company-profile.ts): what it does, where it is, how it earns, who it sells to, founders,
// its rounds and every investor across them, similar companies and who backed them, every
// article, and what we don't know yet (with a way to tell us). One long page, phones first.
import { safeUrl } from "@/lib/safe-url";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BackToResults } from "@/components/layout/BackToResults";
import { RoundHistory } from "@/components/market-intel/RoundHistory";
import { ReportError, Corrections } from "@/components/market-intel/ReportError";
import { FollowButton } from "@/components/market-intel/DataPlanPanel";
import { CompanyNetworkSection } from "@/components/graph/NetworkSection";
import { RedirectWithError } from "@/components/RedirectWithError";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Building2, Calendar, ExternalLink, Globe, MapPin, Newspaper, ShieldCheck, Users2 } from "@/components/icons";
import { BUSINESS_MODEL_LABEL, companyProfile, factFor, host, timingLine, word, type CompanyFact, type CompanyProfile } from "@/lib/company-profile";
import { companyHref, investorHref } from "@/lib/profile-links";
import { TYPE_LABEL } from "@/lib/market-leads";
import { usd } from "@/lib/market-explorer";
import { programmeLine, programmesApi } from "@/lib/programmes";
const REGION = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
/** "GB" → "United Kingdom" (any country, not only African ones). */
const countryName = (code: string) => { try { return REGION?.of(code.toUpperCase()) ?? code; } catch { return code; } };

const day = (d: string | null) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "date not known");

export default function CompanyProfilePage() {
  const params = useParams<{ id: string }>();
  const [sp] = useSearchParams();
  const id = params.id ?? sp.get("id") ?? undefined;
  const { data: p, isLoading, isError } = useQuery({ queryKey: ["company-profile", id], queryFn: () => companyProfile(id!), enabled: !!id, staleTime: 5 * 60_000, retry: 1 });

  useEffect(() => { if (p?.company.name) setPageTitle(p.company.name); }, [p?.company.name]);
  if (isLoading) return <div className="max-w-4xl mx-auto py-24 text-center text-muted-foreground text-sm animate-pulse">Loading company profile…</div>;
  if (!id || isError || !p) {
    return <RedirectWithError title="Company not found" detail="This company profile doesn't exist or has moved." to="/market-intelligence?tab=deals" toLabel="Market · Deals" />;
  }
  const c = p.company;
  return (
    <div className="max-w-4xl mx-auto w-full space-y-4 animate-fade-in pb-12" data-testid="company-profile">
      <BackToResults fallback="/market-intelligence?tab=deals" />
      <Header p={p} />
      <WhatItDoes p={p} />
      <Funding p={p} />
      <RoundHistory companyId={c.id} />
      <Investors p={p} />
      {p.founders.length > 0 && <Founders p={p} />}
      <Programmes id={c.slug ?? c.id} />
      {p.similar.length > 0 && <Similar p={p} />}
      {p.articles.length > 0 && <Articles p={p} />}
      <Unknowns p={p} />
      <CompanyNetworkSection companyId={c.id} />
    </div>
  );
}

function Source({ f }: { f?: CompanyFact }) {
  if (!f) return null;
  return (
    <details className="text-xs text-muted-foreground mt-1">
      <summary className="cursor-pointer min-h-10 inline-flex items-center">Where this comes from</summary>
      <blockquote className="border-l-2 pl-2 italic">“{f.quote}”</blockquote>
      <a href={safeUrl(f.source_url)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline min-h-10">{host(f.source_url)} <ExternalLink className="h-3 w-3" /></a>
    </details>
  );
}

function Header({ p }: { p: CompanyProfile }) {
  const c = p.company;
  const place = [c.city, c.hq_country_name ?? (c.hq_country ? countryName(c.hq_country) : null)].filter(Boolean).join(", ");
  return (
    <Card className="p-4 md:p-6 space-y-3">
      <div className="flex items-start gap-3">
        {c.logo_url && <img src={c.logo_url} alt="" className="h-12 w-12 rounded object-contain border bg-white shrink-0" />}
        <div className="min-w-0">
          <h1 className="text-2xl font-bold break-words">{c.name}</h1>
          {c.one_liner && <p className="text-base text-muted-foreground">{c.one_liner}</p>}
        </div>
      </div>
      <ul className="flex flex-wrap gap-1.5 text-sm" aria-label="Key facts">
        {place && <li className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5"><MapPin className="h-3.5 w-3.5" aria-hidden /> {place}</li>}
        {c.founded_year && <li className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5"><Calendar className="h-3.5 w-3.5" aria-hidden /> Founded {c.founded_year}</li>}
        {c.sectors.map((s) => <li key={s} className="rounded-full bg-primary/10 text-primary px-2 py-0.5">{s}</li>)}
        {c.business_model && <li className="rounded-full border px-2 py-0.5">{c.business_model.toUpperCase()}</li>}
        {c.women_led && <li className="rounded-full border px-2 py-0.5" title="An article or the company's site says a founder or the CEO is a woman">Woman-led</li>}
        {c.regulator_licensed && <li className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5"><ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Licensed{c.regulator_country ? ` in ${c.regulator_country}` : ""}</li>}
        {p.summary.exited && <li className="rounded-full border px-2 py-0.5">Exited</li>}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        {c.website && (
          <a href={safeUrl(c.website)} target="_blank" rel="noopener noreferrer" className="min-h-10 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            <Globe className="h-4 w-4" aria-hidden /> {host(c.website)}
          </a>
        )}
        <FollowButton kind="company" id={c.id} />
        <ReportError kind="company" id={c.id} label={c.name} />
      </div>
    </Card>
  );
}

function Row({ label, children, f }: { label: string; children: React.ReactNode; f?: CompanyFact }) {
  return (
    <div className="py-2 border-b last:border-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}<Source f={f} /></dd>
    </div>
  );
}

function WhatItDoes({ p }: { p: CompanyProfile }) {
  const c = p.company, f = p.facts;
  const rows: [string, React.ReactNode, CompanyFact | undefined][] = [];
  if (c.business_model) rows.push(["Business model", BUSINESS_MODEL_LABEL[c.business_model] ?? c.business_model, factFor(f, "business_model")]);
  if (c.customers.length) rows.push(["Customers", c.customers.map(word).join(", "), factFor(f, "customers")]);
  if (c.revenue_models.length) rows.push(["How it earns", c.revenue_models.map(word).join(", "), factFor(f, "revenue_model")]);
  if (c.impact.length) rows.push(["Impact", c.impact.map(word).join(", "), factFor(f, "impact")]);
  if (c.countries.length) rows.push(["Operates in", c.countries.map(countryName).join(", "), factFor(f, "countries")]);
  if (c.employee_count) rows.push(["Staff", `${c.employee_count.toLocaleString()} (as reported)`, factFor(f, "employee_count")]);
  if (c.founded_year) rows.push(["Founded", c.founded_year, factFor(f, "founded_year")]);
  if (c.women_led) rows.push(["Woman-led", "Yes, as the source says", factFor(f, "women_led")]);
  if (!c.description && !c.one_liner && !rows.length) return null;
  return (
    <Card className="p-4 md:p-6">
      <h2 className="text-lg font-semibold mb-1">What it does</h2>
      {(c.description || c.one_liner) && <p className="text-sm">{c.description ?? c.one_liner}</p>}
      <Source f={factFor(f, "what_it_does")} />
      {rows.length > 0 && <dl className="mt-2">{rows.map(([l, v, fact]) => <Row key={l} label={l} f={fact}>{v}</Row>)}</dl>}
    </Card>
  );
}

function Funding({ p }: { p: CompanyProfile }) {
  const s = p.summary;
  const tiles: [string, string, string?][] = [
    ["Rounds", String(s.rounds), s.first_date ? `since ${s.first_date.slice(0, 4)}` : undefined],
    ["Raised (known)", s.total_usd ? usd(s.total_usd) : "Undisclosed", s.rounds ? `${s.sized} of ${s.rounds} rounds with an amount` : undefined],
    ["Last round", s.last_stage ?? (s.last_date ? "Round" : "—"), s.last_date ? day(s.last_date) : undefined],
    ["Investors", String(s.investors), `${s.leads} led a round`],
  ];
  const t = timingLine(s);
  if (!s.rounds) {
    return (
      <section aria-labelledby="cp-funding" className="space-y-1">
        <h2 id="cp-funding" className="text-lg font-semibold">Funding</h2>
        <p className="text-sm text-muted-foreground">No funding round in our records yet. Seen a round we missed? Tell us below.</p>
      </section>
    );
  }
  return (
    <section aria-labelledby="cp-funding" className="space-y-2">
      <h2 id="cp-funding" className="text-lg font-semibold">Funding</h2>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {tiles.map(([l, v, sub]) => (
          <Card key={l} className="p-3">
            <p className="text-xs text-muted-foreground">{l}</p>
            <p className="text-xl font-bold">{v}</p>
            {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
          </Card>
        ))}
      </div>
      {t && <p className="text-sm text-muted-foreground">{t}</p>}
    </section>
  );
}

function Investors({ p }: { p: CompanyProfile }) {
  if (!p.investors.length) return <Card className="p-4 text-sm text-muted-foreground">No investors named in the articles we've read.</Card>;
  return (
    <Card className="p-0 overflow-hidden">
      <h2 className="text-lg font-semibold px-4 pt-4 pb-2">Investors across its rounds</h2>
      <ul className="divide-y">
        {p.investors.map((i) => (
          <li key={i.id}>
            <Link to={investorHref(i.slug)} className="flex flex-wrap items-baseline justify-between gap-x-3 px-4 py-3 min-h-11 hover:bg-muted">
              <span className="font-medium">{i.name}</span>
              <span className="text-sm text-muted-foreground">
                {[i.led ? `led ${i.led} of ${i.rounds} ${i.rounds === 1 ? "round" : "rounds"}` : `in ${i.rounds} ${i.rounds === 1 ? "round" : "rounds"}`,
                  i.type && i.type !== "unknown" ? TYPE_LABEL[i.type] ?? i.type : null, i.hq_country ? countryName(i.hq_country) : null,
                  i.first_date ? `since ${i.first_date.slice(0, 4)}` : null].filter(Boolean).join(" · ")}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Founders({ p }: { p: CompanyProfile }) {
  return (
    <Card className="p-4">
      <h2 className="text-lg font-semibold mb-2 inline-flex items-center gap-1.5"><Users2 className="h-4 w-4" aria-hidden /> Founders</h2>
      <ul className="space-y-1">
        {p.founders.map((f) => (
          <li key={f.name} className="text-sm flex flex-wrap items-center gap-x-2">
            <span className="font-medium">{f.name}</span>{f.role && <span className="text-muted-foreground">{f.role}</span>}
            {f.source_url && <a href={safeUrl(f.source_url)} target="_blank" rel="noopener noreferrer" className="text-xs underline text-muted-foreground min-h-10 inline-flex items-center">{host(f.source_url)}</a>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Similar({ p }: { p: CompanyProfile }) {
  return (
    <Card className="p-0 overflow-hidden">
      <div className="px-4 pt-4 pb-2">
        <h2 className="text-lg font-semibold inline-flex items-center gap-1.5"><Building2 className="h-4 w-4" aria-hidden /> Similar companies and who backed them</h2>
        <p className="text-sm text-muted-foreground">Same sector, same country or region, a round in the last 3 years.</p>
      </div>
      <ul className="divide-y">
        {p.similar.map((s) => (
          <li key={s.slug} className="px-4 py-3">
            <Link to={companyHref(s.slug)} className="font-medium hover:underline min-h-10 inline-flex items-center">{s.name}</Link>
            {s.hq_country && <span className="text-sm text-muted-foreground"> · {countryName(s.hq_country)}</span>}
            {s.one_liner && <p className="text-sm text-muted-foreground">{s.one_liner}</p>}
            {s.last_round && (
              <p className="text-sm">
                {[s.last_round.stage ? `${s.last_round.stage}${s.last_round.stage_estimated ? " (est.)" : ""}` : "Round", usd(s.last_round.amount_usd), day(s.last_round.date)].join(" · ")}
                {s.last_round.leads?.length ? <> · led by {s.last_round.leads.map((l, n) => <span key={l.slug}>{n ? ", " : ""}<Link to={investorHref(l.slug)} className="underline">{l.name}</Link></span>)}</> : null}
              </p>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Accelerators, competitions and grant programmes that picked the company (not rounds). */
function Programmes({ id }: { id: string }) {
  const { data } = useQuery({ queryKey: ["company-programmes", id], queryFn: () => programmesApi.company(id), staleTime: 5 * 60_000 });
  if (!data?.length) return null;
  return (
    <Card className="p-4" data-testid="company-programmes">
      <h2 className="text-lg font-semibold mb-1">Programmes</h2>
      <p className="text-sm text-muted-foreground mb-2">Accelerators, competitions and grant programmes that picked it. These are not funding rounds.</p>
      <ul className="divide-y">
        {data.map((g) => (
          <li key={`${g.url}-${g.programme}`} className="py-2 text-sm">
            <p>{programmeLine(g, usd)}</p>
            <p className="text-muted-foreground">
              {day(g.date)} ·{" "}
              <a href={safeUrl(g.url)} target="_blank" rel="noopener noreferrer" className="min-h-10 inline-flex items-center gap-1 hover:underline">
                {host(g.url)} <ExternalLink className="h-3 w-3" aria-hidden />
              </a>
            </p>
            {g.quote && <blockquote className="border-l-2 pl-2 text-xs italic text-muted-foreground">“{g.quote}”</blockquote>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Articles({ p }: { p: CompanyProfile }) {
  return (
    <Card className="p-4">
      <h2 className="text-lg font-semibold mb-2 inline-flex items-center gap-1.5"><Newspaper className="h-4 w-4" aria-hidden /> In the news</h2>
      <ul className="space-y-1">
        {p.articles.slice(0, 20).map((a) => (
          <li key={a.url}>
            <a href={safeUrl(a.url)} target="_blank" rel="noopener noreferrer" className="text-sm min-h-10 inline-flex items-center gap-1 hover:underline">
              {a.site || host(a.url)}{a.date ? ` · ${day(a.date)}` : ""} <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Unknowns({ p }: { p: CompanyProfile }) {
  const c = p.company;
  return (
    <Card className="p-4 space-y-2">
      <h2 className="text-lg font-semibold">What we don't know yet</h2>
      {p.missing.length ? (
        <>
          <ul className="flex flex-wrap gap-1.5">{p.missing.map((m) => <li key={m}><Badge variant="outline">{m}</Badge></li>)}</ul>
          <p className="text-sm text-muted-foreground">
            {c.checked_at ? "We read this company's articles and website and found no clear answer." : "We haven't read this company's articles and website yet: it's in the queue."} Know it? Tell us and a person will check.
          </p>
        </>
      ) : <p className="text-sm text-muted-foreground">Every main field is filled. Spot something wrong? Report it.</p>}
      <div className="flex flex-wrap gap-2">
        <ReportError kind="company" id={c.id} label={c.name} />
        <ReportError kind="company" id={c.id} label={c.name} missing />
      </div>
      <Corrections kind="company" id={c.id} />
    </Card>
  );
}
