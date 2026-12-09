// ── Tool intro strip + first-visit hints + "What's next" ─────────────────────
// Rendered by AppLayout around every founder tool page (lib/tools.ts), so all
// tools open the same way: what it does, what it uses from your package, a
// labelled sample, and 2–3 tips the first time (dismissable).
import { useEffect, useState } from "react";
import { trackEvent } from "@/lib/funnel";
import { Link } from "react-router-dom";
import { Info, X, ArrowRight, Eye } from "@/components/icons";
import CreditCostBadge from "@/components/credits/CreditCostBadge";
import type { ToolInfo } from "@/lib/tools";

const HINT_PREFIX = "vp-hint-done:";

function hintSeen(slug: string) {
  try { return localStorage.getItem(HINT_PREFIX + slug) === "1"; } catch { return true; }
}

export function ToolIntro({ tool }: { tool: ToolInfo }) {
  const [showHints, setShowHints] = useState(() => !hintSeen(tool.slug));
  useEffect(() => { trackEvent("tool_open", { tool: tool.slug }); }, [tool.slug]);
  const dismiss = () => {
    try { localStorage.setItem(HINT_PREFIX + tool.slug, "1"); } catch { /* ignore */ }
    setShowHints(false);
  };
  return (
    <div className="mb-4 space-y-2" data-testid="tool-intro">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="min-w-0 flex-1 basis-full sm:basis-auto">{tool.oneLine}</span>
        {tool.sample && (
          <Link to={`/tools/${tool.slug}#sample`} className="inline-flex items-center gap-1 font-semibold text-primary hover:underline min-h-[32px]">
            <Eye className="h-3.5 w-3.5" /> See a sample
          </Link>
        )}
        {!showHints && tool.hints.length > 0 && (
          <button type="button" onClick={() => setShowHints(true)} className="inline-flex items-center gap-1 hover:text-foreground min-h-[32px]">
            <Info className="h-3.5 w-3.5" /> Tips
          </button>
        )}
      </div>
      {tool.feature && <CreditCostBadge feature={tool.feature} />}
      {showHints && tool.hints.length > 0 && (
        <div className="relative rounded-[10px] border border-primary/25 bg-primary/5 p-3 pr-10 text-sm" data-testid="tool-hints">
          <p className="font-semibold text-xs uppercase tracking-wide text-primary mb-1">First time here</p>
          <ul className="space-y-1 list-disc pl-4 text-muted-foreground">
            {tool.hints.map((h) => <li key={h}>{h}</li>)}
          </ul>
          <button type="button" onClick={dismiss} aria-label="Dismiss tips"
            className="absolute top-1.5 right-1.5 h-9 w-9 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}

export function WhatsNext({ tool }: { tool: ToolInfo }) {
  if (!tool.next.length) return null;
  return (
    <nav aria-label="What's next" className="mt-8 rounded-[10px] border border-border bg-card/60 p-4" data-testid="whats-next">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">What's next</p>
      <div className="flex flex-col sm:flex-row gap-2">
        {tool.next.map((n) => (
          <Link key={n.href} to={n.href}
            className="flex-1 flex items-center justify-between gap-2 rounded-[8px] border border-border px-3 min-h-[44px] text-sm font-semibold hover:border-primary/50 hover:bg-primary/5">
            {n.label} <ArrowRight className="h-4 w-4 text-primary shrink-0" />
          </Link>
        ))}
      </div>
    </nav>
  );
}
