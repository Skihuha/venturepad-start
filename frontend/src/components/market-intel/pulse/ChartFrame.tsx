// ── Market › Pulse: one frame for every chart ────────────────────────────────
// The title as a question, one sentence written from the numbers, n, "How we count",
// "Show as table" (screen readers, copying, and the light palette's relief rule), and
// "Report an error". Charts animate once in about 600 ms; with reduced motion they don't.
import { useState, type ReactNode } from "react";
import { useReducedMotion } from "framer-motion";
import { Card } from "@/components/ui/card";
import { ReportError } from "@/components/market-intel/ReportError";
import { BARS } from "@/lib/market-pulse";

export const DRAW_MS = 600;
/** Recharts animation props: on, 600 ms, unless the person asked for less motion. */
export function useDraw() {
  const reduce = useReducedMotion();
  return { isAnimationActive: !reduce, animationDuration: DRAW_MS, animationEasing: "ease-out" as const };
}

export interface TableView { head: string[]; rows: (string | number)[][] }

export function ChartFrame({ id, question, takeaway, n, how, table, children, testId }: {
  id: string; question: string; takeaway?: string | null; n: number; how: string; table: TableView; children: ReactNode; testId?: string;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Card className="p-4 space-y-3 min-w-0 pulse-viz" data-testid={testId ?? `pulse-${id}`} data-gee={`pulse-${id}`}>
      <div className="space-y-1">
        <h3 className="font-semibold leading-snug">{question}</h3>
        {takeaway && <p className="text-sm text-muted-foreground">{takeaway}</p>}
        <p className="text-xs text-muted-foreground">
          n = {n.toLocaleString()} {n === 1 ? "round" : "rounds"}
          {n < BARS.few && <span className="ml-1 font-medium text-foreground">· few rounds — read with care</span>}
        </p>
      </div>
      {asTable ? <DataTable table={table} /> : children}
      <div className="flex flex-wrap items-center gap-x-1 -mx-2">
        <button type="button" className="min-h-10 px-2 text-xs font-medium text-primary hover:underline" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)}>
          {asTable ? "Show as chart" : "Show as table"}
        </button>
        <details className="text-xs group">
          <summary className="min-h-10 px-2 inline-flex items-center cursor-pointer text-muted-foreground hover:text-foreground list-none">How we count</summary>
          <p className="px-2 pb-2 text-muted-foreground max-w-prose">{how}</p>
        </details>
        <ReportError kind="pattern" id={`pulse:${id}`} label={question} compact />
      </div>
    </Card>
  );
}

function DataTable({ table }: { table: TableView }) {
  return (
    <div className="max-h-72 overflow-auto rounded border">
      <table className="w-full text-xs">
        <thead className="bg-muted/60 sticky top-0">
          <tr>{table.head.map((h) => <th key={h} scope="col" className="text-left font-medium px-2 py-1.5">{h}</th>)}</tr>
        </thead>
        <tbody>
          {table.rows.map((r, i) => (
            <tr key={i} className="border-t">
              {r.map((c, j) => <td key={j} className={`px-2 py-1.5 ${typeof c === "number" ? "tabular-nums" : ""}`}>{typeof c === "number" ? c.toLocaleString() : c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
