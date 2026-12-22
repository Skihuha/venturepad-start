import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { Search, Activity, MapPin, Building2, ChevronLeft, ChevronRight, Plus, ShieldCheck } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { loadCountries } from "@/lib/market-intel-cloud";
import { useInvestorCRMStore } from "@/stores/investor-crm-store";
import { toast } from "sonner";
import { investorHref, companyHref } from "@/lib/profile-links";

export const INVESTOR_TYPE_LABEL: Record<string, string> = {
  vc: "VC", cvc: "Corporate VC", venture_debt: "Venture debt", angel: "Angel", angel_network: "Angel network",
  accelerator: "Accelerator", pe: "Private equity", dfi: "DFI", impact_fund: "Impact fund", family_office: "Family office",
  bank: "Bank", government: "Government", sovereign_fund: "Sovereign fund", cdfi: "CDFI", credit_union: "Credit union",
  loan_fund: "Loan fund", foundation: "Foundation", other: "Other", unknown: "Investor",
};

const TYPE_FILTERS = [
  { value: "", label: "All types" },
  { value: "vc", label: "VCs" },
  { value: "angels", label: "Angels & networks" },
  { value: "accelerators", label: "Accelerators" },
  { value: "dfi", label: "DFIs, impact & foundations" },
  { value: "pe", label: "PE & family offices" },
  { value: "lenders", label: "Banks & lenders" },
  { value: "government", label: "Government & sovereign" },
];

const SECTORS = ["Fintech", "Agritech", "Healthtech", "Climate & Energy", "E-commerce", "Enterprise & SaaS", "Logistics",
  "Mobility", "Edtech", "Insurtech", "Telecom", "AI & Data", "Water", "Waste", "Proptech", "Media & Entertainment"];

export interface DirectoryInvestor {
  id: string; slug: string; name: string; investor_type: string; description: string | null; website: string | null;
  hq_country: string | null; hq_country_name: string; hq_city: string | null; hq_region: string | null;
  focus_labels: string[]; sectors_focus: string[]; stages_focus: string[]; ticket_display: string | null;
  is_impact: boolean; tags: string[]; verification_status: string; source: string;
  deals_total: number; deals_12m: number; leads_12m: number; portfolio_count: number; last_deal_date: string | null;
}

const selectClass = "h-10 rounded-[6px] border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary min-w-0";

function ActivityLine({ inv }: { inv: DirectoryInvestor }) {
  if (inv.deals_total === 0 && inv.portfolio_count === 0) {
    return <span className="text-muted-foreground">No deals on record yet</span>;
  }
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1">
      <span className={inv.deals_12m > 0 ? "font-semibold text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}>
        {inv.deals_12m} deal{inv.deals_12m === 1 ? "" : "s"} in 12 mo
      </span>
      <span className="text-muted-foreground">{inv.deals_total} total</span>
      {inv.portfolio_count > 0 && <span className="text-muted-foreground">{inv.portfolio_count} companies</span>}
    </span>
  );
}

