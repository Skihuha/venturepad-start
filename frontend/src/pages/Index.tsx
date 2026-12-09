// ── Homepage ─────────────────────────────────────────────────────────────────
// Public landing page. Everything it shows is true and, where it is a number, live:
// open funding calls and upcoming events come from the database, prices from the public
// price list. No invented users, testimonials, logos or results. Built phone-first and
// kept light: no 3D scene or chart libraries on this page.
import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Gift, Users, CalendarDays, ChevronDown, ChevronRight, Compass, FileSearch, Moon, PieChart, ShieldCheck, Sun, Target, Wallet, Menu, X, MapPin, MessageCircle, Dna } from "@/components/icons";
import { VenturePrepLogo } from "@/components/ui/VenturePrepLogo";
import { VentureChat } from "@/components/layout/VentureChat";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import { trackPerSession } from "@/lib/funnel";
import { HUMAN_LINK } from "@/lib/contact";
import { allowanceList, type Unit } from "@/lib/billing";
import { useTheme, THEME_LABELS } from "@/lib/theme";
import { WHATSAPP_CHANNEL, daysLeft, eventDay, fmtDate, loadThisWeek } from "@/lib/this-week";

// three.js is heavy: the moving network loads after the page is up.
const WovenCanvas = lazy(() => import("@/components/ui/woven-light-hero").then((m) => ({ default: m.WovenCanvas })));

// ── Theme: lib/theme (dark, light, match phone) ──────────────────────────────

// ── Content ──────────────────────────────────────────────────────────────────
/** Investors and funds in the Market Intelligence graph (5,306 when this was written). */
const INVESTORS_TRACKED = "5,000+";

const PROBLEMS = [
  { icon: Dna, problem: "I'm not sure I'm ready to raise", fix: "Founder DNA", what: "12 questions, about 6 minutes, free. See your founder type, your blind spots and what an investor will probe first.", href: "/agent0", free: true },
  { icon: FileSearch, problem: "My deck isn't getting replies", fix: "Deck Doctor", what: "Upload your PDF. Get a slide-by-slide read from an investor's point of view, with the rewrite for each weak slide.", href: "/tools/deck-doctor" },
  { icon: Target, problem: "I freeze on the hard questions", fix: "Investor Simulator", what: "Pitch to a tough AI investor who pushes on your numbers, then read exactly where you lost the room.", href: "/tools/simulator" },
  { icon: Compass, problem: "I don't know who to pitch", fix: "Investor Agent", what: `Describe your startup once. Get the funds from ${INVESTORS_TRACKED} tracked that back your sector, stage and country — and why.`, href: "/tools/investor-agent" },
  { icon: PieChart, problem: "I got a term sheet. Now what?", fix: "Deal Room", what: "Upload it. Every clause explained in plain English, what's standard, what to push back on, and your dilution.", href: "/tools/deal-room" },
  { icon: Wallet, problem: "I need money without giving up equity", fix: "Funding calls", what: "Grants, competitions and accelerators open now across Africa, closing soonest first, linked to the official page.", href: "/this-week" },
];

const STEPS = [
  { n: "1", title: "Know where you stand", body: "Start with Founder DNA. It's free and takes about six minutes. Every other tool uses it to tailor its feedback to you." },
  { n: "2", title: "Fix what investors will catch", body: "Run your deck through Deck Doctor, then practise in the Simulator until the hard questions stop surprising you." },
  { n: "3", title: "Go to the right people", body: "Let the Investor Agent shortlist the funds that fit, track them in your CRM, and use the Deal Room when the term sheet arrives." },
];

const FAQ = [
  { q: "Who is VenturePrep for?", a: "Founders in Africa getting ready to raise — from idea stage to Series A. The questions, investor data and funding calls are about the African market." },
  { q: "What does it cost?", a: "Founder DNA is free. Everything else runs on short packages paid in Kenyan shillings with M-Pesa or card — from a single day to a full month. One payment, no subscription, nothing renews by itself." },
  { q: "How is this different from asking ChatGPT?", a: "VenturePrep keeps your context — your Founder DNA, your deck, your notes — and uses it in every tool. It also works from real data: investors and their deals, open funding calls and events, which a general chatbot doesn't have." },
  { q: "Are the investors in the Simulator real people?", a: "No. Simulator investors are fictional characters. Their investing focus is modelled on the public thesis of real funds, so the questions feel like the real thing, but they never speak for any real person or firm." },
  { q: "Where does the investor data come from?", a: `Public sources: fund websites, deal announcements and news. Market tracks ${INVESTORS_TRACKED} investors, funds, DFIs and banks with their sectors, countries and recent deals. Always confirm details on the fund's own site before you reach out.` },
  { q: "Is my data private?", a: "Yes. Your decks, notes and answers are yours. They're never shared with investors or anyone else unless you choose to share them, for example through a data room link." },
  { q: "Do you work with accelerators and programmes?", a: "Yes. Programmes get a cohort portal: invite founders with single-use links and see their progress. See the accelerators section above, or message us on WhatsApp." },
];

