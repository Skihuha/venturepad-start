import { setPageTitle } from "@/lib/page-title";
import { safeUrl } from "@/lib/safe-url";
import { BackToResults } from "@/components/layout/BackToResults";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft, Globe, MapPin, Activity, Briefcase, Users2, ExternalLink, Mail, Phone, Building, Plus, ShieldCheck, Info,
} from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { loadCountries } from "@/lib/market-intel-cloud";
import { AfricaTileMap } from "@/components/market-intel/AfricaTileMap";
import { INVESTOR_TYPE_LABEL } from "@/components/market-intel/InvestorDirectory";
import { useInvestorCRMStore } from "@/stores/investor-crm-store";
import { toast } from "sonner";
import { InvestorNetworkSection } from "@/components/graph/NetworkSection";
import { InvestorInsights } from "@/components/market-intel/InvestorInsights";
import { ReportError, Corrections } from "@/components/market-intel/ReportError";
import { FollowButton } from "@/components/market-intel/DataPlanPanel";
import { InvestorGate } from "@/components/billing/InvestorGate";
import { RedirectWithError } from "@/components/RedirectWithError";
import { investorHref, companyHref } from "@/lib/profile-links";

interface ProfileDeal {
  id: string; company_name: string; company_slug: string; company_sectors: string[]; company_countries: string[];
  amount_display: string; stage: string | null; instrument: string; date_announced: string | null; date_precision: string;
  role: "lead" | "participant" | "unknown"; investors: { id: string; slug: string; name: string; role: string }[];
  source_url?: string; source_name?: string;
}
interface Tally { label: string; count: number }
interface ProfileResponse {
  investor: any;
  activity: { deals_total: number; deals_12m: number; leads_total: number; leads_12m: number; portfolio_count: number; round_volume_12m_usd: number; last_deal_date: string | null } | null;
  deals: ProfileDeal[];
  sectors_all: Tally[];
  sectors_12m: Tally[];
  stages_all: Tally[];
  countries: Record<string, number>;
  co_investors: Tally[];
  portfolio: { id: string; slug: string; name: string; sectors: string[]; status: string; source_url: string | null }[];
  contacts: { contact_name: string | null; title: string | null; email: string | null; phone: string | null; address: string | null }[] | null;
}

const SOURCE_LABELS: Record<string, string> = {
  deal_backfill: "VenturePrep deal research",
  deal_research_2026: "VenturePrep deal research (2026 roundups)",
  static_catalog: "VenturePrep investor catalogue",
  investor_listings: "VenturePrep investor listings",
  research_m1: "VenturePrep investor research",
  research_e2: "VenturePrep investor research",
  research_e3: "VenturePrep investor research",
};

