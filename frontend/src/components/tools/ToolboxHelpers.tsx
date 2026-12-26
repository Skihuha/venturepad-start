import { useState, useEffect } from "react";
import { BookOpen, ChevronRight } from "@/components/icons";
import { cn } from "@/lib/utils";

// ── Persisted state hook ────────────────────────────────────────────────────
export function useStoredState<T>(key: string, defaultValue: T): [T, React.Dispatch<React.SetStateAction<T>>] {
  const storageKey = `vp_toolbox_${key}`;
  const [state, setState] = useState<T>(() => {
    try {
      const stored = localStorage.getItem(storageKey);
      return stored !== null ? JSON.parse(stored) : defaultValue;
    } catch {
      return defaultValue;
    }
  });
  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch {}
  }, [state, storageKey]);
  return [state, setState];
}

// ── Shared helpers ──────────────────────────────────────────────────────────
export const fmt = (n: number) =>
  n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(2)}M`
  : n >= 1_000   ? `$${(n / 1_000).toFixed(1)}k`
  : `$${n.toLocaleString()}`;

export const pct = (n: number) => `${n.toFixed(2)}%`;

export const CHART_COLORS = [
  "#F5C518", "#10b981", "#3b82f6", "#8b5cf6",
  "#f43f5e", "#06b6d4", "#f97316", "#84cc16",
];

// ── How-To card ─────────────────────────────────────────────────────────────
export function HowToCard({ title, items }: { title: string; items: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-lg border border-primary/20 bg-primary/5 overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-primary/10 transition-colors"
      >
        <BookOpen className="h-4 w-4 text-primary shrink-0" />
        <span className="text-sm font-semibold text-primary">{title}</span>
        <ChevronRight className={cn("h-4 w-4 text-primary ml-auto transition-transform", open && "rotate-90")} />
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-2">
          {items.map((item, i) => (
            <div key={i} className="flex gap-2.5 text-sm text-muted-foreground">
              <span className="text-primary font-semibold shrink-0">{i + 1}.</span>
              <span className="leading-relaxed">{item}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
