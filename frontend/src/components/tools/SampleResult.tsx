// ── A tool's sample result, always marked as made up ─────────────────────────
// Used where someone decides before they've seen a result of their own.
import { Link } from "react-router-dom";
import { ArrowRight, Eye } from "@/components/icons";
import { toolBySlug, type ToolSlug } from "@/lib/tools";

export function SampleResult({ slug }: { slug: ToolSlug }) {
  const tool = toolBySlug(slug);
  if (!tool?.sample) return null;
  return (
    <section className="rounded-2xl border-2 border-dashed border-accent/40 p-5 space-y-3" data-testid={`sample-${slug}`}>
      <p className="inline-flex items-center gap-1.5 rounded-full bg-accent/15 px-2.5 py-1 text-xs font-black uppercase tracking-wide text-accent">
        <Eye className="h-3.5 w-3.5" /> Made-up example
      </p>
      <h2 className="text-xl font-bold">What you get back: {tool.name}</h2>
      {tool.sample.blocks.map((b) => (
        <div key={b.heading} className="space-y-1">
          <h3 className="font-semibold text-sm">{b.heading}</h3>
          {b.lines.map((l) => <p key={l} className="text-sm text-muted-foreground leading-relaxed">{l}</p>)}
        </div>
      ))}
      <Link to={`/tools/${slug}`} className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-accent">More about {tool.name} <ArrowRight className="h-4 w-4" /></Link>
    </section>
  );
}
