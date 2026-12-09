import { useParams, Link } from "react-router-dom";
import { Building2, Users, Target, AudioWaveform, CheckCircle2, ArrowRight, TrendingUp, Briefcase, Dna, FileSearch, Presentation } from "@/components/icons";
import { VenturePrepLogo } from "@/components/ui/VenturePrepLogo";
import FloatingNav from "@/components/landing/FloatingNav";
import SectionWrapper from "@/components/landing/SectionWrapper";

type Demographic = "pre-seed-and-seed" | "seed-to-series-a" | "incubators" | "accelerators" | "investors" | "default";

interface ToolItem { id: number; title: string; desc: string; icon: any; }
interface StepItem { step: string; title: string; desc: string; }
interface SolutionData {
  badge: string;
  title: string;
  desc: string;
  pain: string;
  tools: ToolItem[];
  steps: StepItem[];
  footer_cta: string;
}

const DATA: Record<Demographic, SolutionData> = {
  "pre-seed-and-seed": {
    badge: "For Early-Stage Founders",
    title: "Turn a good idea into a fundable story.",
    desc: "Most early rejections aren't about the idea — they're about the founder's ability to frame it for an investor audience. VenturePrep gives you a structured path from raw vision to investor-ready narrative.",
    pain: "You have conviction. What you don't yet have is the language investors expect — a defensible market, a clear thesis, a reason why you specifically win. That gap is what we close.",
    tools: [
      { id: 1, title: "Know Where You Stand First", desc: "Founder DNA is 14 questions, about 8 minutes, free. You get a score against what investors at your stage check, whether to raise now, and a clear starting point. No guessing about what to fix first.", icon: Dna },
      { id: 2, title: "Build Your First Deck", desc: "Deck Master walks you through each slide with structured agent prompts built on your specific context. The output speaks investor language — not just bullets inside a template.", icon: Presentation },
      { id: 3, title: "Hear the Objections Before the Meeting", desc: "Pitch Simulator puts you in front of a simulated early-stage investor. You'll hear the exact questions they ask and rehearse your answers until they land naturally and without hesitation.", icon: Target },
      { id: 4, title: "Know Who to Approach", desc: "Browse 5,000+ investor profiles active in Africa, filtered by stage, sector, and geography. Know who fits your round before you send a single email or request a single warm intro.", icon: Users },
    ],
    steps: [
      { step: "01", title: "Complete Founder DNA", desc: "About 8 minutes. Describe your startup, stage, team and what the money is for. Receive a score against what investors at your stage check, whether to raise now, and the questions investors will ask you." },
      { step: "02", title: "Fix Your Narrative", desc: "Use your gap report to run targeted prompts in Deck Master. Rebuild the specific slides that need the most work, informed by what investors actually scrutinise at your stage." },
      { step: "03", title: "Simulate Before You Pitch", desc: "Run a full investor simulation before any real meeting. Hear every objection. Prepare every answer. Repeat until you stop hesitating mid-sentence." },
    ],
    footer_cta: "Start with Founder DNA: about 8 minutes to know whether to raise now.",
  },
  "seed-to-series-a": {
    badge: "For Growth-Stage Founders",
    title: "Your deck is done. Now make it investor-grade.",
    desc: "Series A is where narrative precision separates fundable companies from well-run ones. You need your pitch to hold up under institutional scrutiny — every number, every assumption, every slide.",
    pain: "Traction isn't enough. Series A investors are evaluating whether you understand your business well enough to deploy large capital. That requires a level of narrative precision most founders underestimate until they're already in the room.",
    tools: [
      { id: 1, title: "Slide-by-Slide Forensics", desc: "Deck Doctor runs institutional-grade analysis on your existing deck. Every slide gets scored. Every weak assumption gets flagged. You see exactly what a Series A partner sees — before they do.", icon: FileSearch },
      { id: 2, title: "Hard Q&A Pressure Testing", desc: "Pitch Simulator generates the specific questions your target funds ask — unit economics challenges, market sizing pressure, team credibility questions. Run it until you stop hesitating.", icon: Target },
      { id: 3, title: "Financial Narrative Defence", desc: "Use the DIY King agent set to stress-test your TAM methodology, unit economics, and growth projections. Build a defensible second layer behind every number before a partner calls it out.", icon: TrendingUp },
      { id: 4, title: "Advisor Pressure Session", desc: "Book a live 1:1 with an advisor who has sat on the other side of the table. Let them challenge your thesis before a Series A partner does it in a room full of people.", icon: Users },
    ],
    steps: [
      { step: "01", title: "Upload Your Existing Deck", desc: "Deck Doctor analyses your materials immediately. Within minutes you have a gap report ranked by investor impact — sorted by what will cost you the deal first." },
      { step: "02", title: "Run the Hard Simulation", desc: "Choose your target fund type. Run a full simulation. Hear their specific objections. Practice until your answers are automatic and your delivery doesn't waver under pressure." },
      { step: "03", title: "Rebuild the Numbers", desc: "Use DIY King to reconstruct your financial assumptions with source-able, bottom-up logic. Arrive at your next meeting with numbers you can defend from first principles." },
    ],
    footer_cta: "Upload your deck and get your gap report in minutes.",
  },
  "incubators": {
    badge: "For Startup Incubators",
    title: "Give every cohort founder a genuine edge.",
    desc: "Your job is to produce fundable companies. VenturePrep standardises readiness measurement across your cohort — so your mentors focus on high-value coaching, not repetitive first-pass pitch reviews.",
    pain: "Mentors spend the majority of their time correcting the same basic pitch mistakes across cohorts. Standardising the baseline review frees them to work on the things that genuinely differentiate one startup from another.",
    tools: [
      { id: 1, title: "Cohort Readiness Baseline", desc: "Mandate Founder DNA assessments at intake. Every founder gets gets a readiness score. You see who is ready, who needs work, and where to direct your program resources from day one.", icon: Dna },
      { id: 2, title: "Self-Serve Pitch Review", desc: "Deck Doctor handles the first-pass review for every founder — freeing your mentors for strategic coaching instead of slide structure corrections and grammar edits.", icon: FileSearch },
      { id: 3, title: "Demo Day Rehearsal Infrastructure", desc: "Every founder runs structured simulation sessions before Demo Day. Delivery, confidence, and objection handling — all tracked and measurably improved before investors enter the room.", icon: AudioWaveform },
      { id: 4, title: "Investor Network at Graduation", desc: "Give your graduating cohort immediate access to 5,000+ investors active in Africa, matched by sector and stage — at the exact moment they need to activate their network.", icon: Target },
    ],
    steps: [
      { step: "01", title: "Set Up Your Cohort", desc: "Share a cohort link. Founders complete Founder DNA in their first week. You receive a full readiness dashboard — every founder scored, every gap visible, from the start of your program." },
      { step: "02", title: "Track Progress Weekly", desc: "Monitor each founder's score improvement across dimensions. Redirect mentor time to the gaps that are most likely to cost them on Demo Day." },
      { step: "03", title: "Demo Day Clearance", desc: "Set a minimum simulation score as your graduation threshold. Every founder has rehearsed 20+ times and handled institutional objections before the room fills with investors." },
    ],
    footer_cta: "Talk to us about a cohort license for your program.",
  },
  "accelerators": {
    badge: "For High-Growth Accelerators",
    title: "Your follow-on rate is your reputation. Protect it.",
    desc: "Institutional investors judge your accelerator by the quality of companies you graduate. VenturePrep ensures your cohort arrives at Demo Day investor-ready — not just product-ready.",
    pain: "Demo Day is not the time to discover that a founder cannot defend their unit economics or has never handled aggressive due diligence questions. That preparation has to happen before the room is full.",
    tools: [
      { id: 1, title: "Pre-Investor Due Diligence", desc: "Deck Doctor auto-analyses every cohort deck for red flags and weak spots before investors see them. Fix what is broken on your timeline, not theirs.", icon: CheckCircle2 },
      { id: 2, title: "Stage Presence Coaching", desc: "Video Pitch analysis scores delivery, pacing, and confidence. Every founder gets objective, data-backed feedback on how they present — not just what they say.", icon: AudioWaveform },
      { id: 3, title: "Institutional Pressure Simulation", desc: "Pitch Simulator generates Series A-calibre questions so founders are not blindsided by aggressive due diligence. Run it weekly throughout your program cycle.", icon: Target },
      { id: 4, title: "Curated Follow-On Matching", desc: "Match your graduating founders with the right follow-on investors based on their sector, stage, and business model — not just geography or personal networks.", icon: Building2 },
    ],
    steps: [
      { step: "01", title: "Cohort Intake Assessment", desc: "All founders complete Founder DNA. You see every readiness score and know exactly which founders need intensive support before Demo Day — from the very first week of your program." },
      { step: "02", title: "Weekly Simulation Cadence", desc: "Schedule weekly simulation sessions. Track improvement. Flag founders who are not progressing before it is too late to meaningfully change their trajectory." },
      { step: "03", title: "Demo Day Clearance Protocol", desc: "Every founder must pass a full simulation review before Demo Day. Delivery, narrative substance, and objection handling — all measured, all improved, all on record." },
    ],
    footer_cta: "Talk to us about an accelerator partnership.",
  },
  "investors": {
    badge: "For VCs and Angels",
    title: "Better prepared founders mean better investments.",
    desc: "VenturePrep normalises deal flow quality by ensuring founders complete structured self-assessment before they reach your inbox. You spend your time on prepared founders — not coaching basic pitch hygiene.",
    pain: "Most of the time in early partner meetings goes to correcting gaps the founder should have identified before the meeting. Founder DNA assessments surface those gaps so your first conversation can skip straight to the questions that actually matter.",
    tools: [
      { id: 1, title: "Standardised Founder Assessment", desc: "Have inbound founders complete Founder DNA before a first call. You receive their readiness report — score and top gaps — before the meeting even starts.", icon: CheckCircle2 },
      { id: 2, title: "Portfolio Preparation Support", desc: "Offer VenturePrep to your active portfolio as immediate operational support. Every founder gets structured preparation for their next round without consuming your team's bandwidth.", icon: Briefcase },
      { id: 3, title: "Smarter Due Diligence Questions", desc: "Founder DNA surfaces the blind spots founders have not addressed. Use those findings to structure your partner meeting questions and reach the material issues faster.", icon: Dna },
      { id: 4, title: "Ecosystem Sourcing Signal", desc: "Track which founders in your pipeline actively improve their readiness scores over time. The ones who do the work signal the operational discipline worth backing.", icon: TrendingUp },
    ],
    steps: [
      { step: "01", title: "Set Your Intake Requirement", desc: "Add Founder DNA completion to your inbound screening criteria. Founders who complete it arrive with a structured readiness report ready for your review — before the first meeting." },
      { step: "02", title: "Review Before Every Meeting", desc: "See their score, their top gaps, and the narrative they have built. Arrive at every meeting with the questions that actually matter — not the ones that surface the obvious." },
      { step: "03", title: "Support the Ones You Back", desc: "Add VenturePrep access to your standard portfolio support package. Founders use it to prepare for every subsequent raise — reducing time-to-close on follow-on rounds." },
    ],
    footer_cta: "Talk to us about institutional access for your portfolio.",
  },
  "default": {
    badge: "VenturePrep Solutions",
    title: "Built for every stage of the founder journey.",
    desc: "Whether you are validating an idea, raising your first round, or preparing for institutional capital — VenturePrep provides the structured preparation that closes the gap between where you are and where investors need you to be.",
    pain: "",
    tools: [],
    steps: [],
    footer_cta: "Start building your fundraising readiness today.",
  }
};

