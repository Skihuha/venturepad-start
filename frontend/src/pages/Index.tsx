// ── Homepage ─────────────────────────────────────────────────────────────────
// Public landing page. Everything it shows is true and, where it is a number, live:
// open funding calls and upcoming events come from the database, prices from the public
// price list. No invented users, testimonials, logos or results. Built phone-first and
// kept light: no 3D scene or chart libraries on this page.
// Order: hero → trusted by + numbers → how it works → Meet
// MyGee → pricing → questions → final call. One promise, one main button (sign up or log in → Investor Match). The
// words live in content/g-copy.ts. Funding calls and events are on /this-week.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Users, CalendarDays, ChevronDown, Moon, Sun, Wallet, Menu, X, MapPin, MessageCircle } from "@/components/icons";
import { VenturePrepLogo } from "@/components/ui/VenturePrepLogo";
import { VentureChatLazy as VentureChat } from "@/components/layout/VentureChatLazy";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import { nairobiDay } from "@/lib/tz";
import { trackEvent, trackPerSession } from "@/lib/funnel";
import { HUMAN_CHAT_READY, HUMAN_LINK } from "@/lib/contact";
import { allowanceList, type Unit } from "@/lib/billing";
import { useTheme, THEME_LABELS } from "@/lib/theme";
import { G_PERSONA } from "@/config/g-persona";
import { CTA_PRIMARY, CTA_SECONDARY, SECTION, SectionHead, TINTED } from "@/components/landing/landing-ui";
import { HeroSection } from "@/components/landing/HeroSection";
import { MeetGSection } from "@/components/landing/MeetGSection";
import { useMatchHref } from "@/lib/match-start";
import { TrustedStrip } from "@/components/landing/TrustedStrip";
import { LiveBand } from "@/components/landing/LiveBand";
import { G_LANDING } from "@/content/g-copy";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { FinalCTA } from "@/components/landing/FinalCTA";

// ── Theme: lib/theme (dark, light, match phone) ──────────────────────────────

// ── Content ──────────────────────────────────────────────────────────────────
/** Investors and funds in the Market Intelligence graph (7,369 on 23 Dec 2026). */
const INVESTORS_TRACKED = "7,000+";

const FAQ = [
  { q: "What does it cost?", a: "Founder DNA is free. Everything else runs on short packages paid in Kenyan shillings with M-Pesa or card — from a single day to a full month. One payment, no subscription, nothing renews by itself." },
  { q: "Is my data private?", a: "Yes. Your decks, notes and answers are yours. They're never shared with investors or anyone else unless you choose to share them, for example through a data room link." },
  { q: "Where does the investor data come from?", a: `Public sources: fund websites, deal announcements and news. Market tracks ${INVESTORS_TRACKED} investors, funds, DFIs and banks with their sectors, countries and recent deals. Always confirm details on the fund's own site before you reach out.` },
  { q: "How is this different from asking ChatGPT?", a: "VenturePrep keeps your context — your Founder DNA, your deck, your notes — and uses it in every tool. It also works from real data: investors and their deals, open funding calls and events, which a general chatbot doesn't have." },
  { q: "Who is VenturePrep for?", a: "Founders in Africa getting ready to raise — from idea stage to Series A. The questions, investor data and funding calls are about the African market." },
  { q: "Who is MyGee?", a: "MyGee is your co-founder on VenturePrep, and the giraffe in our logo. MyGee goes through your deck, helps you practise the pitch, looks for investors who fit, reads term sheets with you and helps you write applications on any site. The decisions stay yours. MyGee never promises a raise or an investor's interest." },
  { q: "Are the investors in the Simulator real people?", a: "No. Simulator investors are fictional characters. Their investing focus is modelled on the public thesis of real funds, so the questions feel like the real thing, but they never speak for any real person or firm." },
  { q: "How are the checks built?", a: "Each check follows what investors look for at your stage: the slides they expect, the numbers they test and the questions they ask first. Results come from your own answers and documents, with the reason for every score and match, so you can see why and decide for yourself." },
  { q: "Do you work with accelerators and programmes?", a: "Yes. Programmes get a cohort portal: invite founders with single-use links and see their progress. See the accelerators page." },
];

