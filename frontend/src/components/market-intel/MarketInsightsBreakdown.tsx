import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Landmark, Target, MapPin, Users2, Layers, TrendingUp, Filter, X } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiClient } from "@/lib/api-client";

interface BreakdownRow { count: number; amount_usd: number; [key: string]: any; }
interface InvestorRow { name: string; deal_count: number; }
interface VelocityRow { month: string; count: number; amount_usd: number; }

interface InsightsResponse {
  total_deals: number;
  total_amount_usd: number;
  by_instrument: BreakdownRow[];
  by_stage: BreakdownRow[];
  by_geography: BreakdownRow[];
  by_business_model: BreakdownRow[];
  top_investors: InvestorRow[];
  velocity: VelocityRow[];
  available_countries: string[];
  available_sectors: string[];
}

function normalizeInsights(data: Partial<InsightsResponse> | null | undefined): InsightsResponse {
  return {
    total_deals: typeof data?.total_deals === "number" ? data.total_deals : 0,
    total_amount_usd: typeof data?.total_amount_usd === "number" ? data.total_amount_usd : 0,
    by_instrument: Array.isArray(data?.by_instrument) ? data.by_instrument : [],
    by_stage: Array.isArray(data?.by_stage) ? data.by_stage : [],
    by_geography: Array.isArray(data?.by_geography) ? data.by_geography : [],
    by_business_model: Array.isArray(data?.by_business_model) ? data.by_business_model : [],
    top_investors: Array.isArray(data?.top_investors) ? data.top_investors : [],
    velocity: Array.isArray(data?.velocity) ? data.velocity : [],
    available_countries: Array.isArray(data?.available_countries) ? data.available_countries : [],
    available_sectors: Array.isArray(data?.available_sectors) ? data.available_sectors : [],
  };
}

function formatAmount(amount: number): string {
  if (!amount) return "$0";
  if (amount >= 1_000_000_000) return `$${(amount / 1_000_000_000).toFixed(1)}B`;
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(1)}M`;
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(0)}K`;
  return `$${amount.toFixed(0)}`;
}

function BreakdownCard({
  title,
  icon: Icon,
  rows,
  labelKey,
}: {
  title: string;
  icon: React.ElementType;
  rows: BreakdownRow[];
  labelKey: string;
}) {
  const maxAmount = Math.max(1, ...rows.map((r) => r.amount_usd));
  return (
    <Card className="p-5">
      <div className="flex items-center gap-2 mb-4">
        <Icon className="h-4 w-4 text-primary" />
        <p className="text-sm font-bold">{title}</p>
      </div>
      <div className="space-y-3">
        {rows.length === 0 ? (
          <p className="text-xs text-muted-foreground">No data yet</p>
        ) : (
          rows.map((row) => (
            <div key={row[labelKey]}>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-medium truncate pr-2">{row[labelKey]}</span>
                <span className="text-muted-foreground shrink-0">{row.count} · {formatAmount(row.amount_usd)}</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-border">
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{ width: `${Math.max(4, (row.amount_usd / maxAmount) * 100)}%` }}
                />
              </div>
            </div>
          ))
        )}
      </div>
    </Card>
  );
}

function TopInvestorsCard({ investors }: { investors: InvestorRow[] }) {
  const maxCount = Math.max(1, ...investors.map((i) => i.deal_count));
  return (
    <Card className="p-5">
      <div className="flex items-center gap-2 mb-4">
        <Users2 className="h-4 w-4 text-primary" />
        <p className="text-sm font-bold">Most Active Investors</p>
      </div>
      <div className="space-y-3">
        {investors.length === 0 ? (
          <p className="text-xs text-muted-foreground">No investor data yet — most deals don't disclose backers.</p>
        ) : (
          investors.map((inv) => (
            <div key={inv.name}>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-medium truncate pr-2">{inv.name}</span>
                <span className="text-muted-foreground shrink-0">{inv.deal_count} deal{inv.deal_count === 1 ? "" : "s"}</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-border">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${Math.max(4, (inv.deal_count / maxCount) * 100)}%` }}
                />
              </div>
            </div>
          ))
        )}
      </div>
    </Card>
  );
}

