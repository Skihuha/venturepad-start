// ── Tool intro strip + "What's next" ─────────────────────────────────────────
// Rendered by AppLayout around every founder tool page (lib/tools.ts), so all
// tools open the same way: what it does, what it uses from your package and a
// labelled sample. The first-visit tips moved into Ask MyGee (GGuidePanel), and
// "Ask MyGee about this" (GeePointer) explains any part of the tool on request.
import { useEffect, useState } from "react";
import { trackEvent } from "@/lib/funnel";
import { Link } from "react-router-dom";
import { ArrowRight, Eye, ThumbsUp, ThumbsDown } from "@/components/icons";
import { supabase } from "@/lib/supabase";
import CreditCostBadge from "@/components/credits/CreditCostBadge";
import type { ToolInfo } from "@/lib/tools";
import { GContextualHelp } from "@/components/g/GContextualHelp";

export function ToolIntro({ tool }: { tool: ToolInfo }) {
  useEffect(() => { trackEvent("tool_open", { tool: tool.slug }); }, [tool.slug]);
  return (
    <div className="mb-4 space-y-2" data-testid="tool-intro">
      {/* MyGee: one opening line on first visits, and the Ask MyGee button. */}
      <GContextualHelp slug={tool.slug} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="min-w-0 flex-1 basis-full sm:basis-auto">{tool.oneLine}</span>
        {tool.sample && (
          <Link to={`/tools/${tool.slug}#sample`} className="inline-flex items-center gap-1 font-semibold text-primary hover:underline min-h-[32px]">
            <Eye className="h-3.5 w-3.5" /> See a sample
          </Link>
        )}
      </div>
      {tool.feature && <CreditCostBadge feature={tool.feature} />}
    </div>
  );
}

/** "Was this useful?": one tap, optional note. Stored in tool_feedback. */
function WasThisUseful({ tool }: { tool: ToolInfo }) {
  const key = `vp-feedback:${tool.slug}`;
  const [state, setState] = useState<"ask" | "comment" | "done">(() => (localStorage.getItem(key) ? "done" : "ask"));
  const [useful, setUseful] = useState<boolean | null>(null);
  const [comment, setComment] = useState("");
  const send = async (u: boolean, c?: string) => {
    localStorage.setItem(key, "1");
    setState("done");
    await supabase.from("tool_feedback" as never).insert({ tool: tool.slug, useful: u, comment: c?.trim() || null, path: window.location.pathname } as never);
  };
  if (state === "done") return <p className="text-xs text-muted-foreground mb-3">Thanks for telling us.</p>;
  if (state === "comment") return (
    <form className="mb-3 flex flex-col sm:flex-row gap-2" onSubmit={(e) => { e.preventDefault(); void send(!!useful, comment); }}>
      <input value={comment} onChange={(e) => setComment(e.target.value.slice(0, 1000))} autoFocus
        placeholder={useful ? "What helped most? (optional)" : "What was missing? (optional)"}
        className="flex-1 h-11 px-3 rounded-[8px] border border-border bg-background text-sm" />
      <button type="submit" className="h-11 px-4 rounded-[8px] bg-primary text-primary-foreground text-sm font-semibold">Send</button>
    </form>
  );
  return (
    <div className="mb-3 flex items-center gap-2 flex-wrap" data-testid="was-this-useful">
      <span className="text-sm">Was this useful?</span>
      {[true, false].map((u) => (
        <button key={String(u)} type="button" onClick={() => { setUseful(u); setState("comment"); }}
          className="h-10 px-3 rounded-[8px] border border-border text-sm font-semibold hover:border-primary/50 inline-flex items-center gap-1.5">
          {u ? <ThumbsUp className="h-4 w-4" /> : <ThumbsDown className="h-4 w-4" />} {u ? "Yes" : "Not really"}
        </button>
      ))}
    </div>
  );
}

export function WhatsNext({ tool }: { tool: ToolInfo }) {
  if (!tool.next.length) return null;
  return (
    <nav aria-label="What's next" className="mt-8 rounded-[10px] border border-border bg-card/60 p-4" data-testid="whats-next">
      <WasThisUseful tool={tool} />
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