// ── Live data ────────────────────────────────────────────────────────────────
const MAIN_PRICES = ["day", "pitch", "month"];
interface PriceRow { id: string; name: string; tagline: string | null; price_kes: number; hours: number; allowances: Partial<Record<Unit, number>> }
async function loadPrices(): Promise<PriceRow[]> {
  const { data } = await supabase.from("billing_products").select("id, name, tagline, price_kes, hours, allowances")
    .eq("active", true).eq("public", true).order("sort");
  return (data ?? []) as PriceRow[];
}
/** Live counts from public_stats(): investors with a round, rounds, open calls. */
interface PublicStats { investors: number; backers?: number; rounds?: number; open_calls: number }
async function loadStats(): Promise<PublicStats | null> {
  const { data, error } = await supabase.rpc("public_stats" as any);
  return error || !data ? null : (data as PublicStats);
}
/** Open funding calls still accepting applications (fallback when public_stats fails). */
async function countOpenCalls(): Promise<number | null> {
  const today = nairobiDay();
  const { count, error } = await supabase.from("opportunities").select("id", { count: "exact", head: true })
    .eq("status", "open").or(`deadline.gte.${today},and(deadline.is.null,is_rolling.is.true)`);
  return error ? null : count;
}
const duration = (h: number) => (h <= 24 ? "24 hours" : h % 168 === 0 && h < 720 ? `${h / 168} week${h / 168 > 1 ? "s" : ""}` : `${Math.round(h / 24)} days`);
const count = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("en-KE"));
const kes = (n: number) => `KES ${n.toLocaleString("en-KE")}`;

// ── Small pieces ─────────────────────────────────────────────────────────────
function FaqItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border border-border/60 rounded-xl bg-card/40">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="w-full min-h-[56px] flex items-center justify-between gap-4 px-5 py-4 text-left">
        <span className="font-semibold">{q}</span>
        <ChevronDown className={cn("h-5 w-5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180 text-accent")} />
      </button>
      {/* Kept in the page when closed, so search engines and "find in page" can read it. */}
      <p hidden={!open} className="px-5 pb-5 -mt-1 text-[15px] leading-relaxed text-muted-foreground">{a}</p>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
