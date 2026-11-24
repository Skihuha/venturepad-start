import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Building2, Globe, MapPin, TrendingUp, Users2, LineChart, ArrowLeft, ExternalLink,
  ShieldCheck, BadgeCheck,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiClient } from "@/lib/api-client";
import type { MarketIntelCompany } from "@/components/market-intel/CompanyCard";
import type { MarketIntelDeal } from "@/components/market-intel/DealRow";
import { MarketIntelPaywall } from "@/components/market-intel/MarketIntelPaywall";

interface CompanyDetailResponse {
  company: MarketIntelCompany;
  deals: MarketIntelDeal[];
  investors: string[];
  funding_summary: { rounds: number; total_raised_usd: number; largest_round_usd: number };
  gated?: boolean;
  total_available?: number;
  error?: string;
}

const INSTRUMENT_COLORS: Record<string, string> = {
  SAFE: "bg-violet-500/10 text-violet-600",
  "Convertible Note": "bg-blue-500/10 text-blue-600",
  "Priced Equity": "bg-emerald-500/10 text-emerald-600",
  "Venture Debt": "bg-brand-500/10 text-brand-600",
  Grant: "bg-teal-500/10 text-teal-600",
  Undisclosed: "bg-secondary text-muted-foreground",
};

function formatFunding(amount: number): string {
  if (!amount) return "Undisclosed";
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(1)}M`;
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(0)}K`;
  return `$${amount}`;
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export default function CompanyProfilePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get("tab") || "profile";
  const setActiveTab = (tab: string) => setSearchParams(tab === "profile" ? {} : { tab });

  const { data, isLoading } = useQuery({
    queryKey: ["market-intel-company", id],
    queryFn: () => apiClient.get<CompanyDetailResponse>(`/market-intel/companies/${id}`),
    enabled: !!id,
    staleTime: 5 * 60_000,
    retry: 1,
  });

  if (isLoading) {
    return <div className="max-w-4xl mx-auto py-24 text-center text-muted-foreground text-sm animate-pulse">Loading company profile…</div>;
  }

  if (!data || data.error || !data.company) {
    return (
      <div className="max-w-4xl mx-auto py-24 text-center">
        <Building2 className="h-12 w-12 text-muted-foreground mx-auto mb-4 opacity-50" />
        <h3 className="text-lg font-semibold">Company not found</h3>
        <Button variant="outline" className="mt-4" onClick={() => navigate("/market-intelligence?tab=companies")}>
          <ArrowLeft className="h-4 w-4 mr-2" /> Back to Similar Companies
        </Button>
      </div>
    );
  }

  const { company, gated, total_available } = data;
  const deals = Array.isArray(data.deals) ? data.deals : [];
  const investors = Array.isArray(data.investors) ? data.investors : [];
  const funding_summary = data.funding_summary ?? { rounds: 0, total_raised_usd: 0, largest_round_usd: 0 };

  return (
    <div className="max-w-4xl mx-auto w-full space-y-6 animate-fade-in pb-12">
      <Button variant="ghost" size="sm" className="gap-2 -ml-2" onClick={() => navigate("/market-intelligence?tab=companies")}>
        <ArrowLeft className="h-4 w-4" /> Back
      </Button>

      {/* ── Header ───────────────────────────────────────────────────────── */}
      <Card className="p-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <h1 className="font-sans text-2xl font-bold">{company.name}</h1>
              <Badge variant="outline" className="border-none bg-secondary text-secondary-foreground text-[10px] font-semibold">
                {company.status === "operating" ? "Active" : company.status}
              </Badge>
              {company.regulator_licensed && (
                <Badge
                  variant="outline"
                  title={company.regulator_country ? `Confirmed on ${company.regulator_country}'s regulator registry` : "Confirmed on a regulator registry"}
                  className="border-none bg-emerald-500/10 text-emerald-600 text-[10px] font-bold gap-1"
                >
                  <ShieldCheck className="h-3 w-3" /> Regulator-licensed
                </Badge>
              )}
            </div>
            {company.website && (
              <a href={company.website} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-xs text-muted-foreground hover:text-primary transition-colors">
                <Globe className="h-3.5 w-3.5" /> {company.website}
              </a>
            )}
          </div>
        </div>
      </Card>

      {/* ── Tabs ─────────────────────────────────────────────────────────── */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="h-12 w-full md:w-auto px-1 bg-muted/60">
          <TabsTrigger value="profile" className="text-xs px-5 font-bold">Profile</TabsTrigger>
          <TabsTrigger value="funding" className="text-xs px-5 font-bold gap-1.5">
            Funding <Badge variant="outline" className="border-none bg-background text-[10px] px-1.5">{deals.length}</Badge>
          </TabsTrigger>
          <TabsTrigger value="team" className="text-xs px-5 font-bold">Team</TabsTrigger>
          <TabsTrigger value="market" className="text-xs px-5 font-bold">Market</TabsTrigger>
        </TabsList>

        {/* ── Profile ──────────────────────────────────────────────────── */}
        <TabsContent value="profile" className="mt-6 space-y-6">
          <Card className="p-6">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">About</p>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">{company.description || "No description tracked yet."}</p>
          </Card>

          <Card className="p-6">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-4">Industry Specifics</p>
            <div className="grid grid-cols-2 gap-6 text-sm">
              <div>
                <span className="flex items-center gap-1 text-muted-foreground text-xs uppercase tracking-wider mb-1">
                  <Building2 className="h-3 w-3" /> Sectors
                </span>
                <div className="flex flex-wrap gap-1">
                  {(company.sectors || []).map((s) => (
                    <span key={s} className="bg-primary/10 text-primary px-1.5 py-0.5 rounded text-xs">{s}</span>
                  ))}
                </div>
              </div>
              <div>
                <span className="flex items-center gap-1 text-muted-foreground text-xs uppercase tracking-wider mb-1">
                  <MapPin className="h-3 w-3" /> Operating Countries
                </span>
                <div className="flex flex-wrap gap-1">
                  {(company.operating_countries || []).map((c) => (
                    <span key={c} className="bg-secondary text-secondary-foreground px-1.5 py-0.5 rounded text-xs">{c}</span>
                  ))}
                </div>
              </div>
              {company.business_model && (
                <div>
                  <span className="text-muted-foreground text-xs uppercase tracking-wider mb-1 block">Business Model</span>
                  <span className="font-semibold text-xs">{company.business_model}</span>
                </div>
              )}
              {company.latest_stage && (
                <div>
                  <span className="text-muted-foreground text-xs uppercase tracking-wider mb-1 block">Latest Stage</span>
                  <span className="font-semibold text-xs">{company.latest_stage}</span>
                </div>
              )}
            </div>
          </Card>
        </TabsContent>

        {/* ── Funding ──────────────────────────────────────────────────── */}
        <TabsContent value="funding" className="mt-6 space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            <Card className="p-4">
              <p className="text-xs text-muted-foreground mb-1">Funding Rounds</p>
              <p className="text-2xl font-bold">{funding_summary.rounds}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-muted-foreground mb-1">Total Raised</p>
              <p className="text-2xl font-bold">{formatFunding(funding_summary.total_raised_usd)}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-muted-foreground mb-1">Largest Round</p>
              <p className="text-2xl font-bold">{formatFunding(funding_summary.largest_round_usd)}</p>
            </Card>
          </div>

          <Card className="p-6">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-4">Deal History</p>
            {deals.length === 0 ? (
              <p className="text-sm text-muted-foreground">No funding rounds tracked yet.</p>
            ) : (
              <div className="space-y-3">
                {deals.map((d) => (
                  <div key={d.id} className="flex items-center justify-between gap-3 flex-wrap pb-3 border-b border-border/50 last:border-0 last:pb-0">
                    <div className="flex items-center gap-2">
                      {d.stage && <Badge variant="outline" className="border-none bg-secondary text-secondary-foreground text-[10px] font-semibold">{d.stage}</Badge>}
                      <Badge variant="outline" className={`border-none text-[10px] font-semibold ${INSTRUMENT_COLORS[d.instrument] || INSTRUMENT_COLORS.Undisclosed}`}>
                        {d.instrument}
                      </Badge>
                      <span className="font-bold text-sm">{d.amount_display}</span>
                      <span className="text-xs text-muted-foreground">{formatDate(d.date_announced)}</span>
                      {d.submission_status === "approved" && (
                        <Badge variant="outline" title="An admin independently verified this round" className="border-none bg-violet-500/10 text-violet-600 text-[10px] font-semibold gap-1">
                          <BadgeCheck className="h-3 w-3" /> Admin-verified
                        </Badge>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {(d.investor_names || []).join(", ") || "Undisclosed investors"}
                    </div>
                    {d.source_url && (
                      <a href={d.source_url} target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:text-primary">
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>

          {gated && <MarketIntelPaywall totalAvailable={total_available} />}

          {investors.length > 0 && (
            <Card className="p-6">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-4">Investors</p>
              <div className="flex flex-wrap gap-2">
                {investors.map((inv) => (
                  <span key={inv} className="text-xs bg-muted px-2.5 py-1 rounded-full text-muted-foreground border">{inv}</span>
                ))}
              </div>
            </Card>
          )}
        </TabsContent>

        {/* ── Team ─────────────────────────────────────────────────────── */}
        <TabsContent value="team" className="mt-6">
          <Card className="p-12 text-center">
            <Users2 className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-50" />
            <p className="text-sm text-muted-foreground">Team data isn't tracked for this company yet.</p>
          </Card>
        </TabsContent>

        {/* ── Market ───────────────────────────────────────────────────── */}
        <TabsContent value="market" className="mt-6">
          <Card className="p-12 text-center">
            <LineChart className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-50" />
            <p className="text-sm text-muted-foreground">Market data isn't tracked for this company yet.</p>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
