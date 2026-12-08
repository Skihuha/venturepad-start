import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3 } from "@/components/icons";
import { apiClient } from "@/lib/api-client";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";

interface MarketSignalsResponse {
  sectors: string[];
  matrix: { sector: string; month: string; count: number; amount_usd: number }[];
  months_back: number;
}

function normalizeSignals(data: Partial<MarketSignalsResponse> | null | undefined): MarketSignalsResponse {
  return {
    sectors: Array.isArray(data?.sectors) ? data.sectors : [],
    matrix: Array.isArray(data?.matrix) ? data.matrix : [],
    months_back: typeof data?.months_back === "number" ? data.months_back : 0,
  };
}

function formatAmount(amount: number): string {
  if (!amount) return "";
  if (amount >= 1_000_000_000) return `$${(amount / 1_000_000_000).toFixed(1)}B`;
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(0)}M`;
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(0)}K`;
  return `$${amount}`;
}

function formatMonth(monthKey: string): string {
  const [year, month] = monthKey.split("-");
  const d = new Date(Number(year), Number(month) - 1, 1);
  return d.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
}

export function MarketSignalsHeatmap() {
  const { data, isLoading } = useQuery({
    queryKey: ["market-signals"],
    queryFn: async () => {
      const response = await apiClient.get<Partial<MarketSignalsResponse> | null>("/market-intel/market-signals");
      return normalizeSignals(response);
    },
    staleTime: 5 * 60_000,
    retry: 1,
  });

  const months = useMemo(() => {
    if (!data) return [];
    const set = new Set(data.matrix.map((m) => m.month));
    return Array.from(set).sort();
  }, [data]);

  const cellFor = useMemo(() => {
    const map = new Map<string, { count: number; amount_usd: number }>();
    (data?.matrix || []).forEach((m) => map.set(`${m.sector}::${m.month}`, m));
    return (sector: string, month: string) => map.get(`${sector}::${month}`);
  }, [data]);

  const maxCount = useMemo(
    () => Math.max(1, ...(data?.matrix || []).map((m) => m.count)),
    [data]
  );

  if (isLoading) {
    return <div className="text-center py-16 text-muted-foreground text-sm animate-pulse">Loading market signals…</div>;
  }

  if (!data || data.sectors.length === 0 || months.length === 0) {
    return (
      <div className="text-center py-24 bg-card border rounded-[8px]">
        <BarChart3 className="h-12 w-12 text-muted-foreground mx-auto mb-4 opacity-50" />
        <h3 className="text-lg font-semibold">Not enough deal volume yet</h3>
        <p className="text-muted-foreground mt-1">Market Signals fills in as more deals are tracked across sectors.</p>
      </div>
    );
  }

  return (
    <div className="rounded-[8px] border bg-card overflow-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="sticky left-0 bg-card">Sector</TableHead>
            {months.map((m) => (
              <TableHead key={m} className="text-center whitespace-nowrap">{formatMonth(m)}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.sectors.map((sector) => (
            <TableRow key={sector}>
              <TableCell className="sticky left-0 bg-card font-semibold text-sm whitespace-nowrap">{sector}</TableCell>
              {months.map((month) => {
                const cell = cellFor(sector, month);
                const opacity = cell ? Math.min(1, 0.15 + (cell.count / maxCount) * 0.85) : 0;
                return (
                  <TableCell key={month} className="text-center p-2">
                    {cell ? (
                      <div
                        className="rounded-md py-2 px-1 text-[11px] font-semibold text-brand-950 dark:text-brand-50"
                        style={{ backgroundColor: `rgba(245, 158, 11, ${opacity})` }}
                        title={`${cell.count} deal${cell.count === 1 ? "" : "s"}`}
                      >
                        {formatAmount(cell.amount_usd)}
                      </div>
                    ) : (
                      <div className="rounded-md py-2 px-1 bg-muted/30" />
                    )}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