export default function Index() {
  const { theme: themePref, resolved: theme, toggle } = useTheme();
  const [scrolled, setScrolled] = useState(false);
  const [pastHero, setPastHero] = useState(false);
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    if (!menu) return;
    const on = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [menu]);
  const openCalls = useQuery({ queryKey: ["open-calls-count"], queryFn: countOpenCalls, staleTime: 5 * 60_000 });
  const prices = useQuery({ queryKey: ["public-prices"], queryFn: loadPrices, staleTime: 30 * 60_000 });
  const stats = useQuery({ queryKey: ["public-stats"], queryFn: loadStats, staleTime: 10 * 60_000 });
  const [allFaq, setAllFaq] = useState(false);
  const matchHref = useMatchHref();
  const [allPrices, setAllPrices] = useState(false);

  useEffect(() => { trackPerSession("home", "home_visit"); }, []);

  useEffect(() => {
    const on = () => { setScrolled(window.scrollY > 12); setPastHero(window.scrollY > 640); };
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  // Three to choose from first (a day, a week, a month); the rest one tap away.
  const shown = (prices.data ?? []).filter((p) => allPrices || MAIN_PRICES.includes(p.id));
  const nav = [
    { label: "How it works", href: "#how-it-works" },
    { label: "Pricing", href: "#pricing" },
    { label: "Questions", href: "#faq" },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground overflow-x-hidden">
      {/* ── Nav ─────────────────────────────────────────────────────────────── */}
      <header className={cn("fixed inset-x-0 top-0 z-50 transition-colors", scrolled || menu ? "bg-background/95 backdrop-blur border-b border-border/50" : "bg-transparent")}>
        <div className="max-w-6xl mx-auto h-16 px-4 md:px-6 flex items-center justify-between gap-3">
          <Link to="/" aria-label="VenturePrep home" className="flex items-center min-h-[44px]"><VenturePrepLogo size="md" /></Link>
          <nav className="hidden lg:flex items-center gap-3 whitespace-nowrap text-sm font-semibold text-muted-foreground" aria-label="Sections">
            {nav.map((n) => <a key={n.href} href={n.href} className="inline-flex items-center min-h-[40px] px-2 hover:text-foreground transition-colors">{n.label}</a>)}
          </nav>
          <div className="flex items-center gap-2">
            <button type="button" onClick={toggle} aria-label={`Theme: ${THEME_LABELS[themePref]}`} className="hidden sm:flex h-10 w-10 items-center justify-center rounded-lg border border-border/60 text-muted-foreground hover:text-foreground">
              {theme === "light" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <Link to="/login" className="hidden sm:inline-flex whitespace-nowrap items-center min-h-[40px] px-4 rounded-lg text-sm font-bold text-muted-foreground hover:text-foreground">Log in</Link>
            <Link to="/login?signup=1" className="inline-flex whitespace-nowrap items-center min-h-[40px] px-4 rounded-lg text-sm font-black text-black bg-accent hover:bg-accent/90" data-testid="nav-signup">Sign up free</Link>
            <button type="button" onClick={() => setMenu((m) => !m)} aria-label="Menu" aria-expanded={menu} className="lg:hidden flex h-10 w-10 items-center justify-center rounded-lg border border-border/60" data-testid="home-menu">
              {menu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
        {menu && (
          <div className="lg:hidden border-t border-border/50 px-4 pb-4 pt-2 grid gap-1">
            {nav.map((n) => <a key={n.href} href={n.href} onClick={() => setMenu(false)} className="flex items-center min-h-[48px] px-2 font-semibold">{n.label}</a>)}
            <Link to="/login" className="flex items-center min-h-[48px] px-2 font-semibold">Log in</Link>
            <button type="button" onClick={toggle} className="flex items-center gap-2 min-h-[48px] px-2 font-semibold text-muted-foreground">
              {theme === "light" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />} Theme: {THEME_LABELS[themePref]}
            </button>
          </div>
        )}
      </header>

      <HeroSection />
      <TrustedStrip />
      <LiveBand counts={[
        { v: count(stats.data?.backers), l: G_LANDING.live.backers },
        { v: count(stats.data?.rounds), l: G_LANDING.live.rounds },
        { v: count(stats.data?.open_calls ?? openCalls.data), l: G_LANDING.live.calls },
      ]} />
      <HowItWorks />
      <MeetGSection />

      {/* ── Pricing ─────────────────────────────────────────────────────────── */}
      <section id="pricing" className={SECTION}>
        <div className="max-w-6xl mx-auto">
          <SectionHead kicker="Pricing" title="Pay for the days you need." sub="Founder DNA is free, and MyGee's gift when you join is 2 investor profiles, 2 deck reviews and 2 pitch practices, yours until you use them. After that, short packages: M-Pesa or card, one payment, nothing renews." />
          <div className={cn("flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2 -mx-4 px-4 md:mx-0 md:px-0 md:grid md:overflow-visible", allPrices ? "md:grid-cols-5" : "md:grid-cols-3")} data-testid="home-prices" tabIndex={0} role="group" aria-label="Packages and prices">
            {prices.isLoading && [0, 1, 2].map((i) => <div key={i} className="h-40 min-w-[70%] md:min-w-0 rounded-2xl bg-card/60 animate-pulse" />)}
            {(shown.length ? shown : prices.data ?? []).map((p) => (
              <Link key={p.id} to="/login?signup=1" aria-label={`${p.name}, ${kes(p.price_kes)}, ${duration(p.hours)}: sign up free first, pay when you need it`} className={cn("transition-colors hover:border-accent snap-start shrink-0 min-w-[70%] sm:min-w-[45%] md:min-w-0 rounded-2xl border bg-background p-5 flex flex-col", p.id === "pitch" ? "border-accent/60" : "border-border/60")}>
                <p className="font-bold">{p.name}</p>
                <p className="mt-2 text-2xl font-black tabular-nums">{kes(p.price_kes)}</p>
                <p className="text-xs font-semibold text-muted-foreground">{duration(p.hours)}</p>
                {p.tagline && <p className="mt-3 text-sm text-muted-foreground leading-snug">{p.tagline}</p>}
                <ul className="mt-3 space-y-1 text-xs flex-1" data-testid="price-includes">
                  {allowanceList(p.allowances ?? {}).map((a) => <li key={a} className="flex gap-1.5"><span className="text-accent">✓</span>{a}</li>)}
                </ul>
              </Link>
            ))}
          </div>
          {prices.isSuccess && !prices.data.length && <p className="text-sm text-muted-foreground">Prices are shown after you sign in.</p>}
          <div className="mt-6 flex flex-col sm:flex-row gap-3">
            <Link to="/login?signup=1" className={CTA_PRIMARY}>Create your free account <ArrowRight className="h-5 w-5" /></Link>
            {!allPrices && (prices.data?.length ?? 0) > shown.length && shown.length > 0 && (
              <button type="button" onClick={() => setAllPrices(true)} className={CTA_SECONDARY} data-testid="all-prices">See all {prices.data!.length} packages</button>
            )}
          </div>
        </div>
      </section>

      {/* ── FAQ ─────────────────────────────────────────────────────────────── */}
      <section id="faq" className={`${SECTION} ${TINTED}`}>
        <div className="max-w-3xl mx-auto">
          <SectionHead kicker="Questions" title="Before you start." />
          <div className="grid gap-3">{(allFaq ? FAQ : FAQ.slice(0, 4)).map((f) => <FaqItem key={f.q} {...f} />)}</div>
          {!allFaq && FAQ.length > 4 && (
            <button type="button" onClick={() => setAllFaq(true)} className="mt-3 w-full min-h-[48px] rounded-xl border border-border/60 font-bold text-sm">
              {FAQ.length - 4} more questions
            </button>
          )}
          <p className="mt-8 text-sm text-muted-foreground">
            Running an accelerator? <Link to="/solutions/accelerators" className="inline-flex min-h-[40px] items-center font-bold text-accent underline">Get your whole cohort investor-ready</Link>
            {HUMAN_CHAT_READY && <> or <a href={HUMAN_LINK} target="_blank" rel="noreferrer" className="inline-flex min-h-[40px] items-center font-bold text-accent underline">talk to us</a></>}.
          </p>
        </div>
      </section>

      <FinalCTA />

      {/* ── Footer ──────────────────────────────────────────────────────────── */}
      <footer className="px-4 md:px-6 pt-12 pb-28 md:pb-12 border-t border-border/40">
        <div className="max-w-6xl mx-auto grid gap-x-6 gap-y-8 grid-cols-2 md:grid-cols-4">
          <div className="space-y-3 col-span-2 md:col-span-1">
            <Link to="/" className="inline-flex min-h-[44px] items-center"><VenturePrepLogo size="md" /></Link>
            <p className="text-sm text-muted-foreground max-w-xs">Close your funding round faster through investors who already back startups like yours. For founders in Africa.</p>
            <p className="text-sm font-semibold max-w-xs">{G_PERSONA.tagline}</p>
          </div>
          {[
            { h: "Tools", items: [["Founder DNA", "/tools/founder-dna"], ["Deck Doctor", "/tools/deck-doctor"], ["Pitch Simulator", "/tools/simulator"], ["Investor Match", "/tools/investor-agent"], ["Deal Room", "/tools/deal-room"], ["Dilution calculator", "/tools/dilution-calculator"], ["All tools", "/tools"]] },
            { h: "Explore", items: [["Investors by country", "/investors"], ["African funding data", "/africa-funding"], ["Funding calls", "/funding-calls"], ["Guides", "/guides"], ["Events", "/events"], ["This week", "/this-week"], ["Pricing", "/#pricing"]] },
            { h: "For", items: [["Pre-seed & seed", "/solutions/pre-seed-and-seed"], ["Seed to Series A", "/solutions/seed-to-series-a"], ["Accelerators", "/solutions/accelerators"], ["About us", "/about"], [HUMAN_CHAT_READY ? "Contact us" : "WhatsApp channel", HUMAN_LINK]] },
          ].map((col) => (
            <div key={col.h}>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-muted-foreground mb-2">{col.h}</p>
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

      {/* Phones: keep the main button in reach once the hero has scrolled away. */}
      {pastHero && (
        <div className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-border/60 bg-background/95 backdrop-blur px-3 pt-2.5 flex gap-2"
          style={{ paddingBottom: "max(10px, env(safe-area-inset-bottom))" }} data-testid="sticky-start">
          <Link to={matchHref} onClick={() => trackEvent("match_cta", { place: "sticky" })} className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[48px] rounded-xl font-black text-black bg-accent text-sm shadow-[0_3px_0_0_hsl(96_45%_36%)] active:translate-y-[2px] active:shadow-[0_1px_0_0_hsl(96_45%_36%)] transition-[transform,box-shadow] duration-100">See who funds mine <ArrowRight className="h-4 w-4" /></Link>
          <Link to="/login?signup=1" className="inline-flex items-center justify-center min-h-[48px] px-4 rounded-xl border border-border/70 font-bold text-sm">Sign up</Link>
          <span aria-hidden className="w-12 shrink-0" />
        </div>
      )}
      <VentureChat />
    </div>
  );
}
