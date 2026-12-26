// ── Tool preview (public) ────────────────────────────────────────────────────
// What a signed-out visitor sees when they tap a tool on the homepage, instead
// of the sign-in wall: what you get, a clearly labelled sample, what it costs,
// and one button to start. Signed-in founders go straight to the tool.
import { useEffect } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, Gift, Eye } from "@/components/icons";
import { VenturePrepLogo } from "@/components/ui/VenturePrepLogo";
import { useAuthStore } from "@/stores/auth-store";
import { toolBySlug, TOOLS } from "@/lib/tools";
import { trackEvent } from "@/lib/funnel";

/** Tools whose content anyone can read already. */
const OPEN_NOW: Record<string, { to: string; label: string; line: string }> = {
  funding: { to: "/funding-calls", label: "See the calls open now", line: "Every open call is public, with its closing date and a link to the funder's own page. With an account you also get calls matched to your profile and reminders before they close." },
  market: { to: "/africa-funding", label: "See African funding data", line: "Recent rounds, totals and median round sizes are public. With an account you can filter every round by country, sector and stage, and see who led and who invests together." },
  events: { to: "/events", label: "See upcoming events", line: "Demo days, pitch nights and founder meetups across Africa and online, soonest first. Anyone can read the list; with an account you can add an event to your calendar." },
};

