// ── Spreadsheet viewer with a currency converter ─────────────────────────────
// Reads the sheet data the founder's browser extracted at upload time (no Excel
// needed). Clicking a number converts it between African and major currencies,
// so an investor in London and one in Lagos read the same model.
import { useEffect, useMemo, useState } from "react";
import { ArrowRightLeft, Loader2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { dataroom, RoomError, type PageTracker, type RoomFile } from "@/lib/dataroom";
import { Watermark } from "./PageViewer";

type Cell = string | number | boolean | null;
interface SheetData { sheets: Array<{ name: string; rows: Cell[][]; truncated: boolean }> }

const SHOW_ROWS = 300;
const FX_LIST = ["USD", "EUR", "GBP", "NGN", "KES", "ZAR", "GHS", "EGP", "UGX", "TZS", "RWF", "XOF", "XAF", "MAD", "ETB", "ZMW"];

const fmt = (n: number, cur?: string) => {
  try {
    return cur
      ? new Intl.NumberFormat(undefined, { style: "currency", currency: cur, maximumFractionDigits: Math.abs(n) >= 100 ? 0 : 2 }).format(n)
      : new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format(n);
  } catch { return n.toLocaleString(); }
};

export function SheetViewer({ who, file, tracker, mark }: {
  who: { token: string; vt: string }; file: RoomFile; tracker: PageTracker; mark: string;
}) {
  const [data, setData] = useState<SheetData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState(0);
  const [limit, setLimit] = useState(SHOW_ROWS);
  const [picked, setPicked] = useState<number | null>(null);
  const [rates, setRates] = useState<Record<string, number> | null>(null);
  const [fxNote, setFxNote] = useState<string | null>(null);
  const [from, setFrom] = useState("USD");

  useEffect(() => {
    let cancelled = false;
    setData(null); setError(null); setTab(0);
    dataroom.sheet(who, file.id)
      .then(({ url }) => fetch(url).then((r) => { if (!r.ok) throw new Error(); return r.json() as Promise<SheetData>; }))
      .then((d) => { if (!cancelled) setData(d); })
      .catch((e) => { if (!cancelled) setError(e instanceof RoomError ? e.message : "Couldn't load this spreadsheet."); });
    return () => { cancelled = true; };
  }, [who, file.id]);

  useEffect(() => { tracker.setActive(file.id, file.version, tab + 1); setLimit(SHOW_ROWS); }, [tab, file.id, file.version, tracker]);
  useEffect(() => () => tracker.clearActive(), [tracker, file.id]);

  const pick = (n: number) => {
    setPicked(n);
    if (!rates && !fxNote) {
      dataroom.fx(who)
        .then((r) => { setRates(r.rates); setFxNote(`Rates from ${r.source}, ${new Date(r.fetched_at).toLocaleDateString()}`); })
        .catch(() => setFxNote("Exchange rates are unavailable right now."));
    }
  };

  const conversions = useMemo(() => {
    if (picked === null || !rates || !rates[from]) return [];
    const usd = picked / rates[from];
    return FX_LIST.filter((c) => c !== from && rates[c]).map((c) => ({ cur: c, value: usd * rates[c] }));
  }, [picked, rates, from]);

  if (error) return <div className="h-full flex items-center justify-center text-sm text-muted-foreground px-6 text-center">{error}</div>;
  if (!data) return <div className="h-full flex items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  const sheet = data.sheets[tab];
  const rows = sheet?.rows ?? [];
  const cols = rows.reduce((m, r) => Math.max(m, r.length), 0);

  return (
    <div className="h-full flex flex-col">
      {data.sheets.length > 1 && (
        <div className="flex gap-1 overflow-x-auto border-b border-border/50 px-2 pt-2 shrink-0">
          {data.sheets.map((s, i) => (
            <button key={i} onClick={() => setTab(i)}
              className={cn("px-3 py-1.5 text-xs rounded-t-md whitespace-nowrap", i === tab ? "bg-card border border-b-0 border-border/60 font-semibold" : "text-muted-foreground hover:text-foreground")}>
              {s.name}
            </button>
          ))}
        </div>
      )}
      <div className="relative flex-1 min-h-0 overflow-auto bg-card" onContextMenu={(e) => e.preventDefault()}>
        <table className="text-xs border-collapse select-none">
          <tbody>
            {rows.slice(0, limit).map((r, ri) => (
              <tr key={ri} className={ri === 0 ? "bg-muted/60 font-semibold sticky top-0" : "hover:bg-muted/30"}>
                <td className="sticky left-0 bg-muted/60 border border-border/40 px-2 py-1 text-[10px] text-muted-foreground tabular-nums">{ri + 1}</td>
                {Array.from({ length: cols }, (_, ci) => {
                  const v = r[ci];
                  const num = typeof v === "number";
                  return (
                    <td key={ci}
                      onClick={num ? () => pick(v) : undefined}
                      className={cn("border border-border/40 px-2 py-1 whitespace-nowrap max-w-[280px] truncate",
                        num && "text-right tabular-nums cursor-pointer hover:bg-primary/10", num && picked === v && "bg-primary/15")}>
                      {v === null || v === undefined ? "" : num ? fmt(v) : String(v)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length > limit && (
          <button className="m-3 text-xs text-primary hover:underline" onClick={() => setLimit((l) => l + SHOW_ROWS)}>
            Show {Math.min(SHOW_ROWS, rows.length - limit)} more rows
          </button>
        )}
        {sheet?.truncated && <p className="m-3 text-[11px] text-muted-foreground">Only the first {rows.length} rows are shown here.</p>}
        <Watermark mark={mark} dense />
      </div>
      <div className="shrink-0 border-t border-border/50 bg-muted/30 px-3 py-2 text-xs">
        {picked === null ? (
          <p className="text-muted-foreground flex items-center gap-1.5"><ArrowRightLeft className="h-3.5 w-3.5" /> Click any number to convert it between currencies.</p>
        ) : (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold tabular-nums">{fmt(picked)}</span>
              <span className="text-muted-foreground">in</span>
              <select value={from} onChange={(e) => setFrom(e.target.value)} className="rounded border border-border bg-background px-1.5 py-0.5">
                {FX_LIST.map((c) => <option key={c}>{c}</option>)}
              </select>
              <span className="text-muted-foreground">=</span>
              {!rates && !fxNote && <Loader2 className="h-3 w-3 animate-spin" />}
            </div>
            {conversions.length > 0 && (
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {conversions.map((c) => <span key={c.cur} className="tabular-nums">{fmt(c.value, c.cur)}</span>)}
              </div>
            )}
            {fxNote && <p className="text-[10px] text-muted-foreground">{fxNote}. Indicative only.</p>}
          </div>
        )}
      </div>
    </div>
  );
}
