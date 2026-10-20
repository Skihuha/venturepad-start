import { useState, useRef, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight, Brain, Target, Wand2, Stethoscope, AudioWaveform,
  Briefcase, Users, Zap, ChevronDown, ChevronRight, ChevronUp,
  CheckCircle2, X, Send, Bot, Sun, Moon, TrendingUp, Shield,
  BarChart3, Star, Globe, Clock, Flame, MessageSquare, Sparkles,
  BookOpen, PieChart, Building2, Lock,
} from "lucide-react";
import { VenturePrepLogo } from "@/components/ui/VenturePrepLogo";
import { cn } from "@/lib/utils";
import { apiClient } from "@/lib/api-client";
import { motion, AnimatePresence } from "framer-motion";
import { WovenLightHero } from "@/components/ui/woven-light-hero";
import { TestimonialsColumn } from "@/components/ui/testimonials-columns-1";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuTrigger, DropdownMenuSeparator, DropdownMenuGroup, DropdownMenuLabel
} from "@/components/ui/dropdown-menu";
import LandingFeaturesBento from "@/components/landing/LandingFeaturesBento";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/* ─── Theme ────────────────────────────────────────────────────────────────── */
const THEMES = ["dark", "light", "solarized"] as const;
type Theme = typeof THEMES[number];
const THEME_LABELS: Record<Theme, string> = {
  dark: "Dark", light: "Light", solarized: "Solarized",
};
function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => {
    const stored = localStorage.getItem("vp-theme") as Theme;
    // If stored theme is one of the old options, reset to dark
    return (stored && ["dark", "light", "solarized"].includes(stored)) ? stored : "dark";
  });
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove("light", "dark", "solarized", "pistachio", "midnight-espresso");
    root.classList.add(theme);
    localStorage.setItem("vp-theme", theme);
  }, [theme]);
  const toggle = () => setTheme(prev => THEMES[(THEMES.indexOf(prev) + 1) % THEMES.length]);
  return { theme, toggle };
}

/* ─── Chat ─────────────────────────────────────────────────────────────────── */
interface ChatMsg { id: string; role: "user" | "assistant"; content: string; }
const WELCOME: ChatMsg = {
  id: "w", role: "assistant",
  content: "Hey — I'm Vee, your Founder Guide. What stage are you at and what's your biggest fundraising challenge right now?",
};

/* ─── Data ─────────────────────────────────────────────────────────────────── */
const METRICS = [
  { value: "100+", label: "Hours saved per fundraise", sub: "through AI-powered research & preparation" },
  { value: "3×",   label: "Faster to first investor meeting", sub: "with targeted discovery and warm intro paths" },
  { value: "$50M+", label: "Raised by VenturePrep founders", sub: "across 15+ African markets" },
];

const INVESTORS_MARQUEE = [
  { name: "TLcom Capital",           emoji: "🦁" },
  { name: "Partech Africa",          emoji: "🌐" },
  { name: "Novastar Ventures",       emoji: "✨" },
  { name: "4DX Ventures",            emoji: "📈" },
  { name: "Launch Africa",           emoji: "🚀" },
  { name: "Ventures Platform",       emoji: "🔮" },
  { name: "Catalyst Fund",           emoji: "💡" },
  { name: "Kepple Africa",           emoji: "🎯" },
  { name: "Quona Capital",           emoji: "💰" },
  { name: "Google for Startups",     emoji: "🌍" },
  { name: "Founders Factory Africa", emoji: "🏭" },
  { name: "Y Combinator",            emoji: "⭐" },
];

const FEATURES = [
  {
    badge: "Founder DNA · Agent 0",
    headline: "Know exactly who you are as a founder",
    sub: "Most founders go into investor meetings without understanding their own blind spots. Agent 0 maps your archetype, identifies your fundraising gaps, and matches you to real entrepreneur comparables — before you waste a single warm intro.",
    points: [
      "10-question psychological assessment calibrated by startup stage",
      "Archetype matching against 18 real entrepreneur patterns (Bezos, Musk, Aboyeji, and more)",
      "Brutal check: what an investor finds when they go past your pitch",
      "5-dimensional readiness score with independent scoring per dimension",
    ],
    cta: { label: "Run My Founder DNA", href: "/agent0" },
    mockup: "dna",
    flip: false,
  },
  {
    badge: "Investor Discovery · 400+ Profiles",
    headline: "Speak to the right investors — not the available ones",
    sub: "VenturePrep's database covers 400+ African-focused investors with real mandate data, recent deal activity, and sector focus. Stop cold-emailing funds that don't invest at your stage. Find the ones built for you.",
    points: [
      "400+ investor profiles with sector, stage, and ticket size data",
      "Investor CRM to track intros, meetings, and follow-up timing",
      "Warm intro mapping through advisor network",
      "Fit scoring based on your sector, stage, and raise size",
    ],
    cta: { label: "Browse Investors", href: "/investors" },
    mockup: "crm",
    flip: true,
  },
  {
    badge: "Pitch Simulation · Agent 2",
    headline: "Pressure-test your pitch before the room",
    sub: "Our AI investor personas — built from real investor behaviour — ask the questions that break most founders. Practice with Marcus at TLcom. Defend your CAC to a Partech partner. Walk in knowing every hard question is already behind you.",
    points: [
      "Multiple investor personas with documented real-world investing styles",
      "Stage-calibrated difficulty: coaching, standard, hard, brutal",
      "Real-time objection detection and gap analysis",
      "Session history with score trend tracking",
    ],
    cta: { label: "Run a Simulation", href: "/simulation" },
    mockup: "simulation",
    flip: false,
  },
  {
    badge: "Deck Studio · Agent 1",
    headline: "Build a deck that survives due diligence",
    sub: "Deck Doctor gives you slide-by-slide critique from an investor's perspective — not a designer's. Deck Master builds you a pitch from scratch using your Founder Vault context. Both live in the same place.",
    points: [
      "AI slide-by-slide critique with investor-grade scoring",
      "Deck Master: AI-guided pitch deck builder from zero",
      "Narrative scoring: problem, solution, market, traction, ask",
      "Context-aware: pulls from your Founder Vault automatically",
    ],
    cta: { label: "Build My Deck", href: "/deck/build" },
    mockup: "deck",
    flip: true,
  },
];

