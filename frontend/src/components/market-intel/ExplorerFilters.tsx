// ── Market › Deals: the filter bar ────────────────────────────────────────────
// Desktop: place, sector, time and amount in one row; stage, instrument, investor and lead
// behind "More filters", which counts the ones in use. Phones: a "Filters (n)" button opening a sheet, with
// search and the exits switch kept outside so the two choices people make most are
// one tap away. Every change goes straight into the URL (see DealsExplorer). Pulse uses the
// same bar without "When", sorting and exits (it always covers the last 24 months).
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ResponsiveModal } from "@/components/ui/responsive-modal";
import { Filter, Search, X } from "@/components/icons";
import { explorer, filterCount, REGIONS, type Exits, type Filters, type FilterOptions } from "@/lib/market-explorer";
import { nairobiDay } from "@/lib/tz";

const SELECT = "h-10 rounded-md border bg-background px-2 text-sm min-w-0";

export const AMOUNT_BANDS: { label: string; min?: number; max?: number }[] = [
  { label: "Any amount" }, { label: "Under $1M", max: 999_999 }, { label: "$1M – $10M", min: 1_000_000, max: 10_000_000 },
  { label: "$10M – $50M", min: 10_000_000, max: 50_000_000 }, { label: "Over $50M", min: 50_000_000 },
];
const bandOf = (f: Filters) => Math.max(0, AMOUNT_BANDS.findIndex((b, i) => i > 0 && b.min === f.min_usd && b.max === f.max_usd));

/** "When": the last 12 months, or one calendar year. */
export function whenOf(f: Filters): string {
  if (f.from && f.to && f.from.slice(0, 4) === f.to.slice(0, 4) && f.from.endsWith("-01-01") && f.to.endsWith("-12-31")) return f.from.slice(0, 4);
  if (f.from && !f.to && f.from === nairobiDay(-365)) return "12m";
  if (f.from || f.to) return "custom";
  return "";
}
function withWhen(f: Filters, v: string): Filters {
  if (v === "") return { ...f, from: undefined, to: undefined };
  if (v === "12m") return { ...f, from: nairobiDay(-365), to: undefined };
  if (/^\d{4}$/.test(v)) return { ...f, from: `${v}-01-01`, to: `${v}-12-31` };
  return f;
}

export const EXIT_CHOICES: { value: Exits; label: string }[] = [
  { value: "include", label: "Rounds + exits" }, { value: "exclude", label: "Leave exits out" }, { value: "only", label: "Exits only" },
];

export function ExitsSwitch({ value, onChange }: { value: Exits; onChange: (v: Exits) => void }) {
  return (
    <div role="radiogroup" aria-label="Exits" className="inline-flex rounded-md border p-0.5 bg-muted/40">
      {EXIT_CHOICES.map((c) => (
        <button key={c.value} type="button" role="radio" aria-checked={value === c.value} onClick={() => onChange(c.value)}
          className={`h-10 px-3 rounded text-xs sm:text-sm whitespace-nowrap ${value === c.value ? "bg-background shadow font-semibold" : "text-muted-foreground"}`}>
          {c.label}
        </button>
      ))}
    </div>
  );
}

/** Search box that writes to the URL after a short pause. */
function SearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    if (text === value) return;
    const t = setTimeout(() => onChange(text.trim()), 400);
    return () => clearTimeout(t);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="relative flex-1 min-w-[180px]">
      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
      <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={100} placeholder="Company, investor or word" className="h-10 pl-9" aria-label="Search rounds" data-testid="explore-q" />
    </div>
  );
}