export default function SolutionsPage() {
  const { audience } = useParams<{ audience: string }>();
  const currentKey = (audience && DATA[audience as Demographic]) ? (audience as Demographic) : "default";
  const data = DATA[currentKey];

  return (
    <div className="min-h-screen bg-background text-foreground font-sans overflow-x-hidden selection:bg-accent selection:text-black">
      <FloatingNav />

      {/* ── Top Navbar ─────────────────────────────────────────────────── */}
      <nav className="fixed top-0 left-0 right-0 z-50 h-[80px] flex items-center justify-between px-6 md:px-12 border-b border-border/40 bg-background/80 backdrop-blur-xl">
        <Link to="/" className="hover:opacity-80 transition-opacity" aria-label="Home">
          <VenturePrepLogo size="md" />
        </Link>
        <div className="flex items-center gap-4">
          <Link
            to="/login"
            className="text-sm font-black px-6 py-3 rounded-[8px] text-black bg-accent hover:opacity-90 shadow-none shadow-gold/30 transition-all"
          >
            Get Started
          </Link>
        </div>
      </nav>

      {/* ── Hero ───────────────────────────────────────────────────────── */}
      <SectionWrapper id="hero" className="pt-40 pb-20 px-6 md:px-12 max-w-7xl mx-auto">
        <div className="flex flex-col lg:flex-row gap-16 items-start">

          {/* Left: headline + pain + CTA */}
          <div className="flex-1 space-y-8">
            <div className="inline-flex items-center px-4 py-2 rounded-full text-xs font-black uppercase tracking-widest border border-accent/40 text-accent bg-accent/5">
              {data.badge}
            </div>
            <h1 className="font-sans font-black text-5xl md:text-6xl leading-tight tracking-tight">
              {data.title}
            </h1>
            <p className="text-xl text-muted-foreground leading-relaxed max-w-xl">
              {data.desc}
            </p>
            {data.pain && (
              <div className="p-6 rounded-[8px] border border-accent/20 bg-accent/5">
                <p className="text-base text-foreground/80 leading-relaxed">
                  {data.pain}
                </p>
              </div>
            )}
            <div className="flex flex-wrap gap-4 pt-2">
              <Link
                to="/login"
                className="inline-flex items-center gap-2 px-8 py-4 rounded-[8px] bg-accent text-black font-black text-base shadow-none shadow-gold/20 hover:scale-105 transition-all"
              >
                Get started free <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/"
                className="inline-flex items-center gap-2 px-8 py-4 rounded-[8px] border border-border/60 font-black text-base hover:bg-secondary transition-all"
              >
                See all solutions
              </Link>
            </div>
          </div>

          {/* Right: tools card */}
          {data.tools.length > 0 && (
            <div className="flex-1 w-full relative">
              <div className="absolute inset-0 bg-accent/5 blur-[120px] rounded-full pointer-events-none" />
              <div className="bg-card/40 backdrop-blur-2xl border border-border/40 p-8 rounded-[2.5rem] shadow-none space-y-2 relative">
                <p className="text-xs font-black uppercase tracking-[0.3em] text-muted-foreground mb-6">What's inside</p>
                {data.tools.map((t, idx) => (
                  <div
                    key={idx}
                    className="flex gap-4 p-4 rounded-[8px] hover:bg-muted/50 transition-colors border border-transparent hover:border-border/40 group"
                  >
                    <div className="h-10 w-10 rounded-[8px] bg-accent/10 flex items-center justify-center shrink-0 group-hover:bg-accent/20 transition-colors">
                      <t.icon className="h-5 w-5 text-accent" />
                    </div>
                    <div>
                      <h4 className="font-bold text-base leading-tight mb-1">{t.title}</h4>
                      <p className="text-sm text-muted-foreground leading-relaxed">{t.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </SectionWrapper>

      {/* ── First week walkthrough ──────────────────────────────────────── */}
      {data.steps.length > 0 && (
        <section className="px-6 md:px-12 py-24 bg-secondary/20 border-y border-border/30">
          <div className="max-w-5xl mx-auto space-y-16">
            <div className="space-y-4">
              <p className="text-xs font-black uppercase tracking-[0.3em] text-accent">Your first week</p>
              <h2 className="font-sans font-black text-4xl md:text-5xl leading-tight">What happens when you sign up</h2>
            </div>
            <div className="grid md:grid-cols-3 gap-10">
              {data.steps.map((s) => (
                <div key={s.step} className="space-y-4">
                  <div className="h-12 w-12 rounded-[8px] border border-accent/30 bg-accent/10 flex items-center justify-center shrink-0">
                    <span className="font-sans font-black text-accent text-sm">{s.step}</span>
                  </div>
                  <h3 className="font-bold text-xl">{s.title}</h3>
                  <p className="text-muted-foreground leading-relaxed text-[15px]">{s.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── Footer CTA ─────────────────────────────────────────────────── */}
      <footer className="px-6 md:px-12 py-32 border-t border-border/40 text-center bg-background">
        <div className="max-w-2xl mx-auto space-y-8">
          <h2 className="font-sans font-black text-3xl md:text-5xl leading-tight">{data.footer_cta}</h2>
          <Link
            to="/login"
            className="inline-flex items-center gap-2 px-10 py-5 rounded-[8px] bg-accent text-black font-black text-lg shadow-none shadow-gold/20 hover:scale-105 transition-all"
          >
            Create your account <ArrowRight className="h-5 w-5" />
          </Link>
          <p className="text-sm text-muted-foreground">Free to start. No credit card required.</p>
        </div>
      </footer>
    </div>
  );
}
