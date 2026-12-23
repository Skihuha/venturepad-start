import { useParams, Link } from "react-router-dom";
import { Building2, Users, Target, CheckCircle2, ArrowRight, TrendingUp, Briefcase, Dna, FileSearch } from "@/components/icons";
import { VenturePrepLogo } from "@/components/ui/VenturePrepLogo";
import FloatingNav from "@/components/landing/FloatingNav";
import SectionWrapper from "@/components/landing/SectionWrapper";
import { SampleResult } from "@/components/tools/SampleResult";
import type { ToolSlug } from "@/lib/tools";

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
  /** The tool whose made-up sample shows what comes back. */
  sample?: ToolSlug;
}

// Only what VenturePrep does today (audited Dec 2026). No promises about raises, and no
// numbers we don't measure. Tool names match lib/tools.ts.
const DATA: Record<Demographic, SolutionData> = {
  "pre-seed-and-seed": {
    sample: "founder-dna",
    badge: "For pre-seed and seed founders",
    title: "Your first raise, with a co-founder beside you.",
    desc: "MyGee works on it with you: how investors will read you, what your deck is missing, and who to write to first.",
    pain: "Early on there isn't much data, so investors read the founder. Knowing what they'll question lets you answer it before they ask.",
    tools: [
      { id: 1, title: "Founder DNA", desc: "Free. What kind of founder you are, how investors will read you, and how to answer it.", icon: Dna },
      { id: 2, title: "Deck Doctor", desc: "Every slide read the way an investor would, with new wording for the weak ones.", icon: FileSearch },
      { id: 3, title: "Pitch Simulator", desc: "Practise with a fictional investor who pushes on your numbers, then see where you lost them.", icon: Target },
      { id: 4, title: "Investor Match", desc: "Funds that back your sector, stage and country, and why each one fits.", icon: Users },
    ],
    steps: [
      { step: "01", title: "Do your Founder DNA", desc: "A few minutes of everyday questions. You see how investors will read you and what they'll ask." },
      { step: "02", title: "Bring your deck", desc: "Your gift includes 2 deck reviews. Fix the weak slides, then check it again." },
      { step: "03", title: "Practise, then write to investors", desc: "Two pitch practices and two investor profiles are in your gift too." },
    ],
    footer_cta: "Start with Founder DNA. It's free.",
  },
  "seed-to-series-a": {
    sample: "deck-doctor",
    badge: "For seed to Series A founders",
    title: "Your deck is done. Let's test it before they do.",
    desc: "At this stage investors go through your numbers line by line. Go through them with MyGee first.",
    pain: "A question you haven't prepared for is easier to face in practice than in the partner meeting.",
    tools: [
      { id: 1, title: "Deck Doctor", desc: "A score for each slide, what an investor would question, and the slides they'd expect to see.", icon: FileSearch },
      { id: 2, title: "Pitch Simulator", desc: "Hard follow-up questions on your numbers, and a scorecard at the end.", icon: Target },
      { id: 3, title: "Deal Room", desc: "Each clause of a term sheet in plain words, what to push back on, and your dilution.", icon: TrendingUp },
      { id: 4, title: "Data rooms", desc: "One link per investor from your Founder Vault. You see when it's opened.", icon: Briefcase },
    ],
    steps: [
      { step: "01", title: "Upload your deck", desc: "See what an investor would question, slide by slide." },
      { step: "02", title: "Practise the hard questions", desc: "Pick the kind of investor you're about to meet and go again until your answers hold." },
      { step: "03", title: "Share your data room", desc: "Put your documents in the Founder Vault and send each investor their own link." },
    ],
    footer_cta: "Bring your deck. Your gift includes 2 reviews.",
  },
  "incubators": {
    sample: "deck-doctor",
    badge: "For incubators",
    title: "See where every founder in your cohort stands.",
    desc: "Invite your founders, run sessions, and see each one's readiness in one portal, so mentors know where to spend their time.",
    pain: "",
    tools: [
      { id: 1, title: "Single-use invites", desc: "One link per founder, tied to their email address.", icon: Users },
      { id: 2, title: "Readiness in one view", desc: "Each founder's score from their Founder DNA, deck and pitch practice.", icon: CheckCircle2 },
      { id: 3, title: "Cohort sessions", desc: "Run sessions for your founders, with a seat limit.", icon: Building2 },
      { id: 4, title: "The founder tools", desc: "Founder DNA, Deck Doctor, Pitch Simulator and the rest, for each founder.", icon: Target },
    ],
    steps: [
      { step: "01", title: "Talk to us", desc: "We set your programme up with you." },
      { step: "02", title: "Invite your founders", desc: "Each one starts with Founder DNA." },
      { step: "03", title: "Follow their progress", desc: "Scores move as founders fix their decks and practise." },
    ],
    footer_cta: "Bring your cohort.",
  },
  "accelerators": {
    sample: "simulator",
    badge: "For accelerators",
    title: "Get your cohort ready before demo day.",
    desc: "Your founders practise and fix their decks with MyGee during the programme. You see each one's readiness in one portal.",
    pain: "",
    tools: [
      { id: 1, title: "Readiness in one view", desc: "Each founder's score from their Founder DNA, deck and pitch practice.", icon: CheckCircle2 },
      { id: 2, title: "Pitch practice", desc: "Founders rehearse with fictional investors and see where they lost the room.", icon: Target },
      { id: 3, title: "Deck reviews", desc: "The first read is done before your mentors open the deck.", icon: FileSearch },
      { id: 4, title: "Cohort sessions", desc: "Run sessions for your founders, with a seat limit.", icon: Building2 },
    ],
    steps: [
      { step: "01", title: "Talk to us", desc: "We set your programme up with you." },
      { step: "02", title: "Invite your founders", desc: "Single-use links, one per founder." },
      { step: "03", title: "Follow their progress", desc: "See who's ready for demo day and who needs a mentor." },
    ],
    footer_cta: "Bring your cohort.",
  },
  "investors": {
    badge: "For investors",
    title: "African rounds and founders that fit your thesis.",
    desc: "Tell MyGee what you back. See the startup rounds that fit, who led them, and founders who chose to be found.",
    pain: "",
    tools: [
      { id: 1, title: "Rounds that fit", desc: "Recent startup rounds in your sectors, places and stages, and why each one fits.", icon: Target },
      { id: 2, title: "Founders who opted in", desc: "Ranked by your thesis. They stay anonymous until they accept your request.", icon: Users },
      { id: 3, title: "The market", desc: "Deals, lead investors and co-investors, each with the article it came from.", icon: TrendingUp },
      { id: 4, title: "Email alerts", desc: "New rounds that fit, daily or weekly.", icon: Briefcase },
    ],
    steps: [
      { step: "01", title: "Create your account", desc: "We check investor accounts by hand, usually within 48 hours." },
      { step: "02", title: "Set your thesis", desc: "In your own words. You can change it any time." },
      { step: "03", title: "See what fits", desc: "Save companies, keep a pipeline and ask for introductions." },
    ],
    footer_cta: "See what fits your thesis.",
  },
  "default": {
    sample: "founder-dna",
    badge: "VenturePrep",
    title: "You don't have to build it alone.",
    desc: "MyGee, your co-founder, works with you on your pitch, your deck, your investors and your applications.",
    pain: "",
    tools: [],
    steps: [],
    footer_cta: "Start with Founder DNA. It's free.",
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
            <h1 className="font-sans font-black text-4xl md:text-6xl leading-tight tracking-tight">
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
                to="/login?signup=1"
                className="inline-flex items-center gap-2 px-8 py-4 rounded-[8px] bg-accent text-black font-black text-base shadow-none shadow-gold/20 hover:scale-105 transition-all"
              >
                Get started free <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/"
                className="inline-flex items-center gap-2 px-8 py-4 rounded-[8px] border border-border/60 font-black text-base hover:bg-secondary transition-all"
              >
                Back to the homepage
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
                      <h2 className="font-bold text-base leading-tight mb-1">{t.title}</h2>
                      <p className="text-sm text-muted-foreground leading-relaxed">{t.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </SectionWrapper>

      {/* ── Proof: a marked sample, or for investors the real public data ── */}
      <div className="px-6 md:px-12 pb-20 max-w-3xl mx-auto">
        {data.sample ? <SampleResult slug={data.sample} /> : (
          <section className="rounded-2xl border border-border p-5 space-y-2" data-testid="solutions-real-data">
            <h2 className="text-xl font-bold">See it before you sign up</h2>
            <p className="text-sm text-muted-foreground">Recent African startup rounds are open to everyone, each from a published article.</p>
            <Link to="/africa-funding" className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-accent">See recent rounds <ArrowRight className="h-4 w-4" /></Link>
          </section>
        )}
      </div>

      {/* ── First week walkthrough ──────────────────────────────────────── */}
      {data.steps.length > 0 && (
        <section className="px-6 md:px-12 py-24 bg-secondary/20 border-y border-border/30">
          <div className="max-w-5xl mx-auto space-y-16">
            <div className="space-y-4">
              <p className="text-xs font-black uppercase tracking-[0.3em] text-accent">How it starts</p>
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
            to="/login?signup=1"
            className="inline-flex items-center gap-2 px-10 py-5 rounded-[8px] bg-accent text-black font-black text-lg shadow-none shadow-gold/20 hover:scale-105 transition-all"
          >
            Create your account <ArrowRight className="h-5 w-5" />
          </Link>
          <p className="text-sm text-muted-foreground">Free to start. No payment needed.</p>
        </div>
      </footer>
    </div>
  );
}