/** Investor filter: type a name, pick one. Shows the chosen name with a clear button. */
function InvestorPick({ value, name, onPick }: { value?: string; name: string | null; onPick: (slug: string | undefined, name: string | null) => void }) {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => { const t = setTimeout(() => setDebounced(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const { data: hits = [] } = useQuery({ queryKey: ["market-investor-search", debounced], queryFn: () => explorer.investors(debounced), enabled: debounced.length >= 2, staleTime: 60_000 });
  if (value) {
    return (
      <div className="flex items-center gap-1 h-10 rounded-md border px-2 text-sm min-w-0">
        <span className="truncate">Investor: <b>{name ?? value}</b></span>
        <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label="Clear investor" onClick={() => onPick(undefined, null)}><X className="h-4 w-4" /></Button>
      </div>
    );
  }
  return (
    <div className="relative min-w-[180px]">
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Investor name" className="h-10" aria-label="Investor" maxLength={80} />
      {debounced.length >= 2 && q && (
        <ul className="absolute z-20 mt-1 w-full rounded-md border bg-popover shadow-lg max-h-72 overflow-auto">
          {hits.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">No investor by that name yet</li>}
          {hits.map((h) => (
            <li key={h.id}>
              <button type="button" className="w-full text-left px-3 min-h-10 text-sm hover:bg-muted" onClick={() => { onPick(h.slug, h.name); setQ(""); }}>
                {h.name} <span className="text-muted-foreground">· {h.rounds} rounds</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Controls({ f, set, options, investorName, setInvestorName, pulse, part }: {
  part?: "main" | "more"; f: Filters; set: (f: Filters) => void; options?: FilterOptions; investorName: string | null; setInvestorName: (n: string | null) => void; pulse?: boolean;
}) {
  const when = whenOf(f);
  const toggleStage = (s: string) => {
    const cur = new Set(f.stage ?? []);
    if (cur.has(s)) cur.delete(s); else cur.add(s);
    set({ ...f, stage: [...cur] });
  };
  return (
    <>
      {part !== "more" && <><select className={SELECT} value={f.country ?? ""} onChange={(e) => set({ ...f, country: e.target.value || undefined })} aria-label="Where">
        <option value="">All of Africa</option>
        <optgroup label="Regions">{REGIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</optgroup>
        <optgroup label="Countries">{(options?.countries ?? []).map((c) => <option key={c.value} value={c.value}>{c.name} ({c.rounds})</option>)}</optgroup>
      </select>
      <select className={SELECT} value={f.sector ?? ""} onChange={(e) => set({ ...f, sector: e.target.value || undefined })} aria-label="Sector">
        <option value="">All sectors</option>
        {(options?.sectors ?? []).map((s) => <option key={s.value} value={s.value}>{s.value} ({s.rounds})</option>)}
      </select>
      {!pulse && <select className={SELECT} value={when === "custom" ? "custom" : when} onChange={(e) => set(withWhen(f, e.target.value))} aria-label="When">
        <option value="">Any time</option>
        <option value="12m">Last 12 months</option>
        {(options?.years ?? []).map((y) => <option key={y} value={String(y)}>{y}</option>)}
        {when === "custom" && <option value="custom">{f.from ?? "…"} to {f.to ?? "now"}</option>}
      </select>}
      <select className={SELECT} value={bandOf(f)} onChange={(e) => { const b = AMOUNT_BANDS[Number(e.target.value)]; set({ ...f, min_usd: b.min, max_usd: b.max }); }} aria-label="Amount">
        {AMOUNT_BANDS.map((b, i) => <option key={b.label} value={i}>{b.label}</option>)}
      </select></>}
      {part !== "main" && <>
      {(options?.instruments?.length ?? 0) > 1 && (
        <select className={SELECT} value={f.instrument ?? ""} onChange={(e) => set({ ...f, instrument: e.target.value || undefined })} aria-label="Instrument">
          <option value="">Any instrument</option>
          {options!.instruments.map((s) => <option key={s.value} value={s.value}>{s.value} ({s.rounds})</option>)}
        </select>
      )}
      <InvestorPick value={f.investor} name={investorName} onPick={(slug, n) => { setInvestorName(n); set({ ...f, investor: slug }); }} />
      <label className="inline-flex items-center gap-2 h-10 text-sm px-1 cursor-pointer whitespace-nowrap">
        <input type="checkbox" className="h-4 w-4" checked={!!f.lead_only} onChange={(e) => set({ ...f, lead_only: e.target.checked || undefined })} />
        {f.investor ? "Only when they led" : "Lead named"}
      </label>
      {(options?.stages?.length ?? 0) > 0 && (
        <div className="flex flex-wrap gap-1.5 w-full" role="group" aria-label="Stages">
          {options!.stages.map((s) => {
            const on = f.stage?.includes(s.value);
            return (
              <button key={s.value} type="button" aria-pressed={!!on} onClick={() => toggleStage(s.value)}
                className={`h-10 px-3 rounded-full border text-sm ${on ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted"}`}>
                {s.value}
              </button>
            );
          })}
        </div>
      )}
      </>}
    </>
  );
}

export function ExplorerFilters({ f, set, investorName, setInvestorName, pulse }: {
  f: Filters; set: (f: Filters) => void; investorName: string | null; setInvestorName: (n: string | null) => void; pulse?: boolean;
}) {
  const { data: options } = useQuery({ queryKey: ["market-filter-options"], queryFn: explorer.options, staleTime: 30 * 60_000 });
  const [open, setOpen] = useState(false);
  const hidden = filterCount({ stage: f.stage, instrument: f.instrument, investor: f.investor, lead_only: f.lead_only });
  const [more, setMore] = useState(false);
  const n = filterCount({ ...f, q: undefined, exits: undefined, ...(pulse ? { from: undefined, to: undefined } : {}) });
  return (
    <div className="space-y-3" data-gee="explorer-filters">
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={f.q ?? ""} onChange={(q) => set({ ...f, q: q || undefined })} />
        <Button variant="outline" className="h-10 md:hidden gap-2" onClick={() => setOpen(true)} data-testid="filters-open">
          <Filter className="h-4 w-4" /> Filters{n ? ` (${n})` : ""}
        </Button>
        {!pulse && <select className={SELECT} value={f.sort ?? "date"} onChange={(e) => set({ ...f, sort: e.target.value === "amount" ? "amount" : undefined })} aria-label="Sort">
          <option value="date">Newest first</option><option value="amount">Largest first</option>
        </select>}
        <Button variant="outline" className="hidden h-10 gap-2 md:inline-flex" aria-expanded={more} aria-controls="more-filters" onClick={() => setMore(!more)} data-testid="filters-more">
          <Filter className="h-4 w-4" /> {more ? "Fewer filters" : "More filters"}{hidden ? ` (${hidden} on)` : ""}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!pulse && <ExitsSwitch value={f.exits ?? "include"} onChange={(v) => set({ ...f, exits: v })} />}
        <div className="hidden md:contents">
          <Controls part="main" f={f} set={set} options={options} investorName={investorName} setInvestorName={setInvestorName} pulse={pulse} />
        </div>
        {filterCount(f) > 0 && <Button variant="ghost" className="h-10" onClick={() => { setInvestorName(null); set({}); }}>Clear all</Button>}
      </div>
      <div id="more-filters" className={more ? "hidden md:flex flex-wrap items-center gap-2" : "hidden"}>
        {more && <Controls part="more" f={f} set={set} options={options} investorName={investorName} setInvestorName={setInvestorName} pulse={pulse} />}
      </div>
      <ResponsiveModal open={open} onOpenChange={setOpen} title="Filters"
        footer={<Button className="w-full h-11" onClick={() => setOpen(false)}>{pulse ? "Show the market" : "Show rounds"}</Button>}>
        <div className="flex flex-col gap-3 pb-2 [&>select]:w-full">
          <Controls f={f} set={set} options={options} investorName={investorName} setInvestorName={setInvestorName} pulse={pulse} />
        </div>
      </ResponsiveModal>
    </div>
  );
}