function DirectoryCard({ inv, onAdd }: { inv: DirectoryInvestor; onAdd: (i: DirectoryInvestor) => void }) {
  const where = inv.hq_country === "US"
    ? [inv.hq_city, inv.hq_region].filter(Boolean).join(", ") + " · US"
    : [inv.hq_city, inv.hq_country_name].filter(Boolean).join(", ");
  return (
    <Card className="p-5 flex flex-col gap-3 h-full">
      <div className="flex items-start justify-between gap-2">
        <Badge variant="secondary" className="text-xs">{INVESTOR_TYPE_LABEL[inv.investor_type] ?? inv.investor_type}</Badge>
        {inv.tags?.includes("us-only") && <Badge variant="outline" className="text-xs">US entity needed</Badge>}
        {inv.tags?.includes("green-finance") && <Badge variant="outline" className="text-xs">Green finance</Badge>}
      </div>
      <div>
        <Link to={investorHref(inv.slug)} className="font-bold leading-snug hover:underline">{inv.name}</Link>
        {where && <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1"><MapPin className="h-3 w-3" />{where}</p>}
      </div>
      {inv.description && <p className="text-sm text-muted-foreground line-clamp-3">{inv.description}</p>}
      <div className="text-xs space-y-1.5">
        <div className="flex items-start gap-1.5"><Activity className="h-3.5 w-3.5 mt-0.5 shrink-0 text-muted-foreground" /><ActivityLine inv={inv} /></div>
        {inv.focus_labels?.length > 0 && <p className="text-muted-foreground">Focus: {inv.focus_labels.join(", ")}</p>}
        {inv.sectors_focus?.length > 0 && <p className="text-muted-foreground line-clamp-1">Sectors: {inv.sectors_focus.join(", ")}</p>}
        {inv.ticket_display && <p className="text-muted-foreground">Ticket: {inv.ticket_display}</p>}
      </div>
      <div className="mt-auto pt-1 flex gap-2">
        <Button asChild size="sm" className="flex-1"><Link to={investorHref(inv.slug)}>View profile</Link></Button>
        <Button size="sm" variant="outline" className="gap-1" onClick={() => onAdd(inv)} aria-label={`Add ${inv.name} to CRM`}>
          <Plus className="h-3.5 w-3.5" /> CRM
        </Button>
      </div>
    </Card>
  );
}

export function InvestorDirectory({ defaultCountry, defaultSector }: { defaultCountry?: string; defaultSector?: string }) {
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [type, setType] = useState("");
  const [country, setCountry] = useState("");
  const [sector, setSector] = useState("");
  const [activeOnly, setActiveOnly] = useState(false);
  const [includeUs, setIncludeUs] = useState(false);
  const [sort, setSort] = useState<"activity" | "name">("activity");
  const [page, setPage] = useState(1);
  const { addInvestor } = useInvestorCRMStore();

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => setPage(1), [debouncedQ, type, country, sector, activeOnly, includeUs, sort]);

  const { data: countries } = useQuery({ queryKey: ["ref-countries"], queryFn: loadCountries, staleTime: Infinity });
  const effectiveCountry = country === "__mine" ? defaultCountry ?? "" : country;
  const effectiveSector = sector === "__mine" ? defaultSector ?? "" : sector;

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ["investor-directory", debouncedQ, type, effectiveCountry, effectiveSector, activeOnly, includeUs, sort, page],
    queryFn: () => apiClient.get<{ items: DirectoryInvestor[]; total: number; page_size: number }>("/market-intel/directory", {
      q: debouncedQ || undefined,
      type: type || undefined,
      country: effectiveCountry || undefined,
      sector: effectiveSector || undefined,
      active: activeOnly ? "12m" : undefined,
      include_us: includeUs || effectiveCountry === "US" ? "true" : "false",
      sort,
      page,
      page_size: 24,
    }),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });

  const onAdd = async (inv: DirectoryInvestor) => {
    try { await addInvestor({ name: inv.name, organization: inv.name, stageId: "lead", website: inv.website ?? undefined, investor_listing_id: inv.id }); }
    catch { toast.error(`Couldn't add ${inv.name}`, { description: "Check your connection and try again." }); return; }
    toast.success(`${inv.name} added to your CRM`);
  };

  const total = data?.total ?? 0;
  const pageSize = data?.page_size ?? 24;
  const pages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-4">
      {/* Filters: one row on desktop, wraps on phones */}
      <div className="flex flex-col gap-2 p-3 bg-card border rounded-[8px]">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search funds, angels, DFIs, cities…" className="pl-9 h-10 text-base sm:text-sm" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search investors" />
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
          <select className={selectClass} value={type} onChange={(e) => setType(e.target.value)} aria-label="Investor type">
            {TYPE_FILTERS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
          <select className={selectClass} value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Country">
            <option value="">All countries</option>
            {defaultCountry && <option value="__mine">My country ({defaultCountry})</option>}
            {(countries ?? []).filter((c) => c.region.endsWith("AFRICA")).sort((a, b) => a.name.localeCompare(b.name))
              .map((c) => <option key={c.iso2} value={c.iso2}>{c.name}</option>)}
            <option value="US">United States</option>
          </select>
          <select className={selectClass} value={sector} onChange={(e) => setSector(e.target.value)} aria-label="Sector">
            <option value="">All sectors</option>
            {defaultSector && <option value="__mine">My sector ({defaultSector})</option>}
            {SECTORS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select className={selectClass} value={sort} onChange={(e) => setSort(e.target.value as "activity" | "name")} aria-label="Sort">
            <option value="activity">Most active first</option>
            <option value="name">A–Z</option>
          </select>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={activeOnly} onChange={(e) => setActiveOnly(e.target.checked)} /> Active in the last 12 months
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={includeUs} onChange={(e) => setIncludeUs(e.target.checked)} /> Include US lenders &amp; CDFIs (for US/Delaware entities)
          </label>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{isLoading ? "Loading…" : `${total.toLocaleString()} investor${total === 1 ? "" : "s"}`}{isFetching && !isLoading ? " · updating…" : ""}</span>
        <span className="flex items-center gap-1"><ShieldCheck className="h-3.5 w-3.5" /> Activity from published, source-linked deals</span>
      </div>

      {isError ? (
        <div className="text-center py-16 bg-card border rounded-[8px]">
          <Building2 className="h-10 w-10 text-destructive mx-auto mb-3 opacity-50" />
          <p className="font-semibold">Couldn't load investors</p>
          <Button size="sm" variant="outline" className="mt-3" onClick={() => refetch()}>Try again</Button>
        </div>
      ) : isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-64 rounded-[8px] border bg-card animate-pulse" />)}
        </div>
      ) : (data?.items.length ?? 0) === 0 ? (
        <div className="text-center py-16 bg-card border rounded-[8px] px-4">
          <Building2 className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-50" />
          <p className="font-semibold">No investors match these filters</p>
          <p className="text-sm text-muted-foreground mt-1">Try another sector, untick "active in 12 months", or clear the search.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {data!.items.map((inv) => <DirectoryCard key={inv.id} inv={inv} onAdd={onAdd} />)}
        </div>
      )}

      {pages > 1 && (
        <nav className="flex items-center justify-center gap-3" aria-label="Pagination">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></Button>
          <span className="text-sm tabular-nums">Page {page} of {pages}</span>
          <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></Button>
        </nav>
      )}
    </div>
  );
}
