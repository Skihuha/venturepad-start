// ── ConnectionList: every connection, first N shown, the rest one tap away ───
// The data is never capped; this only decides how much is on screen at once.
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Search } from "@/components/icons";

export interface ConnectionItem {
  key: string;
  href: string;
  name: string;
  meta?: ReactNode;      // right-hand detail (e.g. "4 startups together")
  sub?: ReactNode;       // second line (type, evidence label…)
  dot?: string;          // CSS colour of the type dot
  title?: string;        // full text on hover (e.g. every shared startup)
}

export function ConnectionList({ items, initial = 10, empty, searchable = true }: {
  items: ConnectionItem[]; initial?: number; empty: string; searchable?: boolean;
}) {
  const [all, setAll] = useState(false);
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? items.filter((i) => i.name.toLowerCase().includes(s)) : items;
  }, [items, q]);
  const shown = all || q ? filtered : filtered.slice(0, initial);

  if (!items.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <div className="space-y-2">
      {searchable && items.length > initial && (
        <label className="flex items-center gap-2 rounded-md border px-2 py-1.5 text-sm focus-within:ring-2 focus-within:ring-ring">
          <Search className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Filter ${items.length}…`}
            className="w-full bg-transparent outline-none placeholder:text-muted-foreground" aria-label="Filter list" />
        </label>
      )}
      <ul className="divide-y">
        {shown.map((i) => (
          <li key={i.key}>
            <Link to={i.href} title={i.title} className="flex items-center gap-3 py-2 -mx-2 px-2 rounded-md hover:bg-muted/60">
              {i.dot && <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: i.dot }} aria-hidden />}
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium truncate">{i.name}</span>
                {i.sub && <span className="block text-xs text-muted-foreground line-clamp-2">{i.sub}</span>}
              </span>
              {i.meta && <span className="shrink-0 text-xs text-muted-foreground text-right">{i.meta}</span>}
            </Link>
          </li>
        ))}
      </ul>
      {!q && filtered.length > initial && (
        <button type="button" onClick={() => setAll((v) => !v)} className="text-sm font-semibold text-primary hover:underline">
          {all ? "Show fewer" : `Show all ${filtered.length}`}
        </button>
      )}
      {q && !filtered.length && <p className="text-sm text-muted-foreground">No match for “{q}”.</p>}
    </div>
  );
}

export const TYPE_DOT = {
  investor: "hsl(var(--info))",
  angel: "hsl(var(--warning))",
  company: "hsl(var(--success))",
};