const IMPACT = [
  { icon: Clock,    value: "100+",  label: "Hours saved",            sub: "on investor research and outreach preparation" },
  { icon: Users,    value: "3×",    label: "More meetings booked",   sub: "through targeted discovery and fit-first outreach" },
  { icon: BarChart3,value: "10×",   label: "Better pitch prep",      sub: "through AI simulation and brutal check analysis" },
  { icon: TrendingUp,value: "33%",  label: "Faster to term sheet",   sub: "with investor briefs, readiness scores, and pitch strategy" },
];

const CASE_STUDY = {
  headline: "From $0 raised to $800K pre-seed in 3 weeks",
  quote: "The Founder DNA report told me things about my pitch approach I had been avoiding for months. The brutal check was uncomfortable — and that's exactly why it worked. I walked into my final meeting knowing every question before they asked it.",
  founder: "Chidi Okafor",
  role: "CEO, AgriLink Kenya",
  metrics: [
    { value: "$800K", label: "Pre-seed raised" },
    { value: "3 wks", label: "Time to close" },
    { value: "12",    label: "Investor meetings" },
    { value: "91",    label: "DNA readiness score" },
  ],
};

const STATIC_FALLBACK_TESTIMONIALS = [
  { name: "Amara Diallo",    role: "Founder, PayFlow NG",         text: "The pitch simulation with the 'brutal' investor persona was the most uncomfortable 20 minutes I've had building this company. It was also the most valuable." },
  { name: "Zainab Hassan",   role: "Founder, HealthLink Egypt",   text: "Agent 0 matched me to Iyinoluwa Aboyeji and explained exactly why — and it was correct. That framing alone changed how I talk about what we're building." },
  { name: "Kofi Mensah",     role: "Founder, TradePath Ghana",    text: "I used the deck doctor on a deck I thought was ready. It found 4 gaps I couldn't see because I was too close to the material. Fixed them. Got the meeting." },
  { name: "Priya Naidoo",    role: "Founder, EduScale ZA",        text: "The investor database is the most useful thing I've found. Not just names — actual mandate data that told me who not to waste time on. That alone saved weeks." },
  { name: "Omar Farouk",     role: "Founder, LogiTech Cairo",     text: "The Financial Workbench helped me model dilution across 3 scenarios before I walked into term sheet negotiations. I knew my numbers better than the VC did." },
  { name: "Adaeze Okonkwo",  role: "Founder, CleanGrid Nigeria",  text: "VenturePrep doesn't feel like a tool. It feels like having a fundraising partner who has done 100 of these and is telling you the truth, not what you want to hear." }
];

