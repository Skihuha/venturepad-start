// Monthly revenue per currency as small bars (founder vault and investor viewer).
export interface Monthly { month: string; currency: string; amount: number; count: number }

/** Monthly totals per currency as small bars (the same on the investor side). */
export function RevenueBars({ monthly }: { monthly: Monthly[] }) {
  const currencies = [...new Set(monthly.map((m) => m.currency))];
  return (
    <div className="space-y-2">
      {currencies.map((cur) => {
        const rows = monthly.filter((m) => m.currency === cur);
        const max = Math.max(1, ...rows.map((r) => r.amount));
        return (
          <div key={cur}>
            <div className="flex items-end gap-1 h-16" role="img" aria-label={`Monthly revenue in ${cur}`}>
              {rows.map((r) => (
                <div key={r.month} className="flex-1 flex flex-col justify-end h-full group relative">
                  <div className="rounded-t bg-emerald-500/70" style={{ height: `${Math.max(3, (r.amount / max) * 100)}%` }} />
                  <div className="pointer-events-none absolute bottom-full mb-1 left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap rounded bg-popover border border-border px-2 py-1 text-[10px] shadow z-10">
                    {r.month}: {cur} {r.amount.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span>{rows[0]?.month}</span>
              <span>{cur} {rows[rows.length - 1]?.amount.toLocaleString(undefined, { maximumFractionDigits: 0 })} last month</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