export default function ToolPreviewPage() {
  const { slug } = useParams();
  const tool = toolBySlug(slug);
  const user = useAuthStore((s) => s.user);

  useEffect(() => {
    if (tool?.sample) trackEvent("sample_viewed", { tool: tool.slug });
  }, [tool]);

  if (!slug) return <ToolsIndex />;
  if (!tool) return <Navigate to="/tools" replace />;
  if (user?.role === "founder") return <Navigate to={tool.href} replace />;

  const start = tool.slug === "founder-dna" ? "/agent0" : `/login?signup=1&next=${encodeURIComponent(tool.href)}`;
  const others = TOOLS.filter((t) => t.slug !== tool.slug && t.sample).slice(0, 3);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="h-16 px-4 md:px-6 flex items-center justify-between border-b border-border/40 max-w-4xl mx-auto">
        <Link to="/" aria-label="VenturePrep home" className="flex items-center min-h-[44px]"><VenturePrepLogo size="sm" /></Link>
        <Link to="/login" className="min-h-[40px] inline-flex items-center px-3 text-sm font-semibold text-muted-foreground hover:text-foreground">Log in</Link>
      </header>

      <main id="main" tabIndex={-1} className="outline-none max-w-3xl mx-auto px-4 md:px-6 py-8 pb-32 space-y-8" data-testid="tool-preview">
        <Link to="/tools" className="inline-flex items-center gap-1 min-h-[40px] text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> All tools
        </Link>
        <div className="space-y-3">
          <h1 className="text-3xl md:text-4xl font-semibold tracking-tight">{tool.name}</h1>
          <p className="text-lg text-muted-foreground">{tool.oneLine}</p>
          <p className="inline-flex items-center gap-2 rounded-full border border-border/60 px-3 py-1 text-sm font-semibold">
            {tool.costText === "Free" ? <span className="text-emerald-500">Free</span> : <>{tool.costText}</>}
          </p>
        </div>

        <section>
          <h2 className="font-semibold mb-3">What you get</h2>
          <ul className="space-y-2">
            {tool.whatYouGet.map((w) => (
              <li key={w} className="flex items-start gap-2"><Check className="h-5 w-5 text-accent shrink-0 mt-0.5" /> {w}</li>
            ))}
          </ul>
        </section>

        {OPEN_NOW[tool.slug] && (
          <section className="space-y-2">
            <h2 className="font-semibold">Open to everyone</h2>
            <p>{OPEN_NOW[tool.slug].line}</p>
            <Link to={OPEN_NOW[tool.slug].to} className="inline-flex min-h-[40px] items-center gap-1 font-semibold text-accent">{OPEN_NOW[tool.slug].label} <ArrowRight className="h-4 w-4" /></Link>
          </section>
        )}

        <section>
          <h2 className="font-semibold mb-3">Good to know</h2>
          <ul className="list-disc pl-5 space-y-2">{tool.hints.map((h) => <li key={h}>{h}</li>)}</ul>
        </section>

        {tool.sample && (
          <section id="sample" className="scroll-mt-20 rounded-lg border-2 border-dashed border-accent/40 p-5 space-y-4" data-testid="tool-sample">
            <p className="inline-flex items-center gap-1.5 rounded-full bg-accent/15 px-2.5 py-1 text-xs font-semibold text-accent">
              <Eye className="h-3.5 w-3.5" /> Sample
            </p>
            <h2 className="font-semibold">{tool.sample.title}</h2>
            {tool.sample.blocks.map((b) => (
              <div key={b.heading} className="space-y-1">
                <p className="font-semibold text-sm">{b.heading}</p>
                {b.lines.map((l) => <p key={l} className="text-sm text-muted-foreground leading-relaxed">{l}</p>)}
              </div>
            ))}
            <p className="text-xs text-muted-foreground">This is a made-up example to show the format. Your result is built from your own answers and documents.</p>
          </section>
        )}

        {tool.costText !== "Free" && (
          <p className="flex items-start gap-2 rounded-lg border border-accent/30 bg-accent/10 p-4 text-sm">
            <Gift className="h-5 w-5 text-accent shrink-0" />
            MyGee's gift to you when you join: 2 deck reviews, 2 pitch practices and 2 investor profiles, yours until you use them.
          </p>
        )}

        {others.length > 0 && (
          <section>
            <h2 className="font-semibold mb-3">Other tools</h2>
            <div className="grid gap-2 sm:grid-cols-3">
              {others.map((o) => (
                <Link key={o.slug} to={`/tools/${o.slug}`} className="rounded-lg border border-border/60 p-3 min-h-[44px] hover:border-accent/50">
                  <span className="font-semibold text-sm">{o.name}</span>
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border/60 bg-background/95 backdrop-blur px-4 py-3" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
        <div className="max-w-3xl mx-auto flex items-center gap-3">
          <p className="hidden sm:block flex-1 text-sm text-muted-foreground">{tool.slug === "founder-dna" ? "No account needed to start." : "Free account, and my gift to start: 2 deck reviews and 2 pitch practices."}</p>
          <Link to={start} data-testid="tool-preview-start"
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-lg font-semibold text-black bg-accent hover:bg-accent/90">
            {tool.slug === "founder-dna" ? "Start Founder DNA" : `Start ${tool.name}`} <ArrowRight className="h-5 w-5" />
          </Link>
        </div>
      </div>
    </div>
  );
}

// ── All tools (/tools, and /guide redirects here) ─────────────────────────────
function ToolsIndex() {
  const user = useAuthStore((s) => s.user);
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="h-16 px-4 md:px-6 flex items-center justify-between border-b border-border/40 max-w-4xl mx-auto">
        <Link to={user ? "/dashboard" : "/"} aria-label="VenturePrep home" className="flex items-center min-h-[44px]"><VenturePrepLogo size="sm" /></Link>
        {!user && <Link to="/login" className="min-h-[40px] inline-flex items-center px-3 text-sm font-semibold text-muted-foreground hover:text-foreground">Log in</Link>}
      </header>
      <main id="main" tabIndex={-1} className="outline-none max-w-3xl mx-auto px-4 md:px-6 py-8 pb-32 space-y-6" data-testid="tools-index">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Every tool, in one place</h1>
          <p className="text-muted-foreground mt-1">What each one does, what it costs, and a sample where there is one. Not sure? Start with Founder DNA: it's free and shapes the rest.</p>
        </div>
        <ul className="space-y-3">
          {TOOLS.map((t) => (
            <li key={t.slug}>
              <Link to={user?.role === "founder" ? t.href : `/tools/${t.slug}`}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 rounded-lg border border-border p-4 hover:border-accent/50 min-h-[64px]">
                <span className="min-w-0">
                  <span className="block font-semibold">{t.name}</span>
                  <span className="block text-sm text-muted-foreground">{t.oneLine}</span>
                </span>
                <span className="text-xs font-semibold shrink-0 text-accent sm:text-foreground sm:text-right">{t.costText}<ArrowRight className="h-4 w-4 inline ml-1" /></span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
