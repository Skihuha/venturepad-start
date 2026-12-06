import { useState, useEffect, useRef } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import {
  Brain, Layers2, Target, AudioWaveform, Crown, Sparkles,
  ChevronRight, ChevronDown, ArrowLeft, BookOpen,
  CheckCircle2, Play, Lightbulb, AlertTriangle, Clock,
  Users, TrendingUp, Zap, HelpCircle, Copy, PieChart, Briefcase,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { motion, AnimatePresence } from "framer-motion";
import { isParked } from "@/lib/mvp";

// ── Agent Guide Data ──────────────────────────────────────────────────────────

// Guides for parked (post-MVP) features are kept but not shown: see lib/mvp.ts.
const ALL_GUIDES = [
  {
    id: "agent0",
    number: 0,
    label: "Founder DNA",
    icon: Brain,
    color: "text-primary",
    bg: "bg-primary/10",
    border: "border-primary/30",
    accent: "from-primary/10",
    path: "/agent0",
    tagline: "Psychological Readiness Assessment",
    what: "Agent 0 is your starting point. It conducts a deep psychological and strategic readiness assessment to understand who you are as a founder — your archetype, strengths, blind spots, and investor-readiness score across 8 key dimensions.",
    when: "Complete Agent 0 first, before using any other agent. Your Founder DNA report personalises all subsequent agents.",
    outcome: "A detailed founder archetype report with a 0–100 investor readiness score, dimensional scores, and a personalised action plan.",
    howTo: [
      {
        step: "Navigate to Agent 0",
        detail: "Click Agents → A0 · Founder DNA in the floating nav or sidebar. If you've never completed the assessment, you'll see the start screen.",
        tip: null,
      },
      {
        step: "Answer all questions honestly",
        detail: "The assessment has 40 questions across 8 dimensions: Market Insight, Team Strength, Financial Clarity, Product-Market Fit, Fundraising Readiness, Execution Speed, Resilience, and Communication. Average completion time: 12 minutes.",
        tip: "Don't overthink it — answer what's true TODAY, not aspirationally. The system is designed to surface honest gaps, not flatter you.",
      },
      {
        step: "Review your Founder DNA report",
        detail: "After submission your score appears with a dimensional breakdown, an archetype (e.g., Visionary Builder, Execution Machine, Strategic Connector), your top 3 strengths, and your 3 most urgent gaps.",
        tip: null,
      },
      {
        step: "Use the report as a roadmap",
        detail: "Every agent in VenturePrep is designed to address specific gaps from your DNA report. If Fundraising Readiness is your lowest score, use the Investor CRM to organize your campaign.",
        tip: "Share your archetype with your co-founder or advisor — it's a powerful conversation starter about team composition.",
      },
      {
        step: "Re-assess after 90 days",
        detail: "Your circumstances change. Come back quarterly to track your readiness score over time.",
        tip: null,
      },
    ],
    tips: [
      "Your vault must be saved for agents to use your company context as personalisation.",
      "The readiness score is a snapshot — it's meant to focus your effort, not define your potential.",
      "Investors ask about-founder qualities in every meeting. Your archetype language is a great reference.",
    ],
    faq: [
      { q: "Can I retake Agent 0?", a: "Yes — you can retake the assessment at any time. Your history is preserved and your score tracks over time." },
      { q: "Is my data private?", a: "Yes. Your Founder DNA report is private to your account and never shared without consent." },
      { q: "What is an archetype?", a: "A founder archetype is a distilled pattern of your natural strengths and working style — useful for self-awareness and for communicating with investors and co-founders." },
    ],
  },
  {
    id: "deck",
    number: 1,
    label: "Deck Master",
    icon: Layers2,
    color: "text-violet-400",
    bg: "bg-violet-400/10",
    border: "border-violet-400/30",
    accent: "from-violet-400/10",
    path: "/deck/build",
    tagline: "AI-Powered Pitch Deck Builder & Doctor",
    what: "Agent 1 is split into two sub-agents: the Deck Architect (builds your pitch deck from scratch using AI) and the Deck Doctor (reviews an existing deck slide-by-slide and gives you investor-grade feedback).",
    when: "Use Deck Architect first to get a professional deck built. Use Deck Doctor regularly as you iterate — before every investor meeting.",
    outcome: "A structured, investor-ready pitch deck with narrative coherence, supported by slide-level feedback with specific improvement actions.",
    howTo: [
      {
        step: "Choose: Build or Review",
        detail: "Navigate to Agents → A1 · Deck Master. You'll see two clear paths: 'Deck Architect' (build from scratch) and 'Deck Doctor' (review existing deck).",
        tip: null,
      },
      {
        step: "Deck Architect — Fill your company profile",
        detail: "The Architect needs: your problem statement, solution, target market, business model, traction metrics, team bios, and your funding ask. Fill these in the structured input form. The AI then generates a complete 10-slide deck narrative.",
        tip: "Use specific numbers. Don't write 'large market' — write '$4.2B TAM in Nigerian fintech.' Specificity makes the AI output much stronger.",
      },
      {
        step: "Deck Architect — Review and iterate",
        detail: "Review each generated slide. Click any slide to edit the text. Use the 'Riff' button to ask the AI to offer alternative angles for any slide.",
        tip: "The Hook slide and the Market slide are where most decks fail. Spend extra time on these two.",
      },
      {
        step: "Deck Doctor — Upload your deck",
        detail: "In Deck Doctor, upload your PDF or paste your deck content. The AI analyses each slide against investor criteria: clarity, specificity, narrative flow, and defensibility.",
        tip: null,
      },
      {
        step: "Deck Doctor — Implement feedback",
        detail: "For each slide, the Doctor gives a score (1-10) and specific actions. Focus on the red-flagged slides first. Each action item is directly actionable — no vague 'improve this' feedback.",
        tip: "Run Deck Doctor again after making changes. Iterate until all slides score above 7.",
      },
    ],
    tips: [
      "Keep your deck to 10-12 slides. Investors stop reading after 12.",
      "The Problem slide should make the investor feel the pain before you introduce your solution.",
      "Your team slide needs to answer 'Why are YOU the ones to solve this?' — credentials are secondary to relevance.",
    ],
    faq: [
      { q: "What slide order should I use?", a: "VenturePrep uses: Hook → Problem → Insight → Solution → Market → Business Model → Traction → Team → Ask → Appendix." },
      { q: "Can I export the deck?", a: "Yes — the Deck Architect exports to a structured format you can paste into Figma, Canva, or Google Slides." },
      { q: "How many times should I run Deck Doctor?", a: "At minimum once per major iteration. Many founders run it 3-5 times before a significant meeting." },
    ],
  },
  {
    id: "simulation",
    number: 2,
    label: "Investor Simulator",
    icon: Target,
    color: "text-emerald-400",
    bg: "bg-emerald-400/10",
    border: "border-emerald-400/30",
    accent: "from-emerald-400/10",
    path: "/simulation",
    tagline: "VC Interrogation Simulator",
    what: "Agent 2 simulates a live investor meeting — it plays the role of a senior VC partner asking the hardest questions about your startup. It scores your answers in real time and gives you a post-session debrief.",
    when: "Use the Simulator 1-2 weeks before any investor meeting. Run at least 3 sessions to get comfortable with hard questions.",
    outcome: "A scored simulation session with a full debrief: your strongest moments, your weak answers flagged, and suggested improvements for each weak response.",
    howTo: [
      {
        step: "Set your investor persona",
        detail: "Choose the type of investor you'll be meeting: Early-Stage VC, Corporate VC, Angel, or Government Fund. Each persona asks different types of questions with different priorities.",
        tip: "If you don't know which type you're meeting, default to Early-Stage VC — it's the most rigorous.",
      },
      {
        step: "Start the session",
        detail: "The simulator opens a conversation window. The VC persona introduces themselves and begins with a standard opening question. Respond as you would in a live meeting — don't hedge or be vague.",
        tip: "Treat every session as if it's a real meeting. Founders who practice under realistic pressure outperform those who wing it.",
      },
      {
        step: "Answer every question",
        detail: "The session has 12-18 questions across: your problem/solution, market sizing, competition, business model, team, financial projections, and the funding ask. Some questions are intentional pressure-tests.",
        tip: "Don't panic when the simulator interrupts or challenges your answer — that's intentional. Real investors do this to see how you react under pressure.",
      },
      {
        step: "Review your debrief",
        detail: "After the session, review the AI debrief: overall score, your strongest responses, the 3 questions you should revisit, and a suggested improvement for each flagged answer.",
        tip: null,
      },
      {
        step: "Re-run until you score 75+",
        detail: "A score of 75 or above means you can handle most investor meetings confidently. Continue iterating on the flagged areas.",
        tip: "Record yourself during sessions if you can. Watching your own answers is uncomfortable but highly revealing.",
      },
    ],
    tips: [
      "The hardest investor questions are almost always about: competition, defensibility, and 'why now?'",
      "Don't over-prepare a script — practice thinking on your feet instead.",
      "If you're unsure of a number in the simulation, say 'I'll get back to you on the exact figure' rather than guessing. Investors respect intellectual honesty.",
    ],
    faq: [
      { q: "How realistic is the simulation?", a: "The investor persona is calibrated on real VC behaviour patterns. It's not identical to every investor, but it covers the most common patterns and pressure points." },
      { q: "Can I simulate multiple investor types in one day?", a: "Yes — each simulation is independent. You can run back-to-back sessions with different personas." },
      { q: "Does the simulator use my deck?", a: "Yes — if you've built a deck through Agent 1, the simulator references it. Make sure your deck is saved." },
    ],
  },
  {
    id: "pitch",
    number: 3,
    label: "Pitch Master",
    icon: AudioWaveform,
    color: "text-brand-400",
    bg: "bg-brand-400/10",
    border: "border-brand-400/30",
    accent: "from-brand-400/10",
    path: "/pitch",
    tagline: "Pitch Delivery Coach",
    what: "Agent 3 is your pitch delivery coach. It analyses your pitch audio/video submission and gives you feedback on delivery: confidence, clarity, pacing, filler words, energy level, and persuasiveness.",
    when: "Use the Pitch Master after you have a solid deck and have done at least 2 simulation sessions. This is the final polish before real meetings.",
    outcome: "A delivery analysis report with: a confidence score, pacing analysis, filler word count, energy level, and specific improvement suggestions for your next pitch.",
    howTo: [
      {
        step: "Record your pitch",
        detail: "Deliver your 2-minute pitch as if you're in front of an investor. You can record via the in-app recorder or upload a video/audio file. Stand up if possible — it changes your voice projection.",
        tip: "Your pitch should answer in order: Who you are → What you do → Who it's for → The scale → The ask. Under 2 minutes.",
      },
      {
        step: "Submit for analysis",
        detail: "After recording, hit Submit. The AI analyses your audio for: speaking pace (ideal: 130-150 WPM), filler words (um, ah, like, basically), energy variation, and clarity of your core message.",
        tip: null,
      },
      {
        step: "Review your delivery report",
        detail: "Your report shows: overall confidence score, pace score, energy score, top 5 filler words to eliminate, your strongest moment, and your weakest moment with a specific suggestion.",
        tip: "The strongest founders usually have 3 things in common: high energy in the first 20 seconds, zero unnecessary qualifiers ('kind of', 'sort of', 'maybe'), and a clean, specific ask.",
      },
      {
        step: "Practice targeted improvements",
        detail: "Focus on one thing per recording session. If pacing is your issue, slow down and pause more. If filler words are the problem, use the pause-and-breathe method instead of filling silence.",
        tip: "Most founders deliver at 180+ WPM when nervous. Slow down — pausing for 1-2 seconds before answering a hard question reads as confidence, not hesitation.",
      },
      {
        step: "Re-record until score is 80+",
        detail: "Aim for a delivery score of 80 or above. This typically takes 4-6 practice sessions over 2 weeks.",
        tip: null,
      },
    ],
    tips: [
      "Start every pitch practice from a standing position. Your voice projection and energy follow your posture.",
      "Practise your ask out loud every single day. Saying it casually is different from saying it in front of money.",
      "Record yourself with your phone camera to check your body language. Most people are shocked by what they see.",
    ],
    faq: [
      { q: "What format should I record in?", a: "MP4 (video) or MP3/WAV (audio). The app also has a built-in browser recorder that works in Chrome and Safari." },
      { q: "Is my pitch recording stored?", a: "Yes — your recordings are stored securely in your account for future reference. You can delete them at any time." },
      { q: "Can I upload a pitch to an external audience?", a: "Not directly from VenturePrep, but you can download your recording and share it independently." },
    ],
  },
  {
    id: "diy",
    number: 4,
    label: "DIY King",
    icon: Crown,
    color: "text-brand-400",
    bg: "bg-brand-400/10",
    border: "border-brand-400/30",
    accent: "from-brand-500/10",
    path: "/diy",
    tagline: "Do It Yourself — LLM Enrichment Engine",
    what: "Agent 4 is your personal AI enrichment toolkit. It gives you two libraries: Skills (multi-step structured AI workflows you execute step-by-step in Claude, ChatGPT, or Gemini) and Prompts (single-use, precision instructions for immediate tasks). Together they make your LLM conversations dramatically more productive.",
    when: "Use the DIY King any time you're working independently on a founder task and want AI assistance that's more structured than asking a generic question.",
    outcome: "Completed founder tasks executed through world-class AI prompts — competitive analysis, investor research, content creation, strategic planning, and more.",
    howTo: [
      {
        step: "Choose: Skills or Prompts",
        detail: "The DIY King has two tabs. Skills are for complex, multi-step tasks (e.g., 'research my top 20 investors' is a 4-step skill). Prompts are for immediate, single-turn tasks (e.g., 'rewrite my value proposition').",
        tip: "Start with Skills if you're unsure — they're more structured and guide you step-by-step.",
      },
      {
        step: "Pick a skill or prompt for your current need",
        detail: "Use the search bar to find what you need by name, category, or task type. You can also browse by category: Fundraising, Research, Marketing, Operations, Product, or Thinking.",
        tip: "The 'For You' section surface skills ranked by relevance to your stage and gaps. Check there first.",
      },
      {
        step: "Open the skill or prompt",
        detail: "Click any skill card to see all steps. For prompts, the full prompt text is visible immediately with a Copy button. For skills, each step has its own expandable prompt.",
        tip: null,
      },
      {
        step: "Fill in the placeholders",
        detail: "Prompts and skills have template variables like {{company_name}}, {{stage}}, and {{sector}}. If your Founder Vault is complete, these are pre-filled. Otherwise, replace them manually before copying.",
        tip: "Always personalise the prompt with real specifics before pasting into your AI tool. Generic inputs produce generic outputs.",
      },
      {
        step: "Paste into Claude, ChatGPT, or Gemini",
        detail: "Copy the prompt and paste it into your preferred AI tool. For skills, complete step 1, paste the output back where the skill instructs, then paste step 2's prompt, and so on.",
        tip: "Create a new conversation for each skill session. Don't mix different skill workflows in the same chat thread — context pollution degrades output quality.",
      },
    ],
    tips: [
      "Treat skill prompts as templates, not scripts. Add specific context from your startup before every paste.",
      "The more specific your inputs, the more specific your AI output. Replace every placeholder.",
      "Save your best AI outputs somewhere (Notion, Google Docs). They compound over time into your company's knowledge base.",
    ],
    faq: [
      { q: "Which AI tool gives the best output?", a: "For analytical tasks (investor research, competitive analysis): Claude 3.5 Sonnet or GPT-4o. For writing and narrative (pitch story, content): Claude. For research synthesis: Gemini 1.5 Pro." },
      { q: "Can I use the prompts in other AI contexts like API calls?", a: "Yes — all prompts are plain text and work in any LLM context: web apps, API calls, or AI coding tools like Cursor." },
      { q: "Are the skills updated?", a: "Yes. The skills library is curated from top external repositories and VenturePrep research. New skills are added monthly." },
    ],
  },
  {
    id: "runway",
    number: 5,
    label: "Runway Calc",
    icon: TrendingUp,
    color: "text-rose-400",
    bg: "bg-rose-400/10",
    border: "border-rose-400/30",
    accent: "from-rose-400/10",
    path: "/runway",
    tagline: "Cash & Runway Projection Engine",
    what: "Agent 5 helps you calculate exactly how much time your startup has before running out of cash. It projects your survival date and tracks how your revenue growth offsets your burn rate.",
    when: "Update your Runway Calc monthly after your bank reconciliation. Use it to time your next fundraise — ideally starting 6 months before your cash-zero date.",
    outcome: "A 24-month cash projection chart, net burn analysis, and a 'Default Alive' status check to inform your growth strategy.",
    howTo: [
      {
        step: "Input current cash balance",
        detail: "Enter the total liquid capital available in your company bank accounts today.",
        tip: "Exclude restricted cash or money that is committed but not yet deployed.",
      },
      {
        step: "Log your Monthly Gross Burn",
        detail: "This is your total monthly outflow (salaries, AWS/Azure, office rent, marketing, etc.) before any revenue is applied.",
        tip: null,
      },
      {
        step: "Enter current Monthly Revenue",
        detail: "Your current Monthly Recurring Revenue (MRR) or average monthly billing.",
        tip: "Use Net Revenue (after platform fees/taxes) for the most accurate runway projection.",
      },
      {
        step: "Adjust Growth Rate",
        detail: "Estimate your Month-over-Month (MoM) revenue growth %. This demonstrates how scaling your sales reduces your dependence on investors.",
        tip: "Be conservative. 5-10% is healthy; 20%+ is high-growth territory.",
      },
      {
        step: "Analyze the 'Default Alive' status",
        detail: "If you never raise another cent, will you eventually reach profitability before you run out of cash? That is being 'Default Alive'. If not, you are 'Default Dead' and need to raise or pivot.",
        tip: "Investors pay a premium for 'Default Alive' startups because you are negotiating from a position of strength — you don't 'need' their money to survive.",
      },
    ],
    tips: [
      "Target at least 18-24 months of runway for high-growth startups.",
      "If your runway is < 6 months, pause all non-essential growth spending immediately.",
      "Revenue growth is the best anti-dilution strategy.",
    ],
    faq: [
      { q: "What is MoM Growth?", a: "Month-over-Month growth — the percentage increase in your revenue from one month to the next." },
      { q: "What is Gross vs Net Burn?", a: "Gross Burn is all the money you spend. Net Burn is the money you lose after your revenue pays for some of that spending." },
      { q: "Why 24 months?", a: "It typically takes 6 months to raise a round, and you want 18 months of 'focus time' to hit milestones before you start the next round." },
    ],
    scenarios: [
      {
        title: "The Pivot Decision",
        text: "A B2B SaaS startup noticed their burn was $50k but revenue was flat at $5k. They had $200k left (4 months). By using the Runway Calc, they realized they couldn't raise in time. They pivoted to a high-margin service model, cut burn to $15k, and extended runway to 12 months, eventually reaching 'Default Alive'."
      },
      {
        title: "The Aggressive Scale",
        text: "With 24 months of runway and 20% MoM growth, a fintech founder used the calculator to show investors that even without new funding, they would hit breakeven in 9 months. This 'Default Alive' status allowed them to negotiate a 2x higher valuation."
      }
    ]
  },
  {
    id: "dilution",
    number: 6,
    label: "Dilution Sim",
    icon: PieChart,
    color: "text-indigo-400",
    bg: "bg-indigo-400/10",
    border: "border-indigo-400/30",
    accent: "from-indigo-400/10",
    path: "/dilution",
    tagline: "Cap Table & Investment Modeling",
    what: "Agent 6 allows you to model exactly how much of your company you are giving away in your next round. It visualises post-money ownership and calculates the price-per-share for incoming investors.",
    when: "Use the Dilution Sim before signing any Term Sheet. Run multiple scenarios: 'Optimistic' (high valuation) and 'Floor' (minimum acceptable valuation).",
    outcome: "A post-money cap table visualization and a clear understanding of the percentage dilution for each existing shareholder.",
    howTo: [
      {
        step: "Set up your current Cap Table",
        detail: "Enter existing stakeholders (Founders, Angels, ESOP) and their current share counts.",
        tip: "If you don't have exact shares, use dummy numbers (e.g., 1M total) to get the correct percentage splits.",
      },
      {
        step: "Define the New Round terms",
        detail: "Enter your target Pre-Money Valuation and the Investment Amount you are seeking.",
        tip: "Pre-Money Valuation is what the company is worth BEFORE the check hits the bank.",
      },
      {
        step: "Observe the Post-Money Valuation",
        detail: "VenturePrep automatically calculates Post-Money (Pre-Money + Investment). This is the total valuation of the company after the deal.",
        tip: null,
      },
      {
        step: "Analyze ownership impact",
        detail: "Check the circular chart to see your new ownership level. A standard VC round typically dilutes founders by 10-25%.",
        tip: "If you are giving away more than 30% in a single round, you may be over-diluting. Try to justify a higher valuation or raise a smaller amount.",
      },
    ],
    tips: [
      "Founders should aim to own > 50% through Series A if possible.",
      "ESOP (Employee Stock Option Pool) is often expanded pre-money — it dilutes you, not the new investor.",
      "Valuation is vanity; Control and Liquidation Preference are sanity.",
    ],
    faq: [
      { q: "What is Pre-Money vs Post-Money?", a: "Pre-money is the value before investment. Post-money is Pre-money plus the investment amount." },
      { q: "What is a standard dilution?", a: "Early rounds usually take 10-20% of the company equity." },
      { q: "Does this handle Option Pools?", a: "This simulator uses simplified arithmetic — for advanced ESOP math and complex liquidation preferences, consult a lawyer or use Carta." },
    ],
    scenarios: [
      {
        title: "The 'Clean' Seed Round",
        text: "Founders own 100%. They raise $500k at a $4M pre-money. The Dilution Sim shows them owning 88.9% post-money. This is a very healthy start, leaving plenty of room for future rounds."
      },
      {
        title: "The Premature Option Pool Expansion",
        text: "Investors often ask for a 15% post-money option pool. By modeling this in the simulator, founders realized this effectively took their own ownership down by an extra 10% because the expansion happened pre-money. They negotiated a smaller 7% pool instead."
      }
    ]
  },
];
const AGENTS = ALL_GUIDES.filter((a) => !isParked(a.path));

// ── Table of Contents ─────────────────────────────────────────────────────────

function TableOfContents({ activeId, onSelect }: { activeId: string; onSelect: (id: string) => void }) {
  return (
    <nav className="sticky top-20 space-y-1.5">
      <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-3">Agents</p>
      {AGENTS.map(agent => {
        const Icon = agent.icon;
        const isActive = activeId === agent.id;
        return (
          <button
            key={agent.id}
            onClick={() => onSelect(agent.id)}
            className={cn(
              "w-full flex items-center gap-3 px-3 py-2.5 rounded-[8px] text-sm transition-all text-left",
              isActive
                ? "bg-primary text-primary-foreground font-bold"
                : "text-muted-foreground hover:text-foreground hover:bg-secondary/80 font-medium"
            )}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="truncate">A{agent.number} · {agent.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

// ── Agent Section ─────────────────────────────────────────────────────────────

function AgentSection({ agent }: { agent: (typeof AGENTS)[number] }) {
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const Icon = agent.icon;

  return (
    <section id={agent.id} className="scroll-mt-24 space-y-8">

      {/* Header */}
      <div className={cn(
        "relative overflow-hidden rounded-3xl border-2 p-8",
        agent.border,
        `bg-gradient-to-br ${agent.accent} to-transparent`
      )}>
        <div className="flex items-start gap-5">
          <div className={cn("p-4 rounded-[8px] shrink-0", agent.bg)}>
            <Icon className={cn("h-8 w-8", agent.color)} />
          </div>
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className={cn("text-xs font-black uppercase tracking-widest", agent.color)}>
                Agent {agent.number}
              </span>
              <span className="text-muted-foreground">·</span>
              <span className="text-xs text-muted-foreground font-medium">{agent.tagline}</span>
            </div>
            <h2 className="text-2xl font-black mb-2">{agent.label}</h2>
            <p className="text-sm text-muted-foreground leading-relaxed max-w-2xl">{agent.what}</p>
          </div>
        </div>
      </div>

      {/* When to use + Outcome */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-card border-2 border-border/50 rounded-[8px] p-5">
          <div className="flex items-center gap-2 mb-3">
            <Clock className="h-4 w-4 text-brand-400" />
            <p className="text-xs font-black uppercase tracking-wider text-brand-400">When to Use</p>
          </div>
          <p className="text-sm text-foreground/80 leading-relaxed">{agent.when}</p>
        </div>
        <div className="bg-card border-2 border-border/50 rounded-[8px] p-5">
          <div className="flex items-center gap-2 mb-3">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            <p className="text-xs font-black uppercase tracking-wider text-emerald-400">What You'll Get</p>
          </div>
          <p className="text-sm text-foreground/80 leading-relaxed">{agent.outcome}</p>
        </div>
      </div>

      {/* Step-by-step how to */}
      <div>
        <h3 className="font-black text-lg mb-4 flex items-center gap-2">
          <Play className="h-5 w-5 text-primary" />
          How to Use Agent {agent.number}
        </h3>
        <div className="space-y-3">
          {agent.howTo.map((s, i) => (
            <div key={i} className="bg-card border-2 border-border/40 rounded-[8px] p-5 flex gap-4">
              <div className="flex-shrink-0 w-9 h-9 rounded-[8px] bg-primary/10 text-primary flex items-center justify-center font-black text-sm">
                {i + 1}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-bold text-sm mb-1">{s.step}</p>
                <p className="text-sm text-muted-foreground leading-relaxed">{s.detail}</p>
                {s.tip && (
                  <div className="mt-3 flex items-start gap-2 bg-brand-500/5 border border-brand-500/15 rounded-[8px] p-3">
                    <Lightbulb className="h-3.5 w-3.5 text-brand-400 mt-0.5 shrink-0" />
                    <p className="text-xs text-brand-400/90 leading-relaxed">{s.tip}</p>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Pro tips */}
      <div>
        <h3 className="font-black text-lg mb-4 flex items-center gap-2">
          <Zap className="h-5 w-5 text-brand-400" />
          Pro Tips & Investor Recs
        </h3>
        <div className="space-y-2">
          {agent.tips.map((tip, i) => (
            <div key={i} className="flex items-start gap-3 bg-brand-500/5 border border-brand-500/10 rounded-[8px] p-4">
              <span className="text-brand-400 font-black text-sm shrink-0">→</span>
              <p className="text-sm text-foreground/80 leading-relaxed">{tip}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Real-Life Scenarios */}
      {agent.scenarios && (
        <div>
          <h3 className="font-black text-lg mb-4 flex items-center gap-2">
            <Lightbulb className="h-5 w-5 text-emerald-400" />
            Real-Life Scenarios
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {agent.scenarios.map((s, i) => (
              <div key={i} className="bg-emerald-500/5 border border-emerald-500/10 rounded-[8px] p-6 space-y-2">
                <h4 className="font-bold text-sm text-emerald-500 uppercase tracking-wide">{s.title}</h4>
                <p className="text-sm text-muted-foreground leading-relaxed italic">"{s.text}"</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* FAQ */}
      <div>
        <h3 className="font-black text-lg mb-4 flex items-center gap-2">
          <HelpCircle className="h-5 w-5 text-muted-foreground" />
          Quick FAQ
        </h3>
        <div className="space-y-2">
          {agent.faq.map((item, i) => (
            <div
              key={i}
              onClick={() => setOpenFaq(openFaq === i ? null : i)}
              className={cn(
                "bg-card border-2 rounded-[8px] cursor-pointer transition-all",
                openFaq === i ? "border-primary/30" : "border-border/40 hover:border-primary/20"
              )}
            >
              <div className="flex items-center justify-between gap-4 p-5">
                <p className="font-bold text-sm">{item.q}</p>
                {openFaq === i
                  ? <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0 rotate-180 transition-transform" />
                  : <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0 transition-transform" />}
              </div>
              <AnimatePresence>
                {openFaq === i && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden"
                  >
                    <p className="px-5 pb-5 text-sm text-muted-foreground leading-relaxed">{item.a}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ))}
        </div>
      </div>

      {/* CTA */}
      <div className="flex justify-center pt-2">
        <Button
          onClick={() => window.location.href = agent.path}
          className="gap-2 px-8 h-12 rounded-[8px] font-bold text-sm"
        >
          Open Agent {agent.number} — {agent.label}
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      <div className="h-px bg-border/30 mt-8" />
    </section>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function HowToGuide() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [activeId, setActiveId] = useState("agent0");
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});

  // Auto-scroll to agent from query param e.g. /guide?agent=deck
  useEffect(() => {
    const agentId = searchParams.get("agent");
    if (agentId) {
      setActiveId(agentId);
      setTimeout(() => {
        const el = document.getElementById(agentId);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 400);
    }
  }, [searchParams]);

  // Intersection observer for active section tracking
  useEffect(() => {
    const observer = new IntersectionObserver(
      entries => {
        entries.forEach(e => {
          if (e.isIntersecting) setActiveId(e.target.id);
        });
      },
      { rootMargin: "-20% 0px -60% 0px" }
    );
    AGENTS.forEach(a => {
      const el = document.getElementById(a.id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, []);

  const scrollTo = (id: string) => {
    setActiveId(id);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="max-w-6xl mx-auto w-full animate-fade-in pb-24">

      {/* ── Page Header ─────────────────────────────────────────────────── */}
      <div className="mb-10">
        <button
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-6 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>

        <div className="relative overflow-hidden rounded-3xl border-2 border-border/50 bg-gradient-to-br from-card to-primary/[0.03] p-10">
          <div className="absolute top-0 right-0 w-80 h-80 bg-primary/[0.04] rounded-full blur-3xl -translate-y-1/2 translate-x-1/4 pointer-events-none" />
          <div className="relative z-10">
            <div className="flex items-center gap-2 mb-4">
              <BookOpen className="h-5 w-5 text-primary" />
              <span className="text-xs font-black uppercase tracking-widest text-primary/70">Founder Guide</span>
            </div>
            <h1 className="font-sans text-3xl lg:text-4xl font-black mb-3">
              How to Use VenturePrep Agents
            </h1>
            <p className="text-muted-foreground text-base max-w-2xl leading-relaxed">
              A complete step-by-step guide to every agent and sub-agent in the VenturePrep platform.
              Select the agent you want help with from the sidebar, or scroll through to read everything.
            </p>
            <div className="flex flex-wrap gap-3 mt-6">
              {AGENTS.map(agent => {
                const Icon = agent.icon;
                return (
                  <button
                    key={agent.id}
                    onClick={() => scrollTo(agent.id)}
                    className={cn(
                      "inline-flex items-center gap-2 px-4 py-2 rounded-full border text-xs font-bold transition-all",
                      agent.border, agent.bg, agent.color,
                      "hover:scale-105"
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    A{agent.number} · {agent.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* ── Two-column layout ──────────────────────────────────────────── */}
      <div className="flex gap-8">

        {/* Sidebar TOC — sticky, desktop only */}
        <aside className="hidden lg:block w-56 shrink-0">
          <TableOfContents activeId={activeId} onSelect={scrollTo} />
        </aside>

        {/* Main content */}
        <main className="flex-1 min-w-0 space-y-16">
          {AGENTS.map(agent => (
            <AgentSection key={agent.id} agent={agent} />
          ))}
        </main>
      </div>
    </div>
  );
}