function VelocityCard({ velocity }: { velocity: VelocityRow[] }) {
  const maxCount = Math.max(1, ...velocity.map((v) => v.count));
  return (
    <Card className="p-5 md:col-span-2">
      <div className="flex items-center gap-2 mb-4">
        <TrendingUp className="h-4 w-4 text-primary" />
        <p className="text-sm font-bold">Deal Velocity — deals per month</p>
      </div>
      {velocity.length === 0 ? (
        <p className="text-xs text-muted-foreground">No data yet</p>
      ) : (
        <div className="flex items-end gap-2 h-32">
          {velocity.map((v) => (
            <div key={v.month} className="flex-1 flex flex-col items-center gap-1.5 group">
              <span className="text-[10px] font-semibold text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity">{v.count}</span>
              <div
                className="w-full rounded-t bg-primary/70 group-hover:bg-primary transition-all min-h-[4px]"
                style={{ height: `${Math.max(4, (v.count / maxCount) * 100)}px` }}
              />
              <span className="text-[9px] text-muted-foreground">{v.month.slice(5)}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

export function MarketInsightsBreakdown() {
  const [country, setCountry] = useState<string | null>(null);
  const [sector, setSector] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["market-insights", country, sector],
    queryFn: async () => {
      const response = await apiClient.get<Partial<InsightsResponse> | null>("/market-intel/insights", {
        ...(country ? { country } : {}),
        ...(sector ? { sector } : {}),
      });
      return normalizeInsights(response);
    },
    staleTime: 5 * 60_000,
    retry: 1,
  });

  if (isLoading && !data) {
    return <div className="text-center py-16 text-muted-foreground text-sm animate-pulse">Loading insights…</div>;
  }

  if (!data) return null;

  const hasFilter = !!(country || sector);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 px-1">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-semibold">
          <Filter className="h-3.5 w-3.5" /> Drill down:
        </div>
        <Select value={country ?? "__all"} onValueChange={(v) => setCountry(v === "__all" ? null : v)}>
          <SelectTrigger className="h-8 w-[150px] text-xs"><SelectValue placeholder="All countries" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__all">All countries</SelectItem>
            {data.available_countries.map((c) => (
              <SelectItem key={c} value={c}>{c}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={sector ?? "__all"} onValueChange={(v) => setSector(v === "__all" ? null : v)}>
          <SelectTrigger className="h-8 w-[150px] text-xs"><SelectValue placeholder="All sectors" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__all">All sectors</SelectItem>
            {data.available_sectors.map((s) => (
              <SelectItem key={s} value={s}>{s}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {hasFilter && (
          <Button variant="ghost" size="sm" className="h-8 gap-1 text-xs" onClick={() => { setCountry(null); setSector(null); }}>
            <X className="h-3.5 w-3.5" /> Clear
          </Button>
        )}
        <p className="text-xs text-muted-foreground ml-auto">
          <strong className="text-foreground">{data.total_deals}</strong> deals ·{" "}
          <strong className="text-foreground">{formatAmount(data.total_amount_usd)}</strong> total volume
          {hasFilter && <span> in {[country, sector].filter(Boolean).join(" · ")}</span>}
        </p>
      </div>

      {data.total_deals === 0 ? (
        <div className="text-center py-16 bg-card border rounded-[8px]">
          <p className="text-sm text-muted-foreground">No deals match this filter yet.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <BreakdownCard title="By Instrument" icon={Landmark} rows={data.by_instrument} labelKey="instrument" />
          <BreakdownCard title="By Stage" icon={Target} rows={data.by_stage} labelKey="stage" />
          <BreakdownCard title="By Geography" icon={MapPin} rows={data.by_geography} labelKey="country" />
          <BreakdownCard title="By Business Model" icon={Layers} rows={data.by_business_model} labelKey="business_model" />
          <TopInvestorsCard investors={data.top_investors} />
          <VelocityCard velocity={data.velocity} />
        </div>
      )}
    </div>
  );
}