const FAQ_ITEMS = [
  {
    q: "Who is VenturePrep built for?",
    a: "VenturePrep is built for African founders actively preparing to raise or currently in a fundraising process. Our tools are calibrated for pre-seed through Series A, with stage-specific questions, investor databases, and AI simulations that reflect the actual African capital market.",
  },
  {
    q: "How is this different from generic AI tools like ChatGPT?",
    a: "Generic AI has no context about your specific company, your stage, or the African investor landscape. VenturePrep loads your Founder Vault — your deck, financials, team, and session history — into every agent. Every output is specific to you, not a template.",
  },
  {
    q: "What is the Founder DNA report?",
    a: "It's a 10-question psychological and strategic assessment that produces a deep founder profile. It identifies your archetype, scores you across 5 investor-relevant dimensions, matches you to a real world entrepreneur comparables, and — most importantly — runs a brutal check that surfaces what an investor would find when they dig past your pitch.",
  },
  {
    q: "How accurate is the investor database?",
    a: "We maintain 400+ African-focused investor profiles with mandate data sourced from fund websites, portfolio announcements, LP reports, and advisor network intelligence. We update quarterly. You can filter by sector, stage, ticket size, and geography.",
  },
  {
    q: "What stages does VenturePrep support?",
    a: "We support idea stage through Series A. The platform adapts its questions, analysis criteria, and investor recommendations based on your stated stage. Idea-stage founders get founder-market fit analysis. Traction-stage founders get unit economics and scaling questions.",
  },
  {
    q: "What is the Pitch Simulation and how does it work?",
    a: "The simulation puts you in a live text-based meeting with an AI investor persona built from documented real-world investing styles. The AI asks questions, challenges your numbers, and pushes back on weak points in real time. Sessions are scored across multiple dimensions and tracked over time.",
  },
  {
    q: "What is included in the Financial Workbench?",
    a: "The Financial Workbench includes a Runway Calculator, Dilution Modeller, SAFE Calculator, Cap Table Builder, Loan Modeller, and a Scenario Comparison tool. You can pin multiple scenarios side-by-side and save your Founder Vault context for pre-filled calculations.",
  },
  {
    q: "Is my data private?",
    a: "Yes. Your Founder Vault data — decks, financials, context — is stored securely and never shared with investors or third parties. It is only used to personalise your VenturePrep experience. We do not resell or share founder data.",
  },
  {
    q: "How do I get started?",
    a: "Create a free account, run the Founder DNA assessment (10 minutes), and you'll have a readiness score, archetype, and gap list within minutes. From there, the platform surfaces the most relevant tools for your specific situation.",
  },
  {
    q: "Do you offer team or accelerator pricing?",
    a: "Yes. We have cohort pricing for accelerators, incubators, and universities. If you're running a founder programme and want your cohort to go through VenturePrep as part of prep, reach out through the Solutions page.",
  },
];

/* ─── Mockup components removed ─── */

/* ─── End ─── */

/* ─── FAQ Accordion ─────────────────────────────────────────────────────────── */
function FAQItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={cn("border border-border/40 rounded-[8px] overflow-hidden transition-all", open ? "bg-card/60" : "bg-card/30 hover:bg-card/40")}>
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between p-6 text-left"
      >
        <span className="font-bold text-base text-foreground pr-4">{q}</span>
        {open ? <ChevronUp className="h-5 w-5 text-primary shrink-0" /> : <ChevronDown className="h-5 w-5 text-muted-foreground shrink-0" />}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <p className="px-6 pb-6 text-[15px] text-muted-foreground leading-relaxed">{a}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════════════════════
   MAIN PAGE