function fmtDate(iso: string | null, precision = "day") {
  if (!iso) return "Date undisclosed";
  const d = new Date(`${iso}T00:00:00`);
  return precision === "month" || precision === "quarter"
    ? d.toLocaleDateString("en-GB", { month: "short", year: "numeric" })
    : precision === "year" ? String(d.getFullYear()) : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function fmtUsd(n: number) {
  if (!n) return "$0";
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1).replace(/\.0$/, "")}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${n}`;
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="p-4 rounded-[8px] border bg-card">
      <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">{label}</p>
      <p className="text-2xl font-bold mt-1 tabular-nums">{value}</p>
      {hint && <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>}
    </div>
  );
}

function Bars({ rows, empty }: { rows: Tally[]; empty: string }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.count));
  return (
    <ul className="space-y-2">
      {rows.slice(0, 8).map((r) => (
        <li key={r.label} className="text-sm" title={`${r.label}: ${r.count} deal${r.count === 1 ? "" : "s"}`}>
          <div className="flex justify-between gap-2"><span className="truncate">{r.label}</span><span className="tabular-nums font-semibold">{r.count}</span></div>
          <div className="h-2 mt-1 rounded-full bg-muted overflow-hidden">
            <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(6, (r.count / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function InvestorProfilePage() {
  const params = useParams();
  const [search] = useSearchParams();
  // /market-intelligence/investor/:slug (in-app) or ?slug= (refresh-safe)
  const slug = params.slug ?? search.get("slug") ?? "";
  const { addInvestor } = useInvestorCRMStore();
  const [yearFilter, setYearFilter] = useState<number | null>(null);
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["investor-profile", slug],
    queryFn: () => apiClient.get<ProfileResponse>(`/market-intel/investors/${encodeURIComponent(slug)}`),
    retry: (count, err: any) => err?.status_code !== 404 && count < 1,
    enabled: !!slug,
  });
  const { data: countries } = useQuery({ queryKey: ["ref-countries"], queryFn: loadCountries, staleTime: Infinity });
  const names = useMemo(() => Object.fromEntries((countries ?? []).map((c) => [c.iso2, c.name])), [countries]);

  useEffect(() => { if (data?.investor?.name) setPageTitle(data.investor.name); }, [data?.investor?.name]);

  if (!slug || (error as any)?.status_code === 404) {
    return (
      <RedirectWithError title="Investor not found" detail="This investor profile doesn't exist or has moved."
        to="/market-intelligence" toLabel="Market" />
    );
  }
  if (isLoading) return <div className="max-w-5xl mx-auto w-full p-8 text-center text-muted-foreground animate-pulse">Loading investor profile…</div>;
  if (isError || !data) {
    return (
      <div className="max-w-5xl mx-auto w-full py-20 text-center space-y-3">
        <h1 className="font-semibold">{(error as any)?.status_code === 404 ? "We couldn't find that investor." : "Couldn't load this profile."}</h1>
        <Button asChild variant="outline"><Link to="/market-intelligence">Back to Market</Link></Button>
      </div>
    );
  }

  const { investor: inv, activity: act } = data;

  // Year-by-year activity from 2015 to this year (every year shown, even empty ones)
  const thisYear = new Date().getFullYear();
  const yearOf = (d: ProfileDeal) => (d.date_announced ? Number(String(d.date_announced).slice(0, 4)) : null);
  const byYear = Array.from({ length: thisYear - 2015 + 1 }, (_, k) => 2015 + k).map((year) => {
    const ds = data.deals.filter((d) => yearOf(d) === year);
    return { year, deals: ds.length, leads: ds.filter((d) => d.role === "lead").length };
  });
  const maxYear = Math.max(0, ...byYear.map((y) => y.deals));
  const sectorsSince2020: Tally[] = (() => {
    const m = new Map<string, number>();
    data.deals.filter((d) => (yearOf(d) ?? 0) >= 2020).forEach((d) => d.company_sectors.forEach((sct) => m.set(sct, (m.get(sct) || 0) + 1)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([label, count]) => ({ label, count }));
  })();
  const shownDeals = yearFilter === null ? data.deals : data.deals.filter((d) => yearOf(d) === yearFilter);
  const mapData = Object.fromEntries(Object.entries(data.countries).map(([iso, n]) => [iso, { value: n }]));
  const where = [inv.hq_city, inv.hq_region, inv.hq_country_name].filter(Boolean).join(", ");
  const ticket = inv.ticket_display || (inv.ticket_min_usd || inv.ticket_max_usd
    ? `${inv.ticket_min_usd ? fmtUsd(Number(inv.ticket_min_usd)) : "?"} – ${inv.ticket_max_usd ? fmtUsd(Number(inv.ticket_max_usd)) : "?"}` : null);

  const addToCrm = async () => {
    const email = data.contacts?.find((c) => c.email)?.email ?? undefined;
    try { await addInvestor({ name: inv.name, organization: inv.name, stageId: "lead", website: inv.website ?? undefined, email, investor_listing_id: inv.id }); }
    catch { toast.error(`Couldn't add ${inv.name}`, { description: "Check your connection and try again." }); return; }
    toast.success(`${inv.name} added to your investor tracker`);
  };

  return (
    <div className="max-w-5xl mx-auto w-full space-y-6 animate-fade-in pb-12">
      <BackToResults fallback="/investor-agent" />

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
        <div className="space-y-2 min-w-0">
          <div className="flex flex-wrap gap-1.5">
            <Badge variant="secondary" title={(inv as { investor_type_source?: string }).investor_type_source === "name" ? "Worked out from its name" : undefined}>
              {INVESTOR_TYPE_LABEL[inv.investor_type] ?? inv.investor_type}{(inv as { investor_type_source?: string }).investor_type_source === "name" ? " (from its name)" : ""}
            </Badge>
            {inv.is_impact && <Badge variant="outline">Impact</Badge>}
            {inv.tags?.includes("us-only") && <Badge variant="outline">US entity needed</Badge>}
            {inv.tags?.includes("native-cdfi") && <Badge variant="outline">Native CDFI</Badge>}
          </div>
          <h1 className="text-2xl lg:text-3xl font-bold break-words">{inv.name}</h1>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            {where && <span className="flex items-center gap-1"><MapPin className="h-4 w-4" />{where}</span>}
            {inv.website && (
              <a href={safeUrl(inv.website)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 hover:text-foreground underline">
                <Globe className="h-4 w-4" />{inv.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
              </a>
            )}
          </div>
        </div>
        <div className="flex gap-2 shrink-0">
          {inv.application_url && (
            <Button asChild className="gap-1"><a href={safeUrl(inv.application_url)} target="_blank" rel="noopener noreferrer">Pitch / apply <ExternalLink className="h-4 w-4" /></a></Button>
          )}
          <Button variant="outline" className="gap-1" onClick={addToCrm}><Plus className="h-4 w-4" /> Add to CRM</Button>
        </div>
      </div>

      {inv.description && <p className="text-sm leading-relaxed text-muted-foreground max-w-3xl">{inv.description}</p>}

      <InvestorGate investorKey={String(inv.id)} name={inv.name}>
      {/* Activity */}
      <section aria-labelledby="activity-h" className="space-y-3">
        <h2 id="activity-h" className="font-semibold flex items-center gap-2"><Activity className="h-4 w-4" /> Activity</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Stat label="Deals · last 12 months" value={act?.deals_12m ?? 0} hint={act?.leads_12m ? `${act.leads_12m} as lead` : undefined} />
          <Stat label="Deals on record" value={act?.deals_total ?? 0} hint={act?.leads_total ? `${act.leads_total} as lead` : undefined} />
          <Stat label="Portfolio companies" value={act?.portfolio_count ?? 0} />
          <Stat label="Last deal" value={act?.last_deal_date ? fmtDate(act.last_deal_date, "month") : "—"}
            hint={act?.round_volume_12m_usd ? `${fmtUsd(act.round_volume_12m_usd)} in rounds joined (12 mo)` : undefined} />
        </div>
        <p className="text-xs text-muted-foreground flex items-start gap-1">
          <Info className="h-3 w-3 mt-0.5 shrink-0" />
          Counts come from published deals with a cited source. Round volume is the full size of rounds this investor joined, not their own cheque.
        </p>
      </section>

      {/* Activity by year, 2015 → now (click a year to filter the deals below) */}
      <InvestorInsights investorId={String(inv.id)} />
      <Corrections kind="investor" id={String(inv.id)} />
      <div className="flex flex-wrap items-center gap-3">
        <FollowButton kind="investor" id={String(inv.id)} />
        <ReportError kind="investor" id={String(inv.id)} label={inv.name} />
        <ReportError kind="investor" id={String(inv.id)} label={inv.name} missing />
        <Link to={`/market-intelligence?tab=deals&investor=${encodeURIComponent(inv.slug ?? String(inv.id))}`} className="text-sm underline min-h-10 inline-flex items-center">All its rounds in Deals</Link>
      </div>

      <section aria-labelledby="years-h" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="years-h" className="font-semibold">Activity by year · 2015 to now</h2>
          {yearFilter !== null && (
            <button type="button" onClick={() => setYearFilter(null)} className="text-xs font-semibold text-primary hover:underline">Show all years</button>
          )}
        </div>
        <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-2">
          {byYear.map(({ year, deals, leads }) => (
            <button key={year} type="button" onClick={() => setYearFilter(yearFilter === year ? null : year)}
              aria-pressed={yearFilter === year} disabled={deals === 0}
              className={`rounded-lg border p-2 text-left transition-colors disabled:opacity-50 ${yearFilter === year ? "border-primary bg-primary/10" : "hover:bg-muted"}`}>
              <span className="block text-xs text-muted-foreground">{year}</span>
              <span className="block text-lg font-bold tabular-nums">{deals}</span>
              <span className="block h-1.5 mt-1 rounded bg-muted overflow-hidden">
                <span className="block h-full bg-primary" style={{ width: `${maxYear ? (deals / maxYear) * 100 : 0}%` }} />
              </span>
              <span className="block text-xs text-muted-foreground mt-1">{leads ? `${leads} as lead` : deals ? "participant" : "no deals"}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Where & what */}
      <div className="grid md:grid-cols-2 gap-4">
        <Card className="p-5">
          <h2 className="font-semibold mb-3">Where they've invested</h2>
          {Object.keys(mapData).length === 0 ? (
            <p className="text-sm text-muted-foreground">No deals with a known country yet.{inv.focus_labels?.length ? ` Stated focus: ${inv.focus_labels.join(", ")}.` : ""}</p>
          ) : (
            <AfricaTileMap data={mapData} names={names} metricLabel="deals" />
          )}
          {inv.focus_labels?.length > 0 && Object.keys(mapData).length > 0 && (
            <p className="text-xs text-muted-foreground mt-3">Stated focus: {inv.focus_labels.join(", ")}</p>
          )}
        </Card>
        <Card className="p-5 space-y-5">
          <div>
            <h2 className="font-semibold mb-3">Sectors · since 2020</h2>
            <Bars rows={sectorsSince2020} empty="No dated deals since 2020." />
          </div>
          <div>
            <h3 className="text-sm font-semibold mb-3">Sectors · all time</h3>
            <Bars rows={data.sectors_all} empty={inv.sectors_focus?.length ? `Stated focus: ${inv.sectors_focus.join(", ")}` : "No sector data yet."} />
          </div>
          {(data.stages_all.length > 0 || ticket) && (
            <div className="text-sm space-y-1">
              {data.stages_all.length > 0 && <p><span className="text-muted-foreground">Stages: </span>{data.stages_all.map((s) => `${s.label} (${s.count})`).join(", ")}</p>}
              {ticket && <p><span className="text-muted-foreground">Ticket: </span>{ticket}</p>}
              {inv.instruments?.length > 0 && <p><span className="text-muted-foreground">Instruments: </span>{inv.instruments.join(", ")}</p>}
            </div>
          )}
        </Card>
      </div>

      {/* Deals */}
      <section aria-labelledby="deals-h">
        <h2 id="deals-h" className="font-semibold flex items-center gap-2 mb-3"><Briefcase className="h-4 w-4" /> Deals ({yearFilter === null ? data.deals.length : `${shownDeals.length} in ${yearFilter}`})</h2>
        {data.deals.length === 0 ? (
          <Card className="p-5 text-sm text-muted-foreground">No published deals linked to this investor yet.</Card>
        ) : (
          <div className="space-y-2">
            {shownDeals.map((d) => (
              <Card key={d.id} className="p-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                  <div className="min-w-0">
                    <Link to={companyHref(d.company_slug)} className="font-semibold hover:underline">{d.company_name}</Link>
                    <span className="text-sm text-muted-foreground"> · {d.stage || "Round"} · {d.amount_display}</span>
                    {d.role === "lead" && <Badge className="ml-2 text-xs">Lead</Badge>}
                  </div>
                  <span className="text-xs text-muted-foreground shrink-0">{fmtDate(d.date_announced, d.date_precision)}</span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {[...d.company_sectors, ...d.company_countries].join(" · ")}
                </p>
                {d.investors.length > 1 && (
                  <p className="text-xs mt-1">
                    <span className="text-muted-foreground">With: </span>
                    {d.investors.filter((i) => i.id !== inv.id).map((i, idx, arr) => (
                      <span key={i.id}><Link to={investorHref(i.slug)} className="hover:underline">{i.name}</Link>{idx < arr.length - 1 ? ", " : ""}</span>
                    ))}
                  </p>
                )}
                {d.source_url && (
                  <a href={safeUrl(d.source_url)} target="_blank" rel="noopener noreferrer" className="text-xs text-muted-foreground underline inline-flex items-center gap-1 mt-1">
                    <ShieldCheck className="h-3 w-3" /> Source: {d.source_name || "link"}
                  </a>
                )}
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Network: co-investors, portfolio, affiliations (no caps) */}
      <InvestorNetworkSection investorId={inv.id} />

      {/* Contacts */}
      {data.contacts && data.contacts.length > 0 && (
        <Card className="p-5">
          <h2 className="font-semibold mb-3">Contact</h2>
          <ul className="space-y-2 text-sm">
            {data.contacts.map((c, i) => (
              <li key={i} className="flex flex-wrap gap-x-4 gap-y-1">
                {c.contact_name && <span className="font-medium">{c.contact_name}{c.title ? `, ${c.title}` : ""}</span>}
                {c.email && <a href={`mailto:${c.email}`} className="flex items-center gap-1 underline"><Mail className="h-3.5 w-3.5" />{c.email}</a>}
                {c.phone && <a href={`tel:${c.phone.replace(/\s/g, "")}`} className="flex items-center gap-1"><Phone className="h-3.5 w-3.5" />{c.phone}</a>}
                {c.address && <span className="flex items-center gap-1 text-muted-foreground"><MapPin className="h-3.5 w-3.5" />{c.address}</span>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      </InvestorGate>

      <p className="text-xs text-muted-foreground">
        Source: {SOURCE_LABELS[inv.source] ?? inv.source}{inv.source_url ? <> · <a href={safeUrl(inv.source_url)} target="_blank" rel="noopener noreferrer" className="underline">reference</a></> : null}
        {inv.last_verified_at ? ` · verified ${fmtDate(String(inv.last_verified_at).slice(0, 10))}` : ""}
      </p>
    </div>
  );
}