// ── Live data ────────────────────────────────────────────────────────────────
interface PriceRow { id: string; name: string; tagline: string | null; price_kes: number; hours: number; allowances: Partial<Record<Unit, number>> }
async function loadPrices(): Promise<PriceRow[]> {
  const { data } = await supabase.from("billing_products").select("id, name, tagline, price_kes, hours, allowances")
    .eq("active", true).eq("public", true).order("sort");
  return (data ?? []) as PriceRow[];
}
/** Open funding calls still accepting applications. */
/** Live counts from public_stats() (investors, Founder DNA reports, open calls). */
interface PublicStats { investors: number; dna_reports: number; open_calls: number }
async function loadStats(): Promise<PublicStats | null> {
  const { data, error } = await supabase.rpc("public_stats" as any);
  return error || !data ? null : (data as PublicStats);
}
async function countOpenCalls(): Promise<number | null> {
  const today = new Date().toISOString().slice(0, 10);
  const { count, error } = await supabase.from("opportunities").select("id", { count: "exact", head: true })
    .eq("status", "open").or(`deadline.gte.${today},and(deadline.is.null,is_rolling.is.true)`);
  return error ? null : count;
}
const duration = (h: number) => (h <= 24 ? "24 hours" : h % 168 === 0 && h < 720 ? `${h / 168} week${h / 168 > 1 ? "s" : ""}` : `${Math.round(h / 24)} days`);
const kes = (n: number) => `KES ${n.toLocaleString("en-KE")}`;

// ── Small pieces ─────────────────────────────────────────────────────────────
function SectionHead({ kicker, title, sub }: { kicker: string; title: string; sub?: string }) {
  return (
    <div className="space-y-3 mb-8 md:mb-12">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-accent">{kicker}</p>
      <h2 className="text-3xl md:text-5xl font-extrabold tracking-tight leading-[1.1]">{title}</h2>
      {sub && <p className="text-muted-foreground md:text-lg max-w-2xl">{sub}</p>}
    </div>
  );
}

function FaqItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border border-border/60 rounded-xl bg-card/40">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="w-full min-h-[56px] flex items-center justify-between gap-4 px-5 py-4 text-left">
        <span className="font-semibold">{q}</span>
        <ChevronDown className={cn("h-5 w-5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180 text-accent")} />
      </button>
      {open && <p className="px-5 pb-5 -mt-1 text-[15px] leading-relaxed text-muted-foreground">{a}</p>}
    </div>
  );
}

const CTA_PRIMARY = "inline-flex items-center justify-center gap-2 min-h-[52px] px-7 rounded-xl font-black text-base text-black bg-accent hover:bg-accent/90 active:scale-[0.98] transition";
const CTA_SECONDARY = "inline-flex items-center justify-center gap-2 min-h-[52px] px-7 rounded-xl font-bold text-base border-2 border-border/70 bg-background/60 hover:bg-secondary/60 transition";

