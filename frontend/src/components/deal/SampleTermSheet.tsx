// ── Sample term sheet tour: a short, typical seed term sheet; tap any clause ──
import { useState } from "react";
import { BookOpen, X, AlertTriangle, CheckCircle2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { DealTerms } from "@/lib/deal-math";
import { EXPLAIN, exampleMoney } from "@/lib/deal-explain";

/** An illustrative example, not a template to sign. Amounts in USD. */
const CLAUSES: Array<{ k: keyof DealTerms; heading: string; text: string; flag?: "good" | "watch" }> = [
  { k: "instrument", heading: "Securities", text: "Series Seed Preferred Shares." },
  { k: "amount", heading: "Amount", text: "US$500,000, from Example Ventures (lead) and angels." },
  { k: "pre_money", heading: "Pre-money valuation", text: "US$2,000,000 on a fully diluted basis, including the option pool below." },
  { k: "option_pool_pct", heading: "Option pool", text: "10% of the post-money, created before the investment.", flag: "watch" },
  { k: "liq_pref_multiple", heading: "Liquidation preference", text: "1× the original purchase price, non-participating.", flag: "good" },
  { k: "anti_dilution", heading: "Anti-dilution", text: "Broad-based weighted average.", flag: "good" },
  { k: "board_investor", heading: "Board", text: "Three seats: two appointed by the founders, one by the lead investor." },
  { k: "protective_provisions", heading: "Protective provisions", text: "Investor consent needed to sell the company, issue shares senior to the Seed shares, or change the rights of the Seed shares." },
  { k: "pro_rata", heading: "Pro-rata rights", text: "Major investors may take part in future rounds to keep their percentage." },
  { k: "vesting_months", heading: "Founder vesting", text: "48 months with a 12-month cliff; 12 months' credit for time already served." },
  { k: "drag_along", heading: "Drag-along", text: "If the board and a majority of preferred and common holders approve a sale, all shareholders sell." },
  { k: "no_shop_days", heading: "No-shop", text: "45 days from signing this term sheet.", flag: "watch" },
  { k: "governing_law", heading: "Governing law", text: "Laws of Kenya." },
];

export function SampleTermSheet() {
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState<keyof DealTerms | null>(null);
  if (!open) {
    return (
      <Card className="p-4 flex flex-wrap items-center gap-3">
        <BookOpen className="h-5 w-5 text-primary" />
        <div className="flex-1"><p className="text-sm font-semibold">Never seen a term sheet?</p><p className="text-xs text-muted-foreground">Take the 2-minute tour: a typical seed term sheet — tap any line to see what it means.</p></div>
        <Button size="sm" variant="outline" onClick={() => setOpen(true)} data-testid="tour-open">Take the tour</Button>
      </Card>
    );
  }
  const ex = sel ? EXPLAIN[sel] : null;
  return (
    <Card className="p-4 space-y-3" data-testid="tour">
      <div className="flex items-center gap-2">
        <BookOpen className="h-5 w-5 text-primary" />
        <h3 className="flex-1 font-semibold">A typical seed term sheet</h3>
        <Button size="icon" variant="ghost" aria-label="Close tour" onClick={() => setOpen(false)}><X className="h-4 w-4" /></Button>
      </div>
      <p className="text-xs text-muted-foreground">An illustration, not a template to sign. <CheckCircle2 className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle text-emerald-600" />founder-friendly · <AlertTriangle className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle text-amber-600" />worth a closer look.</p>
      <div className="grid md:grid-cols-[1fr_280px] gap-4">
        <ol className="rounded-lg border bg-secondary/20 divide-y font-serif text-sm">
          {CLAUSES.map((c) => (
            <li key={c.k}>
              <button type="button" onClick={() => setSel(c.k)} data-testid={`tour-${c.k}`}
                className={cn("w-full text-left px-3 py-2 hover:bg-primary/5", sel === c.k && "bg-primary/10")}>
                <b>{c.heading}{c.flag === "good" ? <CheckCircle2 aria-label="founder-friendly" className="inline-block h-3.5 w-3.5 ml-1 -mt-0.5 align-middle text-emerald-600" /> : c.flag === "watch" ? <AlertTriangle aria-label="worth a closer look" className="inline-block h-3.5 w-3.5 ml-1 -mt-0.5 align-middle text-amber-600" /> : null}.</b> {c.text}
              </button>
            </li>
          ))}
        </ol>
        <div className="rounded-lg border p-3 text-sm space-y-2 md:sticky md:top-20 self-start" data-testid="tour-explain">
          {ex ? (
            <>
              <p className="font-semibold">{CLAUSES.find((c) => c.k === sel)?.heading}</p>
              <p>{ex.plain}</p>
              <p className="text-xs"><b>Example:</b> {ex.example((usd) => exampleMoney(usd, "USD"))}</p>
              {ex.watch && <p className="text-xs text-amber-700 dark:text-amber-400"><b>Watch out:</b> {ex.watch}</p>}
            </>
          ) : <p className="text-muted-foreground">Tap a line on the left.</p>}
        </div>
      </div>
    </Card>
  );
}