════════════════════════════════════════════════════════════════════════════ */
export default function Index() {
  const navigate = useNavigate();
  const { theme, toggle } = useTheme();
  const [testimonials, setTestimonials] = useState<any[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMsgs, setChatMsgs] = useState<ChatMsg[]>([WELCOME]);
  const [waitlistEmail, setWaitlistEmail] = useState("");

  useEffect(() => {
    apiClient.get<any[]>("/testimonials")
      .then(res => setTestimonials(res))
      .catch(() => setTestimonials(STATIC_FALLBACK_TESTIMONIALS));
  }, []);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const [navScrolled, setNavScrolled] = useState(false);

  useEffect(() => {
    const handler = () => setNavScrolled(window.scrollY > 20);
    window.addEventListener("scroll", handler);
    return () => window.removeEventListener("scroll", handler);
  }, []);

  useEffect(() => {
    if (chatOpen) chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMsgs, chatOpen]);

  // Auto-pop chat after 8 seconds
  useEffect(() => {
    if (sessionStorage.getItem("vp_chat_popped")) return;
    const t = setTimeout(() => {
      setChatOpen(true);
      sessionStorage.setItem("vp_chat_popped", "true");
    }, 8000);
    return () => clearTimeout(t);
  }, []);

  const sendMsg = async (text?: string) => {
    const msg = (text || chatInput).trim();
    if (!msg || chatLoading) return;
    setChatInput("");
    const userMsg: ChatMsg = { id: Date.now().toString(), role: "user", content: msg };
    setChatMsgs(p => [...p, userMsg]);
    setChatLoading(true);
    try {
      const history = [...chatMsgs, userMsg].filter(m => m.id !== "w").map(m => ({ role: m.role, content: m.content }));
      const res = await apiClient.post<{ reply: string }>("/chat/ventureprep", {
        messages: history.length > 0 ? history : [{ role: "user", content: msg }],
        context: { current_page: "/", user_goal: "Exploring VenturePrep features." },
      });
      setChatMsgs(p => [...p, { id: Date.now() + "b", role: "assistant", content: res.reply }]);
    } catch {
      setChatMsgs(p => [...p, { id: Date.now() + "e", role: "assistant", content: "I'm having trouble connecting. Try signing up — it's free." }]);
    } finally { setChatLoading(false); }
  };

  return (
    <div className="min-h-screen bg-background text-foreground font-sans overflow-x-hidden selection:bg-[hsl(var(--accent))] selection:text-black">

      {/* ── Background grid overlay ─────────────────────────────────────── */}
      <div
        className="pointer-events-none fixed inset-0 z-0 opacity-[0.025]"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='60' height='60'%3E%3Cpath d='M60 0H0v60' fill='none' stroke='%23ffffff' stroke-width='0.5'/%3E%3C/svg%3E")`,
          backgroundSize: "60px 60px",
        }}
      />

      {/* ── Announcement Banner ──────────────────────────────────────────── */}
      <div className="fixed top-0 left-0 right-0 z-[60] h-9 flex items-center justify-center px-2 text-center"
           style={{ background: "hsl(var(--accent))" }}>
        <p className="text-black text-[10px] sm:text-[11px] font-black uppercase tracking-[0.1em] sm:tracking-[0.2em] flex items-center gap-1.5 sm:gap-2 truncate">
          <Sparkles className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
          <span className="truncate">Africa's Premier Founder Intelligence Platform</span> — Now Live
        </p>
      </div>

      {/* ══════════════════════════════════════════════════════════════════
          NAVBAR
      ══════════════════════════════════════════════════════════════════ */}
      <nav className={cn(
        "fixed top-9 left-0 right-0 z-50 h-[64px] sm:h-[72px] flex items-center justify-between px-3 sm:px-6 md:px-12 transition-all duration-300",
        navScrolled ? "bg-background/80 backdrop-blur-2xl border-b border-border/40 shadow-none" : "bg-transparent"
      )}>
        <Link to="/" className="hover:opacity-80 transition-opacity flex items-center shrink-0" aria-label="Home">
          <VenturePrepLogo size="md" />
        </Link>

        <div className="flex items-center gap-2 sm:gap-3 md:gap-5 shrink-0">
          <div className="hidden md:flex items-center gap-6 mr-2">
            <DropdownMenu>
              <DropdownMenuTrigger className="text-sm font-bold text-muted-foreground hover:text-foreground transition-all uppercase tracking-widest flex items-center gap-1 outline-none">
                Solutions <ChevronDown className="h-3.5 w-3.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-[260px] p-2 bg-card/90 backdrop-blur-2xl border border-border/40 mt-2">
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="text-[10px] text-muted-foreground uppercase tracking-widest">Target Use Cases</DropdownMenuLabel>
                  <DropdownMenuItem asChild><Link to="/solutions/pre-seed-and-seed">For Pre-Seed & Seed</Link></DropdownMenuItem>
                  <DropdownMenuItem asChild><Link to="/solutions/seed-to-series-a">For Seed to Series A</Link></DropdownMenuItem>
                  <DropdownMenuItem asChild><Link to="/solutions/accelerators">For Accelerators</Link></DropdownMenuItem>
                  <DropdownMenuItem asChild><Link to="/solutions/incubators">For Incubators</Link></DropdownMenuItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="text-[10px] text-muted-foreground uppercase tracking-widest">Platform Products</DropdownMenuLabel>
                  <DropdownMenuItem asChild><Link to="/agent0" className="flex items-center gap-2"><Brain className="h-4 w-4 text-primary" /> Founder DNA</Link></DropdownMenuItem>
                  <DropdownMenuItem asChild><Link to="/deck/build" className="flex items-center gap-2"><Wand2 className="h-4 w-4 text-purple-400" /> Deck Master</Link></DropdownMenuItem>
                  <DropdownMenuItem asChild><Link to="/simulation" className="flex items-center gap-2"><Target className="h-4 w-4 text-emerald-400" /> Pitch Simulator</Link></DropdownMenuItem>
                  <DropdownMenuItem asChild><Link to="/investors" className="flex items-center gap-2"><Globe className="h-4 w-4 text-sky-400" /> Investor Database</Link></DropdownMenuItem>
                  <DropdownMenuItem asChild><Link to="/toolbox" className="flex items-center gap-2"><PieChart className="h-4 w-4 text-rose-400" /> Financial Workbench</Link></DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <Link to="/events" className="text-sm font-bold text-muted-foreground hover:text-foreground transition-all uppercase tracking-widest">
              VC Events
            </Link>
          </div>

          <button onClick={toggle} aria-label="Cycle theme"
            className="h-9 px-2 sm:px-3 rounded-[8px] flex items-center gap-1.5 border border-border/60 text-muted-foreground hover:text-foreground transition-all bg-secondary/30 shrink-0"
            title={`Theme: ${THEME_LABELS[theme]}`}>
            {theme === "light" ? <Sun className="h-4 w-4" />
              : theme === "dark" ? <Moon className="h-4 w-4" />
              : <Sun className="h-4 w-4" />}
            <span className="hidden sm:block text-[10px] font-black uppercase tracking-wider">{THEME_LABELS[theme]}</span>
          </button>
          <Link to="/login"
            className="hidden md:flex text-sm font-black px-5 py-2.5 rounded-[8px] text-muted-foreground border border-border/40 hover:text-foreground hover:border-border/80 transition-all">
            Log In
          </Link>
          <Link to="/login?signup=1"
            className="text-xs sm:text-sm font-black px-3.5 sm:px-6 py-2 sm:py-2.5 rounded-[8px] text-black transition-all active:scale-95 whitespace-nowrap shrink-0"
            style={{ background: "hsl(var(--accent))", boxShadow: "0 0 20px hsl(46 91% 53% / 0.3)" }}>
            Start Raising →
          </Link>
        </div>
      </nav>

      {/* ══════════════════════════════════════════════════════════════════
          HERO (Woven Light)
      ══════════════════════════════════════════════════════════════════ */}
      <WovenLightHero />

      {/* ══════════════════════════════════════════════════════════════════
          VC EVENTS FEATURED HUB
      ══════════════════════════════════════════════════════════════════ */}
      <section className="px-6 md:px-12 py-24 bg-background relative overflow-hidden border-b border-border/40">
        {/* Glow Effects */}
        <div className="absolute top-1/2 right-1/4 -translate-y-1/2 h-[400px] w-[400px] rounded-full bg-brand-500/5 blur-[100px] pointer-events-none" />
        <div className="max-w-6xl mx-auto relative z-10 space-y-12">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-[10px] font-black uppercase tracking-[0.2em] border border-border/40 text-muted-foreground bg-secondary/30">
                <Globe className="h-3 w-3 text-brand-500 animate-spin-slow" /> Ecosystem Networking
              </div>
              <h2 className="text-4xl md:text-5xl font-sans font-black leading-tight tracking-tight">
                Live <span className="text-brand-500">VC Mixers & Pitch Events</span> Database
              </h2>
              <p className="text-muted-foreground text-sm max-w-xl">
                Skip cold emails. Meet partners and active angels face-to-face. Real-time community events curated directly from Luma and regional venture pipelines.
              </p>
            </div>
            <Link to="/events" className="inline-flex items-center gap-2 text-sm font-black px-6 py-3 rounded-[8px] bg-brand-500 hover:bg-brand-600 text-black transition-all shrink-0 active:scale-95">
              Browse All Upcoming Events <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {/* Quick Preview cards of default events */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                title: "Nairobi Codex AI Hackathon & Networking",
                date: "June 12, 2026, 6:00 PM EAT",
                location: "Westlands, Nairobi, Kenya",
                vcs: "Antler East Africa, Savannah Fund, Google for Startups",
                category: "pitch"
              },
              {
                title: "Claude Developer Circle Meetup (Nairobi)",
                date: "June 28, 2026, 5:30 PM EAT",
                location: "Kilimani, Nairobi, Kenya",
                vcs: "Novastar Ventures, Chandaria Capital, TLcom Capital",
                category: "mixer"
              },
              {
                title: "Kigali Norrsken House Pitch Mixer",
                date: "July 05, 2026, 3:00 PM CAT",
                location: "Norrsken House Kigali, Rwanda",
                vcs: "Rwanda Innovation Fund, Angaza Capital, Norrsken House Kigali",
                category: "demo-day"
              }
            ].map((ev, i) => (
              <Card key={i} className="p-5 flex flex-col justify-between hover:border-brand-500/40 transition-all border border-border/80 bg-card/40 backdrop-blur-sm">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <Badge variant="outline" className="text-[9px] font-black uppercase tracking-wider bg-brand-500/5 text-brand-500 border-brand-500/10">
                      {ev.category}
                    </Badge>
                    <span className="text-[9px] text-muted-foreground uppercase font-black tracking-widest">Active</span>
                  </div>
                  <div>
                    <h3 className="font-sans font-bold text-base mb-1 line-clamp-1 text-foreground">{ev.title}</h3>
                    <p className="text-[11px] text-muted-foreground font-medium flex items-center gap-1">
                      <Globe className="h-3 w-3" /> {ev.location}
                    </p>
                  </div>
                  <div className="space-y-2 pt-1">
                    <p className="text-[11px] font-bold text-foreground/80">{ev.date}</p>
                    <div className="p-2 rounded bg-secondary/50 border text-[10px]">
                      <span className="font-black text-muted-foreground uppercase text-[8px] tracking-wider block mb-0.5">Key VCs</span>
                      <span className="font-bold text-foreground/80 line-clamp-1">{ev.vcs}</span>
                    </div>
                  </div>
                </div>
                <div className="mt-4 pt-3 border-t flex justify-end">
                  <Link to="/events" className="text-[11px] font-bold text-brand-500 hover:underline flex items-center gap-0.5">
                    View strategy tips <ChevronRight className="h-3 w-3" />
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════
          FEATURES (BENTO GRID)
      ══════════════════════════════════════════════════════════════════ */}
      <section className="px-6 md:px-12 py-20 bg-secondary/5 border-y border-border/40">
        <LandingFeaturesBento />
      </section>

      {/* ══════════════════════════════════════════════════════════════════
          TESTIMONIALS
      ══════════════════════════════════════════════════════════════════ */}
      <section className="px-6 md:px-12 py-28 bg-background relative overflow-hidden">
        {/* Glow Effects */}
        <div className="absolute top-1/2 left-1/4 -translate-y-1/2 h-[500px] w-[500px] rounded-full bg-[hsl(var(--accent))]/5 blur-[120px] pointer-events-none" />
        <div className="absolute top-1/2 right-1/4 -translate-y-1/2 h-[500px] w-[500px] rounded-full bg-primary/5 blur-[120px] pointer-events-none" />

        <div className="max-w-7xl mx-auto relative z-10">
          <div className="text-center space-y-4 mb-20">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-[10px] font-black uppercase tracking-[0.2em] border border-border/40 text-muted-foreground bg-secondary/30">
              <MessageSquare className="h-3 w-3" /> Founder Reviews
            </div>
            <h2 className="text-4xl md:text-6xl font-sans font-black leading-tight tracking-tight">
              Loved by founders raising <span className="text-accent">real capital.</span>
            </h2>
            <p className="text-muted-foreground text-sm max-w-2xl mx-auto">
              See how modern entrepreneurs utilize VenturePrep to command their investor conversations.
            </p>
          </div>

          <div className="h-[600px] overflow-hidden [mask-image:linear-gradient(to_bottom,transparent,black_10%,black_90%,transparent)]">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 h-full items-start">
              {testimonials.length > 0 ? (
                <>
                  <TestimonialsColumn
                    testimonials={testimonials.filter((_, i) => i % 3 === 0)}
                    duration={35}
                    className="flex flex-col h-full overflow-hidden"
                  />
                  <TestimonialsColumn
                    testimonials={testimonials.filter((_, i) => i % 3 === 1)}
                    duration={25}
                    className="flex flex-col h-full overflow-hidden hidden md:flex"
                  />
                  <TestimonialsColumn
                    testimonials={testimonials.filter((_, i) => i % 3 === 2)}
                    duration={40}
                    className="flex flex-col h-full overflow-hidden hidden lg:flex"
                  />
                </>
              ) : (
                <div className="col-span-3 text-center py-20 text-muted-foreground">
                  Loading testimonials...
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════
          FAQ
      ══════════════════════════════════════════════════════════════════ */}
      <section className="px-6 md:px-12 py-28 bg-secondary/5 border-t border-border/40">
        <div className="max-w-4xl mx-auto">
          <div className="text-center space-y-4 mb-16">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-[10px] font-black uppercase tracking-[0.2em] border border-border/40 text-muted-foreground bg-background">
              <BookOpen className="h-3 w-3" /> FAQs
            </div>
            <h2 className="text-4xl md:text-6xl font-sans font-black leading-tight">
              Common questions
            </h2>
            <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
              Everything you need to know before you start raising.
            </p>
          </div>
          <div className="space-y-3">
            {FAQ_ITEMS.map(item => (
              <FAQItem key={item.q} q={item.q} a={item.a} />
            ))}
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════
          FINAL CTA
      ══════════════════════════════════════════════════════════════════ */}
      {/* ══════════════════════════════════════════════════════════════════
          FINAL CTA
      ══════════════════════════════════════════════════════════════════ */}
      <section className="px-4 sm:px-6 md:px-12 py-16 sm:py-28 bg-background border-t border-border/40">
        <div className="max-w-5xl mx-auto">
          <div className="relative rounded-2xl sm:rounded-[4rem] overflow-hidden p-6 sm:p-16 md:p-24 text-center space-y-6 sm:space-y-8 border border-border/40"
               style={{ background: "linear-gradient(135deg, #0a0a0f 0%, #0f0c1a 100%)" }}>
            <div className="pointer-events-none absolute inset-0 opacity-20 blur-[120px]"
                 style={{ background: "radial-gradient(ellipse at center, hsl(46 91% 53% / 0.6), transparent 70%)" }} />
            <div className="pointer-events-none absolute top-0 left-0 right-0 h-px"
                 style={{ background: "linear-gradient(90deg, transparent, hsl(46 91% 53% / 0.4), transparent)" }} />
            <div className="relative z-10 space-y-4 sm:space-y-6">
              <h2 className="text-3xl sm:text-5xl md:text-7xl font-sans font-black leading-tight text-white tracking-tight">
                Ready to fundraise<br />
                <span style={{ background: "linear-gradient(135deg, hsl(46 91% 53%), hsl(36 100% 60%))", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
                  with clarity?
                </span>
              </h2>
              <p className="text-sm sm:text-lg text-white/50 max-w-2xl mx-auto leading-relaxed">
                Join 1,000+ founders using VenturePrep to find the right investors and close rounds faster than ever before.
              </p>
              <div className="max-w-md mx-auto relative pt-4">
                <div className="flex flex-col sm:flex-row gap-2 relative">
                  <Input
                    type="email"
                    placeholder="founder@startup.com"
                    value={waitlistEmail}
                    onChange={(e) => setWaitlistEmail(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && waitlistEmail.trim()) {
                        navigate(`/auth?signup=1&email=${encodeURIComponent(waitlistEmail.trim())}`);
                      }
                    }}
                    className="h-12 sm:h-14 md:h-16 px-5 sm:pl-6 sm:pr-40 rounded-xl sm:rounded-[2rem] bg-white/5 border-white/10 text-white placeholder:text-white/30 text-base sm:text-lg focus-visible:ring-accent"
                  />
                  <Button
                    className="sm:absolute sm:right-2 h-11 sm:h-10 md:h-12 px-6 rounded-xl sm:rounded-[1.5rem] text-black font-black bg-accent hover:bg-accent/90 shrink-0 w-full sm:w-auto"
                    onClick={() => navigate(waitlistEmail.trim() ? `/auth?signup=1&email=${encodeURIComponent(waitlistEmail.trim())}` : "/auth?signup=1")}
                  >
                    Join Waitlist
                  </Button>
                </div>
              </div>
              <p className="text-[12px] text-white/30 uppercase tracking-widest font-bold">
                Join the waitlist to get early access to our private beta.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════════════════
          FOOTER
      ══════════════════════════════════════════════════════════════════ */}
      <footer className="px-4 sm:px-6 md:px-12 pt-12 sm:pt-20 pb-12 border-t border-border/40 bg-background">
        <div className="max-w-7xl mx-auto">
          {/* Top row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-6 gap-8 sm:gap-12 pb-12 sm:pb-16 border-b border-border/30">
            {/* Brand */}
            <div className="sm:col-span-2 space-y-4">
              <Link to="/" className="hover:opacity-80 transition-opacity inline-block">
                <VenturePrepLogo size="md" />
              </Link>
              <p className="text-[13px] text-muted-foreground leading-relaxed max-w-xs">
                AI-powered fundraising intelligence built for African founders. From readiness to closed round.
              </p>
              <div className="flex items-center gap-3 pt-2">
                {["🇳🇬","🇰🇪","🇬🇭","🇿🇦","🇪🇬"].map((f, i) => (
                  <span key={i} className="text-lg">{f}</span>
                ))}
              </div>
            </div>

            {/* Product */}
            <div className="space-y-4">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground/60">Product</p>
              <ul className="space-y-3 text-[13px] text-muted-foreground">
                {[
                  { l: "Founder DNA", h: "/agent0" },
                  { l: "Deck Master", h: "/deck/build" },
                  { l: "Deck Doctor", h: "/deck/review" },
                  { l: "Pitch Simulator", h: "/simulation" },
                  { l: "Pitch Analysis", h: "/pitch" },
                ].map(item => <li key={item.l}><Link to={item.h} className="hover:text-foreground transition-colors">{item.l}</Link></li>)}
              </ul>
            </div>

            {/* Tools */}
            <div className="space-y-4">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground/60">Tools</p>
              <ul className="space-y-3 text-[13px] text-muted-foreground">
                {[
                  { l: "Investor Database", h: "/investors" },
                  { l: "Investor CRM", h: "/crm" },
                  { l: "Financial Workbench", h: "/toolbox" },
                  { l: "Founder Vault", h: "/project" },
                  { l: "Advisor Panel", h: "/advisors" },
                ].map(item => <li key={item.l}><Link to={item.h} className="hover:text-foreground transition-colors">{item.l}</Link></li>)}
              </ul>
            </div>

            {/* Solutions */}
            <div className="space-y-4">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground/60">Solutions</p>
              <ul className="space-y-3 text-[13px] text-muted-foreground">
                {[
                  { l: "Pre-Seed & Seed", h: "/solutions/pre-seed-and-seed" },
                  { l: "Seed to Series A", h: "/solutions/seed-to-series-a" },
                  { l: "Accelerators", h: "/solutions/accelerators" },
                  { l: "Incubators", h: "/solutions/incubators" },
                  { l: "Investors", h: "/solutions/investors" },
                ].map(item => <li key={item.l}><Link to={item.h} className="hover:text-foreground transition-colors">{item.l}</Link></li>)}
              </ul>
            </div>

            {/* Company */}
            <div className="space-y-4">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground/60">Company</p>
              <ul className="space-y-3 text-[13px] text-muted-foreground">
                {[
                  { l: "About", h: "/products" },
                  { l: "Advisors", h: "/advisors" },
                  { l: "Insights", h: "/insights" },
                  { l: "Pricing", h: "/products" },
                  { l: "Contact", h: "/contact" },
                ].map(item => <li key={item.l}><Link to={item.h} className="hover:text-foreground transition-colors">{item.l}</Link></li>)}
              </ul>
            </div>
          </div>

          {/* Bottom row */}
          <div className="pt-8 flex flex-col md:flex-row items-center justify-between gap-6 text-center md:text-left">
            <p className="text-[11px] text-muted-foreground/40 font-bold uppercase tracking-widest">
              © {new Date().getFullYear()} VenturePrep Africa Technologies. All rights reserved.
            </p>
            <div className="flex flex-wrap justify-center items-center gap-4 sm:gap-6 text-[11px] text-muted-foreground/40 font-bold uppercase tracking-widest">
              <Link to="/terms"   className="hover:text-muted-foreground transition-colors">Terms</Link>
              <Link to="/privacy" className="hover:text-muted-foreground transition-colors">Privacy</Link>
              <span>·</span>
              <span>Nairobi</span><span>·</span><span>Lagos</span><span>·</span><span>Cairo</span>
            </div>
          </div>
          <p className="text-[10px] text-muted-foreground/25 mt-6 max-w-3xl leading-relaxed text-center md:text-left">
            VenturePrep does not provide financial or investment advice and does not guarantee fundraising outcomes. We provide readiness tools, AI analysis, and investor intelligence to help founders prepare. No success fees charged. Not registered with any securities regulator.
          </p>
        </div>
      </footer>

      {/* ══════════════════════════════════════════════════════════════════
          CHAT BOT
      ══════════════════════════════════════════════════════════════════ */}
      <div className="fixed bottom-4 right-4 sm:bottom-8 sm:right-8 z-[200]">
        <div className="flex flex-col items-end gap-4">
          <AnimatePresence>
            {chatOpen && (
              <motion.div
                initial={{ opacity: 0, y: 16, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 16, scale: 0.95 }}
                className="w-[calc(100vw-32px)] sm:w-[360px] md:w-[380px] max-w-[380px] rounded-[8px] bg-card border border-border shadow-none flex flex-col overflow-hidden"
              >
                <div className="px-5 py-4 border-b border-border/40 flex items-center gap-3 bg-card">
                  <div className="h-11 w-11 rounded-full flex items-center justify-center font-black text-black text-lg shrink-0"
                       style={{ background: "hsl(var(--accent))" }}>V</div>
                  <div className="flex-1">
                    <h3 className="font-semibold text-foreground">Vee</h3>
                    <p className="text-[12px] text-muted-foreground flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 inline-block animate-pulse" /> Founder Guide · Online
                    </p>
                  </div>
                  <button onClick={() => setChatOpen(false)} className="h-8 w-8 rounded-full flex items-center justify-center hover:bg-muted text-muted-foreground">
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="h-[280px] overflow-y-auto p-5 space-y-4 bg-background">
                  {chatMsgs.map(m => (
                    <div key={m.id} className={cn("flex flex-col gap-1.5", m.role === "user" ? "items-end" : "items-start")}>
                      <div className={cn(
                        "max-w-[85%] px-4 py-3 rounded-[8px] text-[14px] leading-relaxed whitespace-pre-wrap",
                        m.role === "user"
                          ? "text-black rounded-br-sm font-semibold"
                          : "bg-muted text-foreground border border-border/40 rounded-bl-sm"
                      )} style={m.role === "user" ? { background: "hsl(var(--accent))" } : {}}>
                        {m.content}
                      </div>
                    </div>
                  ))}
                  {chatLoading && (
                    <div className="flex gap-1.5 px-4 py-3 rounded-[8px] rounded-bl-sm bg-muted border border-border/40 w-fit">
                      {[0, 150, 300].map(d => (
                        <span key={d} className="h-1.5 w-1.5 rounded-full bg-muted-foreground/60 animate-bounce" style={{ animationDelay: `${d}ms` }} />
                      ))}
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>
                <div className="px-5 pb-4 pt-2 bg-background border-t border-border/60 flex flex-col gap-3">
                  <div className="relative flex items-center bg-card border border-border hover:border-[hsl(var(--accent))]/40 focus-within:border-[hsl(var(--accent))]/60 transition-colors rounded-[8px] overflow-hidden">
                    <input
                      disabled={chatLoading}
                      value={chatInput}
                      onChange={e => setChatInput(e.target.value)}
                      onKeyDown={e => e.key === "Enter" && sendMsg()}
                      placeholder="Ask about fundraising…"
                      className="flex-1 bg-transparent border-none px-4 py-3 text-[14px] font-medium outline-none text-foreground placeholder:text-muted-foreground/60"
                    />
                    <button onClick={() => sendMsg()} disabled={chatLoading || !chatInput.trim()}
                      className="h-10 w-12 flex items-center justify-center disabled:opacity-30 transition-opacity"
                      style={{ color: "hsl(var(--accent))" }}>
                      <Send className="h-5 w-5" />
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => setChatOpen(o => !o)}
            aria-label="Toggle chat"
            className="h-14 w-14 rounded-full text-black flex items-center justify-center relative"
            style={{ background: "hsl(var(--accent))", boxShadow: "0 0 30px hsl(46 91% 53% / 0.5)" }}
          >
            <AnimatePresence mode="wait">
              {chatOpen
                ? <motion.span key="x" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}><X className="h-6 w-6" /></motion.span>
                : <motion.span key="b" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}><Bot className="h-6 w-6" /></motion.span>
              }
            </AnimatePresence>
            {!chatOpen && (
              <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-emerald-500 border-2 border-background animate-pulse" />
            )}
          </motion.button>
        </div>
      </div>
    </div>
  );
}