// ══════════════════════════════════════════════════════════════════════════════
export default function Index() {
  const { theme: themePref, resolved: theme, toggle } = useTheme();
  const [scrolled, setScrolled] = useState(false);
  const [pastHero, setPastHero] = useState(false);
  const [menu, setMenu] = useState(false);
  const week = useQuery({ queryKey: ["this-week"], queryFn: loadThisWeek, staleTime: 5 * 60_000 });
  const openCalls = useQuery({ queryKey: ["open-calls-count"], queryFn: countOpenCalls, staleTime: 5 * 60_000 });
  const prices = useQuery({ queryKey: ["public-prices"], queryFn: loadPrices, staleTime: 30 * 60_000 });
  const stats = useQuery({ queryKey: ["public-stats"], queryFn: loadStats, staleTime: 10 * 60_000 });
  const [allTools, setAllTools] = useState(false);
  const [allFaq, setAllFaq] = useState(false);
  // The 3D network only on larger screens with data to spare (saves ~127 KB on phones).
  const [richHero] = useState(() => typeof window !== "undefined"
    && window.matchMedia?.("(min-width: 768px)").matches
    && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    && !(navigator as any).connection?.saveData);

  useEffect(() => { trackPerSession("home", "home_visit"); }, []);

  useEffect(() => {
    const on = () => { setScrolled(window.scrollY > 12); setPastHero(window.scrollY > 640); };
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  const opps = week.data?.opps ?? [];
  const events = week.data?.events ?? [];
  const nav = [
    { label: "What it does", href: "#tools" },
    { label: "This week", href: "#this-week" },
    { label: "Pricing", href: "#pricing" },
    { label: "Questions", href: "#faq" },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground overflow-x-hidden">
      {/* ── Nav ─────────────────────────────────────────────────────────────── */}
      <header className={cn("fixed inset-x-0 top-0 z-50 transition-colors", scrolled || menu ? "bg-background/95 backdrop-blur border-b border-border/50" : "bg-transparent")}>
        <div className="max-w-6xl mx-auto h-16 px-4 md:px-6 flex items-center justify-between gap-3">
          <Link to="/" aria-label="VenturePrep home" className="flex items-center min-h-[44px]"><VenturePrepLogo size="md" /></Link>
          <nav className="hidden md:flex items-center gap-3 text-sm font-semibold text-muted-foreground" aria-label="Sections">
            {nav.map((n) => <a key={n.href} href={n.href} className="inline-flex items-center min-h-[40px] px-2 hover:text-foreground transition-colors">{n.label}</a>)}
          </nav>
          <div className="flex items-center gap-2">
            <button type="button" onClick={toggle} aria-label={`Theme: ${THEME_LABELS[themePref]}`} className="hidden sm:flex h-10 w-10 items-center justify-center rounded-lg border border-border/60 text-muted-foreground hover:text-foreground">
              {theme === "light" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <Link to="/login" className="hidden sm:inline-flex items-center min-h-[40px] px-4 rounded-lg text-sm font-bold text-muted-foreground hover:text-foreground">Log in</Link>
            <Link to="/login?signup=1" className="inline-flex items-center min-h-[40px] px-4 rounded-lg text-sm font-black text-black bg-accent hover:bg-accent/90" data-testid="nav-signup">Sign up free</Link>
            <button type="button" onClick={() => setMenu((m) => !m)} aria-label="Menu" aria-expanded={menu} className="md:hidden flex h-10 w-10 items-center justify-center rounded-lg border border-border/60" data-testid="home-menu">
              {menu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
        {menu && (
          <div className="md:hidden border-t border-border/50 px-4 pb-4 pt-2 grid gap-1">
            {nav.map((n) => <a key={n.href} href={n.href} onClick={() => setMenu(false)} className="flex items-center min-h-[48px] px-2 font-semibold">{n.label}</a>)}
            <Link to="/login" className="flex items-center min-h-[48px] px-2 font-semibold">Log in</Link>
            <button type="button" onClick={toggle} className="flex items-center gap-2 min-h-[48px] px-2 font-semibold text-muted-foreground">
              {theme === "light" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />} Theme: {THEME_LABELS[themePref]}
            </button>
          </div>
        )}
      </header>

      {/* ── Hero ────────────────────────────────────────────────────────────── */}
      <section className="relative pt-28 pb-16 md:pt-40 md:pb-24 px-4 md:px-6 overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-0"
          style={{ background: "radial-gradient(60% 50% at 50% 0%, hsl(var(--accent) / 0.16), transparent 70%), radial-gradient(40% 40% at 85% 30%, hsl(var(--primary) / 0.12), transparent 70%)" }} />
        {/* The moving network: drifts, and pushes away from the mouse or a finger. */}
        {richHero && (
          <Suspense fallback={null}>
            <WovenCanvas key={theme} dark={theme === "dark"} className="pointer-events-none absolute inset-0 z-0 opacity-45 md:opacity-70" />
          </Suspense>
        )}
        <div className="relative max-w-4xl mx-auto text-center">
          <p className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-card/50 px-3 py-1.5 text-xs font-semibold text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-accent" /> Built for founders raising in Africa
          </p>
          <h1 className="mt-6 text-[2.5rem] leading-[1.05] sm:text-6xl md:text-7xl font-extrabold tracking-tight">
            Walk into the investor meeting <span className="text-accent">already prepared.</span>
          </h1>
          <p className="mt-6 text-base sm:text-lg md:text-xl text-muted-foreground max-w-2xl mx-auto leading-relaxed">
            Find out what investors will question, fix your deck, practise the hard questions, and pitch the funds that actually back startups like yours.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row justify-center gap-3">
            <Link to="/agent0" className={CTA_PRIMARY} data-testid="hero-dna">Take the free Founder DNA test <ArrowRight className="h-5 w-5" /></Link>
            <a href="#tools" className={CTA_SECONDARY}>See what it does</a>
          </div>
          <p className="mt-3 text-sm text-muted-foreground">About 6 minutes. No account needed to start.</p>
          <p className="mt-4 inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-3 py-1.5 text-sm font-semibold" data-testid="hero-gift">
            <Gift className="h-4 w-4 text-accent shrink-0" /> Your first deck review and investor meeting are free too.
          </p>

          <dl className="mt-12 grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-4 max-w-3xl mx-auto" data-testid="live-counts">
            {[
              { v: stats.data ? stats.data.investors.toLocaleString("en-KE") : INVESTORS_TRACKED, l: "investors tracked" },
              { v: stats.data ? stats.data.open_calls.toLocaleString("en-KE") : openCalls.data != null ? openCalls.data.toLocaleString("en-KE") : week.isSuccess ? String(opps.length) : "—", l: "funding calls open" },
              { v: stats.data ? stats.data.dna_reports.toLocaleString("en-KE") : "—", l: "Founder DNA reports taken" },
              { v: week.isSuccess ? String(events.length) : "—", l: "events in the next 2 weeks" },
            ].map((s) => (
              <div key={s.l} className="rounded-xl border border-border/60 bg-card/50 px-2 py-4">
                <dt className="sr-only">{s.l}</dt>
                <dd className="text-2xl sm:text-3xl font-black tabular-nums">{s.v}</dd>
                <dd className="mt-1 text-[11px] sm:text-xs leading-tight text-muted-foreground">{s.l}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* ── Pick your problem ───────────────────────────────────────────────── */}
      <section id="tools" className="scroll-mt-20 px-4 md:px-6 py-16 md:py-24 border-t border-border/40">
        <div className="max-w-6xl mx-auto">
          <SectionHead kicker="Pick your problem" title="Start where it hurts." sub="Each tool fixes one thing investors notice. Use one, or go through them in order." />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {PROBLEMS.map((p, i) => (
              <Link key={p.fix} to={p.href} data-testid="problem-card"
                className={cn("group flex flex-col rounded-2xl border border-border/60 bg-card/50 p-5 md:p-6 hover:border-accent/50 transition-colors", !allTools && i >= 3 && "hidden sm:flex")}>
                <div className="flex items-center justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent/10 text-accent"><p.icon className="h-5 w-5" /></span>
                  {p.free && <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-500">Free</span>}
                </div>
                <p className="mt-4 text-lg font-bold leading-snug">“{p.problem}”</p>
                <p className="mt-2 text-sm text-muted-foreground leading-relaxed flex-1">{p.what}</p>
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-accent">{p.fix} <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></span>
              </Link>
            ))}
          </div>
          {!allTools && (
            <button type="button" onClick={() => setAllTools(true)} data-testid="see-all-tools"
              className="sm:hidden mt-3 w-full min-h-[48px] rounded-xl border border-border/60 font-bold text-sm">
              See all {PROBLEMS.length} tools
            </button>
          )}
        </div>
      </section>

      {/* ── How it works ────────────────────────────────────────────────────── */}
      <section className="px-4 md:px-6 py-16 md:py-24 bg-secondary/10 border-y border-border/40">
        <div className="max-w-6xl mx-auto">
          <SectionHead kicker="How it works" title="Three steps to investor-ready." />
          <ol className="grid gap-4 md:grid-cols-3">
            {STEPS.map((s) => (
              <li key={s.n} className="rounded-2xl border border-border/60 bg-background p-6">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent text-black font-black">{s.n}</span>
                <h3 className="mt-4 text-xl font-bold">{s.title}</h3>
                <p className="mt-2 text-muted-foreground leading-relaxed">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ── This week ───────────────────────────────────────────────────────── */}
      <section id="this-week" className="scroll-mt-20 px-4 md:px-6 py-16 md:py-24">
        <div className="max-w-6xl mx-auto">
          <SectionHead kicker="This week" title="Funding open now. Events coming up." sub="Pulled from official sources. Every link goes to the organiser’s own page." />
          <div className="grid gap-8 lg:grid-cols-2">
            <div className="min-w-0">
              <h3 className="flex items-center gap-2 font-bold mb-3"><Wallet className="h-5 w-5 text-accent" /> Closing soonest</h3>
              <div className="grid gap-3" data-testid="home-opps">
                {week.isLoading && [0, 1, 2].map((i) => <div key={i} className="h-24 rounded-xl bg-card/60 animate-pulse" />)}
                {week.isSuccess && opps.length === 0 && <p className="text-sm text-muted-foreground">No open calls right now — check back on Monday.</p>}
                {opps.slice(0, 3).map((o) => {
                  const d = o.deadline ? daysLeft(o.deadline) : null;
                  const href = o.application_url || o.source_url || "/this-week";
                  return (
                    <a key={o.id} href={href} target="_blank" rel="noreferrer" className="block min-w-0 overflow-hidden rounded-xl border border-border/60 bg-card/50 p-4 hover:border-accent/50 transition-colors">
                      <p className="text-xs font-semibold text-muted-foreground">
                        {o.organization ?? "Funding call"}{o.amount_display ? ` · ${o.amount_display}` : ""}
                      </p>
                      <p className="mt-1 font-bold leading-snug line-clamp-2">{o.title}</p>
                      <p className={cn("mt-2 text-xs font-semibold", d != null && d <= 14 ? "text-amber-500" : "text-muted-foreground")}>
                        {d == null ? "Open until filled" : d === 0 ? "Closes today" : `Closes ${fmtDate(o.deadline!)} · ${d} day${d === 1 ? "" : "s"} left`}
                      </p>
                    </a>
                  );
                })}
              </div>
            </div>
            <div className="min-w-0">
              <h3 className="flex items-center gap-2 font-bold mb-3"><CalendarDays className="h-5 w-5 text-accent" /> Next two weeks</h3>
              <div className="grid gap-3" data-testid="home-events">
                {week.isLoading && [0, 1, 2].map((i) => <div key={i} className="h-24 rounded-xl bg-card/60 animate-pulse" />)}
                {week.isSuccess && events.length === 0 && <p className="text-sm text-muted-foreground">No events listed for the next two weeks yet.</p>}
                {events.slice(0, 3).map((e) => {
                  const day = eventDay(e);
                  return (
                    <a key={e.id} href={e.link || "/this-week"} target="_blank" rel="noreferrer" className="block min-w-0 overflow-hidden rounded-xl border border-border/60 bg-card/50 p-4 hover:border-accent/50 transition-colors">
                      <p className="text-xs font-semibold text-accent">{day ? fmtDate(day) : ""}{e.price_display ? ` · ${e.price_display}` : ""}</p>
                      <p className="mt-1 font-bold leading-snug line-clamp-2">{e.title}</p>
                      <p className="mt-2 text-xs text-muted-foreground flex items-center gap-1 min-w-0">
                        <MapPin className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{e.is_virtual ? "Online" : e.venue || e.location || "Venue on the event page"}</span>
                      </p>
                    </a>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="mt-8 flex flex-col sm:flex-row gap-3">
            <Link to="/this-week" className={CTA_SECONDARY}>See everything this week <ArrowRight className="h-5 w-5" /></Link>
            <a href={WHATSAPP_CHANNEL} target="_blank" rel="noreferrer" className={CTA_SECONDARY}><MessageCircle className="h-5 w-5 text-[#25D366]" /> Get it on WhatsApp</a>
          </div>
        </div>
      </section>

      {/* ── Pricing ─────────────────────────────────────────────────────────── */}
      <section id="pricing" className="scroll-mt-20 px-4 md:px-6 py-16 md:py-24 bg-secondary/10 border-y border-border/40">
        <div className="max-w-6xl mx-auto">
          <SectionHead kicker="Pricing" title="Pay for the days you need." sub="Founder DNA is free, and every new account gets its first deck review and investor meeting free for 7 days. After that, short packages: M-Pesa or card, one payment, nothing renews." />
          <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2 -mx-4 px-4 md:mx-0 md:px-0 md:grid md:grid-cols-5 md:overflow-visible" data-testid="home-prices">
            {prices.isLoading && [0, 1, 2].map((i) => <div key={i} className="h-40 min-w-[70%] md:min-w-0 rounded-2xl bg-card/60 animate-pulse" />)}
            {(prices.data ?? []).map((p) => (
              <div key={p.id} className={cn("snap-start shrink-0 min-w-[70%] sm:min-w-[45%] md:min-w-0 rounded-2xl border bg-background p-5 flex flex-col", p.id === "pitch" ? "border-accent/60" : "border-border/60")}>
                <p className="font-bold">{p.name}</p>
                <p className="mt-2 text-2xl font-black tabular-nums">{kes(p.price_kes)}</p>
                <p className="text-xs font-semibold text-muted-foreground">{duration(p.hours)}</p>
                {p.tagline && <p className="mt-3 text-sm text-muted-foreground leading-snug">{p.tagline}</p>}
                <ul className="mt-3 space-y-1 text-xs flex-1" data-testid="price-includes">
                  {allowanceList(p.allowances ?? {}).map((a) => <li key={a} className="flex gap-1.5"><span className="text-accent">✓</span>{a}</li>)}
                </ul>
              </div>
            ))}
          </div>
          {prices.isSuccess && !prices.data.length && <p className="text-sm text-muted-foreground">Prices are shown after you sign in.</p>}
          <div className="mt-8"><Link to="/login?signup=1" className={CTA_PRIMARY}>Create your free account <ArrowRight className="h-5 w-5" /></Link></div>
        </div>
      </section>

      {/* ── Accelerators ──────────────────────────────────────────────────────── */}
      <section id="accelerators" className="scroll-mt-20 px-4 md:px-6 py-16 md:py-20 border-b border-border/40" data-testid="home-accelerators">
        <div className="max-w-6xl mx-auto grid gap-8 md:grid-cols-2 items-center">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-accent">For accelerators and programmes</p>
            <h2 className="mt-3 text-3xl md:text-4xl font-extrabold tracking-tight leading-[1.1]">Get your whole cohort investor-ready.</h2>
            <p className="mt-4 text-muted-foreground md:text-lg">Invite founders with single-use links, run sessions, and see each founder's readiness in one portal.</p>
            <div className="mt-6 flex flex-col sm:flex-row gap-3">
              <Link to="/solutions/accelerators" className={CTA_PRIMARY}>See how it works <ArrowRight className="h-5 w-5" /></Link>
              <a href={HUMAN_LINK} target="_blank" rel="noreferrer" className={CTA_SECONDARY}><MessageCircle className="h-5 w-5 text-[#25D366]" /> Talk to us</a>
            </div>
          </div>
          <ul className="grid gap-3">
            {["Single-use invites for each founder", "Cohort sessions with a seat limit", "Every founder's readiness score in one view"].map((t) => (
              <li key={t} className="flex items-center gap-3 rounded-xl border border-border/60 bg-card/50 p-4"><Users className="h-5 w-5 text-accent shrink-0" /> {t}</li>
            ))}
          </ul>
        </div>
      </section>

      {/* ── FAQ ─────────────────────────────────────────────────────────────── */}
      <section id="faq" className="scroll-mt-20 px-4 md:px-6 py-16 md:py-24">
        <div className="max-w-3xl mx-auto">
          <SectionHead kicker="Questions" title="Before you start." />
          <div className="grid gap-3">{(allFaq ? FAQ : FAQ.slice(0, 4)).map((f) => <FaqItem key={f.q} {...f} />)}</div>
          {!allFaq && FAQ.length > 4 && (
            <button type="button" onClick={() => setAllFaq(true)} className="mt-3 w-full min-h-[48px] rounded-xl border border-border/60 font-bold text-sm">
              {FAQ.length - 4} more questions
            </button>
          )}
        </div>
      </section>

      {/* ── Final call ──────────────────────────────────────────────────────── */}
      <section className="px-4 md:px-6 pb-20">
        <div className="max-w-5xl mx-auto rounded-3xl border border-border/60 p-8 md:p-16 text-center"
          style={{ background: "radial-gradient(80% 80% at 50% 0%, hsl(var(--accent) / 0.14), transparent 70%)" }}>
          <h2 className="text-3xl md:text-5xl font-extrabold tracking-tight">Find out what an investor will ask you first.</h2>
          <p className="mt-4 text-muted-foreground md:text-lg max-w-xl mx-auto">Take Founder DNA now — free, about six minutes, no account needed to start.</p>
          <div className="mt-8 flex flex-col sm:flex-row justify-center gap-3">
            <Link to="/agent0" className={CTA_PRIMARY}>Start Founder DNA <ArrowRight className="h-5 w-5" /></Link>
            <Link to="/login?signup=1" className={CTA_SECONDARY}>Sign up free</Link>
          </div>
        </div>
      </section>

      {/* ── Footer ──────────────────────────────────────────────────────────── */}
      <footer className="px-4 md:px-6 pt-12 pb-28 md:pb-12 border-t border-border/40">
        <div className="max-w-6xl mx-auto grid gap-10 sm:grid-cols-2 md:grid-cols-4">
          <div className="space-y-3 sm:col-span-2 md:col-span-1">
            <Link to="/" className="inline-flex min-h-[44px] items-center"><VenturePrepLogo size="md" /></Link>
            <p className="text-sm text-muted-foreground max-w-xs">Fundraising preparation for founders in Africa.</p>
          </div>
          {[
            { h: "Tools", items: [["Founder DNA", "/agent0"], ["Deck Doctor", "/deck/review"], ["Investor Simulator", "/simulation"], ["Investor Agent", "/investor-agent"], ["Deal Room", "/term-sheet"]] },
            { h: "Explore", items: [["This week", "/this-week"], ["Events", "/events"], ["Products", "/products"], ["Pricing", "/#pricing"]] },
            { h: "For", items: [["Pre-seed & seed", "/solutions/pre-seed-and-seed"], ["Seed to Series A", "/solutions/seed-to-series-a"], ["Accelerators", "/solutions/accelerators"], ["Contact us", HUMAN_LINK]] },
          ].map((col) => (
            <div key={col.h}>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-muted-foreground/70 mb-2">{col.h}</p>
              <ul>
                {col.items.map(([l, h]) => (
                  <li key={l}>
                    {h.startsWith("http")
                      ? <a href={h} target="_blank" rel="noreferrer" className="flex items-center min-h-[40px] text-sm text-muted-foreground hover:text-foreground">{l}</a>
                      : h.startsWith("/#")
                      ? <a href={h.slice(1)} className="flex items-center min-h-[40px] text-sm text-muted-foreground hover:text-foreground">{l}</a>
                      : <Link to={h} className="flex items-center min-h-[40px] text-sm text-muted-foreground hover:text-foreground">{l}</Link>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="max-w-6xl mx-auto mt-10 pt-6 border-t border-border/40 flex flex-col md:flex-row gap-4 justify-between text-xs text-muted-foreground">
          <p>© {new Date().getFullYear()} VenturePrep. VenturePrep gives preparation tools and information, not financial or investment advice, and can't guarantee a raise.</p>
          <div className="flex gap-4">
            <Link to="/terms" className="min-h-[40px] flex items-center hover:text-foreground">Terms</Link>
            <Link to="/privacy" className="min-h-[40px] flex items-center hover:text-foreground">Privacy</Link>
            {/* Required credit for the free Flaticon licence. */}
            <a href="https://www.flaticon.com/uicons" target="_blank" rel="noopener noreferrer" className="min-h-[40px] flex items-center hover:text-foreground">Uicons by Flaticon</a>
          </div>
        </div>
      </footer>

      {/* Phones: keep "Start free" in reach once the hero has scrolled away. */}
      {pastHero && (
        <div className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-border/60 bg-background/95 backdrop-blur px-3 pt-2.5 flex gap-2"
          style={{ paddingBottom: "max(10px, env(safe-area-inset-bottom))" }} data-testid="sticky-start">
          <Link to="/agent0" className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[48px] rounded-xl font-black text-black bg-accent text-sm">Start free <ArrowRight className="h-4 w-4" /></Link>
          <Link to="/login?signup=1" className="inline-flex items-center justify-center min-h-[48px] px-4 rounded-xl border border-border/70 font-bold text-sm">Sign up</Link>
          <span aria-hidden className="w-12 shrink-0" />
        </div>
      )}
      <VentureChat />
    </div>
  );
}
