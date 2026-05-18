import { useState, useMemo } from "react";
import {
  BookOpen,
  Search,
  Copy,
  CheckCircle,
  Clock,
  Zap,
  Target,
  TrendingUp,
  Users,
  Lightbulb,
  BarChart3,
  Star,
  ChevronDown,
  ChevronUp,
  X,
  Presentation,
  Calculator,
  Scale,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuthStore } from "@/stores/auth-store";
import { useToast } from "@/components/ui/use-toast";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";

// ── Types ──────────────────────────────────────────────────────────────────────

type WorkflowType = "daily" | "weekly" | "milestone";
type DifficultyType = "easy" | "medium" | "hard";
type TagType = "for_profit" | "nonprofit";
type CategoryType =
  | "Daily Ops"
  | "Fundraising"
  | "Market Research"
  | "GTM Strategy"
  | "Pitch Deck"
  | "Financial Modeling"
  | "Team Building"
  | "AI & Product"
  | "Legal";

interface Prompt {
  id: string;
  category: CategoryType;
  workflow: WorkflowType;
  title: string;
  outcome: string;
  time: string;
  difficulty: DifficultyType;
  content: string;
  tags: TagType[];
  pinned: boolean;
}

// ── Category config ────────────────────────────────────────────────────────────

const CATEGORY_CONFIG: Record<
  CategoryType,
  { color: string; dot: string; icon: React.ElementType }
> = {
  "Daily Ops": {
    color: "bg-orange-500/10 text-orange-600 dark:text-orange-400",
    dot: "bg-orange-500",
    icon: Zap,
  },
  Fundraising: {
    color: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    dot: "bg-amber-500",
    icon: TrendingUp,
  },
  "Market Research": {
    color: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400",
    dot: "bg-cyan-500",
    icon: BarChart3,
  },
  "GTM Strategy": {
    color: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    dot: "bg-emerald-500",
    icon: Target,
  },
  "Pitch Deck": {
    color: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
    dot: "bg-violet-500",
    icon: Presentation,
  },
  "Financial Modeling": {
    color: "bg-red-500/10 text-red-600 dark:text-red-400",
    dot: "bg-red-500",
    icon: Calculator,
  },
  "Team Building": {
    color: "bg-pink-500/10 text-pink-600 dark:text-pink-400",
    dot: "bg-pink-500",
    icon: Users,
  },
  "AI & Product": {
    color: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
    dot: "bg-indigo-500",
    icon: Lightbulb,
  },
  Legal: {
    color: "bg-lime-500/10 text-lime-600 dark:text-lime-400",
    dot: "bg-lime-500",
    icon: Scale,
  },
};

const WORKFLOW_CONFIG: Record<
  WorkflowType,
  { label: string; style: string }
> = {
  daily: {
    label: "Daily",
    style:
      "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 border border-blue-200 dark:border-blue-800",
  },
  weekly: {
    label: "Weekly",
    style:
      "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300 border border-purple-200 dark:border-purple-800",
  },
  milestone: {
    label: "Milestone",
    style:
      "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300 border border-orange-200 dark:border-orange-800",
  },
};

const DIFFICULTY_CONFIG: Record<
  DifficultyType,
  { label: string; style: string }
> = {
  easy: {
    label: "Easy",
    style: "text-emerald-600 dark:text-emerald-400",
  },
  medium: {
    label: "Medium",
    style: "text-amber-600 dark:text-amber-400",
  },
  hard: {
    label: "Hard",
    style: "text-rose-600 dark:text-rose-400",
  },
};

const CATEGORIES: Array<CategoryType | "All" | "New" | "Featured"> = [
  "All",
  "Featured",
  "New",
  "Daily Ops",
  "Fundraising",
  "Pitch Deck",
  "Market Research",
  "GTM Strategy",
  "Financial Modeling",
  "Team Building",
  "AI & Product",
  "Legal",
];

// ── API category → local CategoryType mapping ──────────────────────────────────

const API_CATEGORY_MAP: Record<string, CategoryType> = {
  "Fundraising":        "Fundraising",
  "Investor Outreach":  "Fundraising",
  "Due Diligence Prep": "Fundraising",
  "Pitch Deck":         "Pitch Deck",
  "Financial Modeling": "Financial Modeling",
  "GTM Strategy":       "GTM Strategy",
  "Market Research":    "Market Research",
  "Team Building":      "Team Building",
  "AI & Product":       "AI & Product",
  "Daily Ops":          "Daily Ops",
  "Legal":              "Legal",
  "sales":              "GTM Strategy",
  "marketing":          "GTM Strategy",
  "finance":            "Financial Modeling",
  "legal":              "Legal",
  "programming":        "AI & Product",
  "writing_editing":    "Daily Ops",
};

function mapApiCategory(cat: string): CategoryType {
  return API_CATEGORY_MAP[cat] ?? "Daily Ops";
}

// ── Prompt data ────────────────────────────────────────────────────────────────

const ALL_PROMPTS: Prompt[] = [
  // ── DAILY OPS ──────────────────────────────────────────────────────────────
  {
    id: "d1",
    category: "Daily Ops",
    workflow: "daily",
    title: "Weekly Investor Update",
    outcome:
      "A polished 5-bullet investor update that keeps your backers warm",
    time: "10 min",
    difficulty: "easy",
    content: `Write a weekly investor update for {{company_name}}, a {{stage}}-stage {{sector}} startup.\n\nFormat:\n- Headline metric this week (1 line)\n- Top 3 wins\n- Top 2 challenges (be honest — investors respect transparency)\n- Key ask (1 specific ask — introductions, advice, or resource)\n- Next week's #1 priority\n\nKeep it under 200 words. Direct, specific, no fluff. Make each win quantified where possible.`,
    tags: ["for_profit", "nonprofit"],
    pinned: true,
  },
  {
    id: "d2",
    category: "Daily Ops",
    workflow: "daily",
    title: "Priority Triage — Daily 3",
    outcome:
      "Ruthless daily focus: the 3 things that actually move the needle today",
    time: "5 min",
    difficulty: "easy",
    content: `You are a startup operator with the focus of a Navy SEAL and the clarity of a great CEO. I'm the founder of {{company_name}}, a {{stage}}-stage {{sector}} startup.\n\nHere is my full task list for today:\n[PASTE YOUR TASK LIST]\n\nApply ruthless startup prioritization:\n1. Kill anything that doesn't move revenue, retention, or raise\n2. Identify the 3 tasks that have asymmetric impact\n3. For each task, write one sentence on WHY it matters today specifically\n\nOutput: 3 tasks, ordered by impact. Nothing else.`,
    tags: ["for_profit", "nonprofit"],
    pinned: true,
  },
  {
    id: "d3",
    category: "Daily Ops",
    workflow: "weekly",
    title: "Board Update Narrative",
    outcome:
      "A board-ready narrative that frames wins, losses, and decisions clearly",
    time: "20 min",
    difficulty: "medium",
    content: `Write a board update for {{company_name}} ({{stage}}-stage, {{sector}}).\n\nStructure:\n1. Headline: One sentence that captures the quarter\n2. Key Metrics: Table format — metric | actual | target | delta\n3. Business Highlights (3 max, investor-relevant only)\n4. Challenges & Risks (honest, with mitigation plan)\n5. Capital & Runway (current burn, runway months, next milestone to de-risk)\n6. Decisions Needed From Board (max 2, be specific)\n\nTone: CEO to board — direct, data-led, confident. No spin. Boards reward transparency.`,
    tags: ["for_profit"],
    pinned: false,
  },
  {
    id: "d4",
    category: "Daily Ops",
    workflow: "weekly",
    title: "Team Retrospective Script",
    outcome:
      "A structured 30-min retro that surfaces real blockers and builds team trust",
    time: "30 min",
    difficulty: "easy",
    content: `Design a 30-minute weekly retrospective for a {{stage}}-stage {{sector}} startup team of [TEAM SIZE].\n\nInclude:\n- Opening check-in (energy level, 1 word)\n- What shipped this week? (facts only, 5 min)\n- What slowed us down? (root cause, not symptoms — 10 min)\n- What did we learn? (translate blockers into knowledge)\n- One process improvement to try next week (must be measurable)\n\nFacilitation notes for each section. Keep it under 30 minutes — respect the team's time.`,
    tags: ["for_profit", "nonprofit"],
    pinned: false,
  },
  {
    id: "d5",
    category: "Daily Ops",
    workflow: "milestone",
    title: "Culture Debt Audit",
    outcome:
      "Identify hidden culture problems before they become team exodus events",
    time: "45 min",
    difficulty: "hard",
    content: `Conduct a culture debt audit for {{company_name}}, a {{stage}}-stage {{sector}} startup.\n\nAudit these 6 dimensions:\n1. Decision-making clarity (who decides what?)\n2. Communication norms (async vs sync, over-communication vs under)\n3. Accountability gaps (what's been tolerated that shouldn't be?)\n4. Hiring bar drift (has the bar dropped under pressure?)\n5. Founder shadow (which founder behaviours is the team unconsciously mimicking?)\n6. Psychological safety (can people say the hard thing in meetings?)\n\nFor each dimension: current state (honest), desired state, and one concrete action to close the gap.`,
    tags: ["for_profit", "nonprofit"],
    pinned: false,
  },

  // ── FUNDRAISING ────────────────────────────────────────────────────────────
  {
    id: "f1",
    category: "Fundraising",
    workflow: "milestone",
    title: "VC Cold Email — Africa",
    outcome: "A 5-email outreach sequence that gets responses from African VCs",
    time: "15 min",
    difficulty: "medium",
    content: `Write a 5-part cold email sequence targeting African VC investors for {{company_name}}, a {{stage}}-stage {{sector}} startup.\n\nContext: [DESCRIBE YOUR TRACTION IN 2 SENTENCES]\n\nFor each email:\n- Email 1: Pattern interrupt + 1 compelling metric + clear ask\n- Email 2 (Day 3): Social proof or press angle + different value framing\n- Email 3 (Day 7): Pivot — address the unstated objection\n- Email 4 (Day 14): The "last touch" — genuine, no pressure\n- Email 5 (Day 30): Update on progress — momentum re-opener\n\nEach email: max 80 words. Subject line included. No pitch deck ask until Email 2.`,
    tags: ["for_profit"],
    pinned: true,
  },
  {
    id: "f2",
    category: "Fundraising",
    workflow: "milestone",
    title: "One-Line Pitch Stress Test",
    outcome: "A pitch line so sharp investors repeat it back to their partners",
    time: "15 min",
    difficulty: "medium",
    content: `I'm the founder of {{company_name}}, a {{sector}} startup at {{stage}} stage.\n\nMy current one-liner: [YOUR CURRENT PITCH]\n\nTear it apart like a skeptical Sequoia partner:\n1. Is the market claim believable and specific?\n2. Does the "for [X] who [need]" framing resonate?\n3. Is there a competitor they'll immediately think of? If so, how is the differentiation clear?\n4. What's the implicit promise — and is it bold enough?\n\nThen rewrite 5 versions, each optimizing for a different investor lens: market size, traction, team, timing, defensibility.`,
    tags: ["for_profit"],
    pinned: false,
  },
  {
    id: "f3",
    category: "Fundraising",
    workflow: "milestone",
    title: "Due Diligence War Room",
    outcome: "Anticipate every hard DD question before your investor does",
    time: "60 min",
    difficulty: "hard",
    content: `You are a senior VC partner at a top Africa-focused fund conducting due diligence on {{company_name}}, a {{stage}}-stage {{sector}} startup.\n\nConduct a rigorous DD process. For each category, list the 3 hardest questions you would ask and what a "red flag" answer vs "green flag" answer looks like:\n\n1. Market: size, growth rate, and defensibility of the niche\n2. Traction: quality of metrics, not just the numbers\n3. Team: relevant experience, gaps, and co-founder dynamics\n4. Business Model: unit economics, payback period, gross margin\n5. Competitive Moat: what stops a well-funded competitor from copying this in 18 months?\n6. Risks: regulatory, execution, market timing\n\nFor each red flag identified, suggest how the founder should address it proactively.`,
    tags: ["for_profit"],
    pinned: false,
  },
  {
    id: "f4",
    category: "Fundraising",
    workflow: "milestone",
    title: "Term Sheet Red Flags",
    outcome: "Know which clauses to fight before you sign the wrong deal",
    time: "30 min",
    difficulty: "hard",
    content: `I'm reviewing a term sheet for {{company_name}} ({{stage}}-stage, {{sector}}). Help me understand the implications of each clause.\n\nPaste your term sheet here:\n[PASTE TERM SHEET]\n\nFor each major clause, explain:\n1. What it means in plain English\n2. Whether it's market standard or aggressive\n3. The long-term founder impact (especially at exit)\n4. Whether I should push back and what to ask for instead\n\nFlag any of these specifically if present: anti-dilution ratchets, full-stack preferences, drag-along with low thresholds, information rights that are too broad, pro-rata rights in future rounds.`,
    tags: ["for_profit"],
    pinned: false,
  },
  {
    id: "f5",
    category: "Fundraising",
    workflow: "milestone",
    title: "Data Room Blueprint",
    outcome: "A VC-grade data room structure that signals operational maturity",
    time: "20 min",
    difficulty: "medium",
    content: `Build a data room structure for {{company_name}}, a {{stage}}-stage {{sector}} startup currently raising [ROUND SIZE].\n\nOrganize by VC priority (most-reviewed first):\n1. Executive summary + pitch deck\n2. Financial model (monthly, 24-month, with assumptions visible)\n3. Cap table (current + post-money)\n4. Key contracts (top customers, material partnerships)\n5. Legal (incorporation, IP assignments, options)\n6. Team (bios, LinkedIn, relevant track record)\n7. Product (demo video, screenshots, roadmap)\n8. Market research (primary and secondary)\n\nFor each section: what to include, what NOT to include, and the one thing most founders forget.`,
    tags: ["for_profit"],
    pinned: false,
  },
  {
    id: "f6",
    category: "Fundraising",
    workflow: "milestone",
    title: "Cap Table Story",
    outcome:
      "Understand what your cap table signals to Series A investors",
    time: "20 min",
    difficulty: "medium",
    content: `Analyse my cap table and tell me what story it tells a Series A investor.\n\nCurrent cap table: [PASTE TABLE]\nStage: {{stage}} · Sector: {{sector}} · Company: {{company_name}}\n\nEvaluate:\n1. Founder dilution — is it within healthy norms for this stage?\n2. Option pool — is it large enough for the next 18 months of hiring?\n3. Investor signal — does the existing investor list help or hurt the next round?\n4. Anti-dilution overhang — any provisions that could scare off new investors?\n5. Cap table complexity — are there too many small investors creating governance risk?\n\nThen: what should I do before the next round to clean this up?`,
    tags: ["for_profit"],
    pinned: false,
  },
  {
    id: "f7",
    category: "Fundraising",
    workflow: "milestone",
    title: "Grant Application Framework",
    outcome:
      "Win non-dilutive grants with a narrative that scores high on every rubric",
    time: "45 min",
    difficulty: "medium",
    content: `Write a compelling grant application framework for {{company_name}} ({{sector}}, {{stage}} stage) applying for impact-focused funding in Africa.\n\nGrant context: [PASTE GRANT BRIEF OR CRITERIA]\n\nBuild the narrative across:\n1. Problem statement: quantify the pain, show you understand lived experience\n2. Solution: clear theory of change, not just a product description\n3. Evidence of impact: traction, testimonials, early data\n4. Sustainability plan: how does this continue when grant funding ends?\n5. Team credibility: why are YOU the right team for this?\n6. Budget justification: every dollar tied to an outcome metric\n\nUse the "show don't tell" principle throughout. Reviewers see 200 applications — yours must feel inevitable.`,
    tags: ["nonprofit", "for_profit"],
    pinned: false,
  },

  // ── MARKET ──────────────────────────────────────────────────────────────────
  {
    id: "m1",
    category: "Market Research",
    workflow: "milestone",
    title: "Bottom-Up Market Sizing",
    outcome: "A credible TAM/SAM/SOM that survives VC scrutiny",
    time: "45 min",
    difficulty: "hard",
    content: `Build a rigorous bottom-up market sizing for {{company_name}} ({{sector}}) in [TARGET MARKET].\n\nDo NOT use top-down industry reports. Build from unit economics up:\n\nTAM calculation:\n- Number of potential customers (how did you count?)\n- Average revenue per customer\n- Multiply → show the math\n\nSAM calculation:\n- Which segments can you realistically reach in 5 years?\n- Apply geography, regulatory, or channel constraints\n\nSOM calculation:\n- What can you capture in 3 years given current team and capital?\n- Benchmark against comparable African companies at similar stage\n\nChallenge every assumption. A VC will. Your number should be defensible under interrogation.`,
    tags: ["for_profit"],
    pinned: false,
  },
  {
    id: "m2",
    category: "Market Research",
    workflow: "milestone",
    title: "Competitive Battle Card",
    outcome: "Know your competition better than they know themselves",
    time: "30 min",
    difficulty: "medium",
    content: `Build a competitive analysis battle card for {{company_name}} in the {{sector}} space.\n\nFor each of my top 5 competitors:\n- Their actual strengths (be honest — investors will know if you underestimate them)\n- Their real weaknesses (not just "we're better" — give specific evidence)\n- Their customer retention: why do customers stay or leave?\n- Their VC backing: does their funding create a moat or just runway?\n- The one thing they can't copy about us in 12 months\n\nThen build a 2x2 positioning map: [X-axis: price/value] × [Y-axis: reach/depth]\nPlace all competitors + {{company_name}} on the map.\n\nFinal: What is the ONE sentence that describes our defensible wedge?`,
    tags: ["for_profit"],
    pinned: false,
  },
  {
    id: "m3",
    category: "Market Research",
    workflow: "milestone",
    title: "Customer Discovery Script",
    outcome:
      "10 interviews that reveal whether you have a real problem or an assumed one",
    time: "20 min",
    difficulty: "easy",
    content: `Write a customer discovery interview script for {{company_name}} targeting [TARGET CUSTOMER PERSONA] in the {{sector}} space.\n\nFollow the Mom Test principles:\n- Never ask if they'd use your product\n- Never pitch during the interview\n- Ask about their life, not your solution\n\nScript:\n1. Opening (context-setting, make them comfortable)\n2. Past behaviour questions (what do they do TODAY to solve this problem?)\n3. Frequency + pain intensity (how often, how bad, what's the cost?)\n4. Current workarounds (what have they tried? why didn't it work?)\n5. Closing (who else should I talk to?)\n\nAlso include: the 3 answers that would tell you this is a real problem, and 3 answers that would tell you to pivot.`,
    tags: ["for_profit", "nonprofit"],
    pinned: false,
  },
  {
    id: "m4",
    category: "Market Research",
    workflow: "milestone",
    title: "Africa Market Entry Blueprint",
    outcome:
      "A market entry strategy built for African realities, not Silicon Valley assumptions",
    time: "60 min",
    difficulty: "hard",
    content: `Develop a market entry strategy for {{company_name}} ({{sector}}) launching in [TARGET AFRICAN COUNTRY/REGION].\n\nCover all 6 pillars:\n1. Regulatory environment: licenses required, data localisation, sector-specific rules\n2. Distribution reality: mobile penetration, internet access, last-mile channels\n3. Payment infrastructure: M-Pesa/mobile money prevalence, bank penetration, cash economy\n4. Partnership map: telcos, NGOs, government entities that are distribution levers\n5. Pricing strategy: willingness to pay at different income tiers, freemium vs paid\n6. Localisation depth: language, UI conventions, trust signals in this market\n\nCommon mistakes African market entrants make (and how to avoid them):\nList 5 with specific examples from the {{sector}} sector.`,
    tags: ["for_profit", "nonprofit"],
    pinned: false,
  },
  {
    id: "m5",
    category: "Market Research",
    workflow: "milestone",
    title: "PMF Signal Audit",
    outcome:
      "Know exactly where you are on the PMF spectrum before your next raise",
    time: "30 min",
    difficulty: "medium",
    content: `Conduct a Product-Market Fit audit for {{company_name}} ({{stage}}-stage, {{sector}}).\n\nEvaluate against the 5 PMF signals:\n1. Retention: What is your 30/60/90-day retention? What's the benchmark for your category?\n2. NPS/Referral: Do customers bring other customers without being asked?\n3. Organic demand: What % of signups come inbound vs paid?\n4. Pricing power: Have you raised prices? Did churn change?\n5. The "disappointed test": What % of users say they'd be "very disappointed" if your product disappeared? (40%+ = PMF)\n\nFor each signal: current state, benchmark, interpretation.\n\nFinal verdict: Pre-PMF / PMF-approaching / PMF-achieved. And what must change before the next round?`,
    tags: ["for_profit"],
    pinned: false,
  },

  // ── STRATEGY ───────────────────────────────────────────────────────────────
  {
    id: "s1",
    category: "GTM Strategy",
    workflow: "weekly",
    title: "Quarterly OKR Builder",
    outcome:
      "OKRs that actually drive behaviour, not just fill planning docs",
    time: "45 min",
    difficulty: "medium",
    content: `Build quarterly OKRs for {{company_name}} ({{stage}}-stage, {{sector}}) for Q[QUARTER] [YEAR].\n\nContext: [WHAT DID LAST QUARTER TEACH US?]\n\nFor each of 3 Objectives:\n- Make it qualitative and inspiring (a rally cry, not a metric)\n- 3 Key Results per Objective: measurable, binary (done/not done), due by quarter end\n- One "input metric" and one "output metric" per KR\n- Confidence score: 0.5 target means stretch, 0.7 means achievable, 0.9 means too easy\n\nAlso identify:\n- 1 thing we must STOP doing this quarter to create capacity\n- The single KR that, if missed, would make the quarter a failure`,
    tags: ["for_profit", "nonprofit"],
    pinned: true,
  },
  {
    id: "s2",
    category: "GTM Strategy",
    workflow: "milestone",
    title: "Pivot Decision Framework",
    outcome:
      "Make the pivot-or-persist decision with clarity instead of emotion",
    time: "60 min",
    difficulty: "hard",
    content: `Help me make a pivot decision for {{company_name}} ({{sector}}, {{stage}} stage).\n\nCurrent situation: [DESCRIBE THE PROBLEM SIGNAL — CHURN? LOW GROWTH? MARKET FEEDBACK?]\n\nAnalyse using the Pivot Framework:\n1. Is this a problem signal or a noise signal? (How long has it persisted? How broad?)\n2. What hypothesis have we disproven? (Be precise — which assumption was wrong?)\n3. What do we know that we didn't know 6 months ago? (This is your pivot asset)\n4. Pivot options:\n   - Customer pivot: same problem, different customer\n   - Problem pivot: same customer, different problem\n   - Solution pivot: same problem/customer, different mechanism\n   - Business model pivot: same everything, different revenue model\n\nFor each option: evidence for, evidence against, 90-day test to validate.\n\nRecommendation: persist, pivot, or pause and learn?`,
    tags: ["for_profit"],
    pinned: false,
  },
  {
    id: "s3",
    category: "GTM Strategy",
    workflow: "milestone",
    title: "Unit Economics Breakdown",
    outcome:
      "Understand and present your economics in a way that excites investors",
    time: "45 min",
    difficulty: "hard",
    content: `Build a unit economics model for {{company_name}} ({{stage}}-stage, {{sector}}).\n\nMy current numbers: [PASTE CAC, LTV, CHURN, ARPU, GROSS MARGIN]\n\nCalculate and interpret:\n1. LTV:CAC ratio — current vs target (3x minimum for VC interest)\n2. Payback period — how many months to recover CAC?\n3. Contribution margin — does each unit profit before fixed costs?\n4. Gross margin trend — improving, stable, or deteriorating?\n5. The "magic number" — sales efficiency: new ARR / prior quarter S&M spend\n\nFor each metric:\n- Current state\n- What's "investor grade" for {{sector}} at {{stage}}\n- The specific lever that moves this metric most\n\nThen: the 3-sentence unit economics story I should tell investors.`,
    tags: ["for_profit"],
    pinned: false,
  },
  {
    id: "s4",
    category: "GTM Strategy",
    workflow: "milestone",
    title: "Burn Rate Runway Extension",
    outcome: "Find 6+ extra months of runway without killing growth",
    time: "30 min",
    difficulty: "medium",
    content: `I need to extend runway for {{company_name}} ({{stage}}-stage, {{sector}}).\n\nCurrent situation: [BURN RATE / RUNWAY MONTHS]\n\nAnalyse all 4 levers in order of least damage to growth:\n\n1. Revenue acceleration: What can we do in 30 days to pull forward revenue?\n   - Prepayment incentives, annual contracts, upsell to existing customers\n\n2. Cost reduction: What can we cut without affecting core metrics?\n   - Fixed vs variable costs, tools/SaaS audit, contractor vs employee review\n\n3. Deferred expenses: What can we delay without breaking commitments?\n   - Hiring timelines, office costs, event spend\n\n4. Bridge financing: What non-dilutive options exist before the next priced round?\n   - Revenue-based financing, grants, SAFE from existing angels\n\nFor each lever: estimated impact on runway (in months), time to implement, risk rating.`,
    tags: ["for_profit"],
    pinned: false,
  },

  // ── PRODUCT ─────────────────────────────────────────────────────────────────
  {
    id: "p1",
    category: "AI & Product",
    workflow: "weekly",
    title: "Feature Prioritization Matrix",
    outcome:
      "Kill feature debates. Ship what actually matters to users and investors",
    time: "30 min",
    difficulty: "medium",
    content: `Build a feature prioritization framework for {{company_name}} ({{sector}}, {{stage}} stage).\n\nFeature backlog to evaluate: [LIST YOUR FEATURES]\n\nScore each feature across 4 dimensions (1-5 scale):\n1. User impact: how much does this improve core user job-to-be-done?\n2. Revenue/retention impact: direct effect on revenue, churn, or NPS\n3. Strategic moat: does this create defensibility or is it table stakes?\n4. Confidence: how sure are we this will work? (validated vs assumed)\n\nDivide effort estimate by composite score to get priority rank.\n\nAlso flag:\n- "Founder pet features" — high effort, low score, driven by ego not data\n- "Quick wins" — high score, low effort — ship these in the next sprint\n- "Moonshots" — low confidence but potentially category-defining`,
    tags: ["for_profit"],
    pinned: false,
  },
  {
    id: "p2",
    category: "AI & Product",
    workflow: "milestone",
    title: "Retention Analysis",
    outcome: "Understand why users leave and build a system to keep them",
    time: "45 min",
    difficulty: "hard",
    content: `Conduct a retention analysis for {{company_name}} ({{sector}}, {{stage}} stage).\n\nMy retention data: [PASTE COHORT DATA OR DESCRIBE SITUATION]\n\nAnalyse through 3 lenses:\n\n1. Activation failure: Are users who churn within 7 days failing to reach the "aha moment"?\n   - What is our current activation rate?\n   - What does an activated user DO that a churned user doesn't?\n\n2. Value gap: Are users who churn at 30-60 days not finding recurring value?\n   - What is the "habit loop" in our product?\n   - Are we sending the right nudges at the right time?\n\n3. Competitive pull: Are users who churn at 90+ days going to a competitor?\n   - Exit interview data? What are they saying?\n\nFor each cohort breakpoint: root cause hypothesis + one experiment to test it.`,
    tags: ["for_profit"],
    pinned: false,
  },
  {
    id: "p3",
    category: "AI & Product",
    workflow: "milestone",
    title: "Launch Readiness Checklist",
    outcome:
      "Ship confidently with no critical gaps your team forgot to check",
    time: "20 min",
    difficulty: "easy",
    content: `Build a launch readiness checklist for {{company_name}} launching [FEATURE/PRODUCT] in {{sector}}.\n\nReview across 6 tracks:\n\n1. Product: Edge cases tested? Error states handled? Mobile experience checked?\n2. Infrastructure: Load tested for [X]x expected traffic? Rollback plan ready? Monitoring alerts live?\n3. Data: Analytics events firing correctly? User data properly captured? GDPR/data laws compliant?\n4. Support: FAQ written? Support team briefed? Escalation path clear?\n5. Communication: Launch announcement ready? Key users pre-briefed? Investor update queued?\n6. Success metrics: What does "successful launch" look like at D1, D7, D30?\n\nFor each track: who owns it, what's the status, and what's the blocker if any.`,
    tags: ["for_profit", "nonprofit"],
    pinned: false,
  },

  // ── TEAM ──────────────────────────────────────────────────────────────────
  {
    id: "t1",
    category: "Team Building",
    workflow: "milestone",
    title: "First Hire Scorecard",
    outcome:
      "Hire for signal, not story — build a scorecard that predicts performance",
    time: "30 min",
    difficulty: "medium",
    content: `Build a hiring scorecard for {{company_name}}'s first [ROLE] hire ({{stage}}-stage, {{sector}} startup).\n\nDefine:\n1. The job: What are the 3 outcomes this person must deliver in 90 days?\n2. The mission-critical skills: What are the 3 non-negotiables? (These are binary — yes or no)\n3. The culture add: What perspective does this person bring that the team currently lacks?\n4. The green flags: What 3 signals in the interview process would make you confident?\n5. The red flags: What 3 signals would make you decline an otherwise impressive candidate?\n\nInterview structure:\n- Question for each core competency\n- One work sample or case study (describe it)\n- Reference check script: 5 questions that get past the polished narrative\n\nRemember: at {{stage}} stage, one wrong hire can set you back 6 months.`,
    tags: ["for_profit", "nonprofit"],
    pinned: false,
  },
  {
    id: "t2",
    category: "Team Building",
    workflow: "milestone",
    title: "Equity Conversation Script",
    outcome:
      "Have the equity conversation without damaging founder trust or team morale",
    time: "20 min",
    difficulty: "medium",
    content: `Write scripts for the 3 most difficult equity conversations at {{company_name}} ({{stage}}-stage, {{sector}}):\n\n**Scenario 1:** Early employee asks for more equity after learning what others have\n**Scenario 2:** Co-founder wants to renegotiate split after contributing less than expected\n**Scenario 3:** Key hire negotiating equity above your budget at hiring time\n\nFor each scenario:\n- Opening line that de-escalates before negotiating\n- The frame: how to reference the company's equity philosophy, not just personal decisions\n- What you can offer vs what you cannot (and why)\n- How to close the conversation with the relationship intact\n\nNote: at {{stage}} stage, losing a key team member over an avoidable equity misunderstanding is not a talent problem — it's a communication failure.`,
    tags: ["for_profit"],
    pinned: false,
  },
  {
    id: "t3",
    category: "Team Building",
    workflow: "milestone",
    title: "Advisory Board Pitch",
    outcome: "Recruit 3 power advisors without giving away equity for coffee",
    time: "20 min",
    difficulty: "easy",
    content: `Help me recruit advisors for {{company_name}} ({{stage}}-stage, {{sector}}).\n\nI need advisors in these 3 areas: [LIST YOUR GAPS — e.g. regulatory, enterprise sales, clinical]\n\nFor each advisor type, write:\n1. LinkedIn outreach message (under 100 words — specific, not flattering)\n2. What to offer: typical equity (0.1–0.5% for 2yr vest, 6-month cliff), meeting cadence, what you'll ask of them\n3. How to make the first meeting feel valuable for THEM, not just you\n4. The one signal in the first meeting that tells you this advisor will actually show up\n\nAlso: The 3 types of advisors to avoid:\n- The name-dropper (big name, no time)\n- The generalist (advice that applies to any startup)\n- The retroactive advisor (appears after success, contributes before)`,
    tags: ["for_profit", "nonprofit"],
    pinned: false,
  },
  {
    id: "t4",
    category: "Team Building",
    workflow: "milestone",
    title: "Co-founder Conflict Resolution",
    outcome:
      "Resolve co-founder misalignment before it becomes company-ending",
    time: "45 min",
    difficulty: "hard",
    content: `Help me navigate a co-founder conflict at {{company_name}} ({{stage}}-stage, {{sector}}).\n\nSituation: [DESCRIBE THE CONFLICT WITHOUT FRAMING IT AS ONE PERSON'S FAULT]\n\nProcess through 4 stages:\n\n1. Separate people from positions: What does each person actually NEED (not want)? Often it's respect, clarity, or acknowledgment — not the surface issue.\n\n2. Name the underlying assumption gap: Where do your models of how the company should run differ?\n\n3. Design the conversation: Who should facilitate? What ground rules? What outcome are you both committing to?\n\n4. Resolution options:\n   - Role clarity restructure\n   - Decision rights document (RACI for the founding team)\n   - Equity/role renegotiation\n   - Structured separation with minimum legal damage\n\nNote: 65% of failed startups cite co-founder conflict as a cause. The conversation is hard but silence is harder.`,
    tags: ["for_profit", "nonprofit"],
    pinned: false,
  },
];

// ── Helpers ────────────────────────────────────────────────────────────────────

function renderPromptWithHighlights(content: string) {
  const parts = content.split(/({{[^}]+}})/g);
  return parts.map((part, i) => {
    if (/^{{[^}]+}}$/.test(part)) {
      return (
        <span
          key={i}
          className="bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 rounded px-0.5 font-semibold"
        >
          {part}
        </span>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

// ── Sub-components ─────────────────────────────────────────────────────────────

interface PromptCardProps {
  prompt: Prompt;
  personalizedContent: string;
  isExpanded: boolean;
  onToggleExpand: (id: string) => void;
  copiedId: string | null;
  onCopy: (id: string, content: string) => void;
}

function PromptCard({
  prompt,
  personalizedContent,
  isExpanded,
  onToggleExpand,
  copiedId,
  onCopy,
}: PromptCardProps) {
  const catConfig = CATEGORY_CONFIG[prompt.category];
  const workflowConfig = WORKFLOW_CONFIG[prompt.workflow];
  const diffConfig = DIFFICULTY_CONFIG[prompt.difficulty];
  const CategoryIcon = catConfig.icon;
  const isCopied = copiedId === prompt.id;
  const isExpandCopied = copiedId === `${prompt.id}-expand`;

  return (
    <Card
      className={`flex flex-col transition-all duration-200 bg-card border-2 ${
        isExpanded
          ? "border-primary/40 shadow-none"
          : "hover:border-primary/25 hover:shadow-none"
      }`}
    >
      {/* Card header */}
      <div className="p-5 pb-4">
        {/* Badges row */}
        <div className="flex items-center gap-2 flex-wrap mb-3">
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full ${catConfig.color}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${catConfig.dot}`} />
            {prompt.category}
          </span>
          <span
            className={`text-xs font-medium px-2.5 py-1 rounded-full ${workflowConfig.style}`}
          >
            {workflowConfig.label}
          </span>
          {prompt.pinned && (
            <span className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-300 border border-yellow-200 dark:border-yellow-800">
              <Star className="h-3 w-3 fill-current" />
              Pinned
            </span>
          )}
        </div>

        {/* Title */}
        <h3 className="font-sans font-bold text-lg leading-snug mb-2">
          {prompt.title}
        </h3>

        {/* Outcome */}
        <p className="text-sm text-muted-foreground italic leading-relaxed mb-3">
          You'll get: {prompt.outcome}
        </p>

        {/* Meta pills */}
        <div className="flex items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <Clock className="h-3.5 w-3.5" />
            {prompt.time}
          </span>
          <span className="text-muted-foreground/40">·</span>
          <span className={`font-medium ${diffConfig.style}`}>
            {diffConfig.label}
          </span>
        </div>
      </div>

      {/* Expanded content */}
      {isExpanded && (
        <div className="px-5 pb-4 border-t border-border/60 pt-4">
          <div className="relative">
            <pre className="text-sm font-mono leading-relaxed whitespace-pre-wrap break-words bg-muted/50 dark:bg-muted/20 rounded-[8px] p-4 border border-border/50 overflow-auto max-h-96">
              {renderPromptWithHighlights(personalizedContent)}
            </pre>
          </div>
          <Button
            size="sm"
            className={`mt-3 w-full gap-2 transition-all ${
              isExpandCopied
                ? "bg-emerald-500 hover:bg-emerald-600 text-white"
                : ""
            }`}
            variant={isExpandCopied ? "default" : "secondary"}
            onClick={() => onCopy(`${prompt.id}-expand`, personalizedContent)}
          >
            {isExpandCopied ? (
              <>
                <CheckCircle className="h-4 w-4" />
                Copied with your context
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                Copy with my context
              </>
            )}
          </Button>
        </div>
      )}

      {/* Action row */}
      <div className="px-5 py-3 border-t border-border/60 flex items-center justify-between gap-2 mt-auto">
        <Button
          size="sm"
          variant="ghost"
          className="gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          onClick={() => onToggleExpand(prompt.id)}
        >
          {isExpanded ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              Collapse
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              Use Prompt
            </>
          )}
        </Button>

        <Button
          size="sm"
          variant={isCopied ? "default" : "outline"}
          className={`gap-1.5 text-xs transition-all ${
            isCopied
              ? "bg-emerald-500 hover:bg-emerald-600 text-white border-emerald-500"
              : ""
          }`}
          onClick={() => onCopy(prompt.id, personalizedContent)}
        >
          {isCopied ? (
            <>
              <CheckCircle className="h-3.5 w-3.5" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              Quick copy
            </>
          )}
        </Button>
      </div>
    </Card>
  );
}

// ── Pinned row card (compact horizontal) ──────────────────────────────────────

interface PinnedCardProps {
  prompt: Prompt;
  personalizedContent: string;
  copiedId: string | null;
  onCopy: (id: string, content: string) => void;
  onExpand: (id: string) => void;
}

function PinnedCard({
  prompt,
  personalizedContent,
  copiedId,
  onCopy,
  onExpand,
}: PinnedCardProps) {
  const catConfig = CATEGORY_CONFIG[prompt.category];
  const isCopied = copiedId === `pinned-${prompt.id}`;

  return (
    <div className="min-w-[280px] max-w-[300px] flex-shrink-0 bg-card border-2 border-border hover:border-primary/30 rounded-[8px] p-4 transition-all hover:shadow-none">
      <div className="flex items-center gap-1.5 mb-2">
        <span className={`w-2 h-2 rounded-full ${catConfig.dot}`} />
        <span className={`text-xs font-semibold ${catConfig.color.split(" ").slice(1).join(" ")}`}>
          {prompt.category}
        </span>
      </div>
      <h4 className="font-semibold text-sm leading-snug mb-1">{prompt.title}</h4>
      <p className="text-xs text-muted-foreground leading-relaxed mb-3 line-clamp-2">
        {prompt.outcome}
      </p>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          className="flex-1 h-7 text-xs gap-1"
          variant={isCopied ? "default" : "secondary"}
          onClick={() => onCopy(`pinned-${prompt.id}`, personalizedContent)}
        >
          {isCopied ? (
            <><CheckCircle className="h-3 w-3" /> Copied</>
          ) : (
            <><Zap className="h-3 w-3" /> Quick use</>
          )}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-xs"
          onClick={() => onExpand(prompt.id)}
        >
          View
        </Button>
      </div>
    </div>
  );
}

// ── Main page ──────────────────────────────────────────────────────────────────

export default function PromptsPage() {
  const { user } = useAuthStore();
  const { toast } = useToast();

  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<CategoryType | "All" | "New" | "Featured">("All");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // ── Live DB prompts ───────────────────────────────────────────────────────
  const { data: apiData } = useQuery({
    queryKey: ["promptsAll"],
    queryFn: () => apiClient.get<{ items: any[]; total: number; source: string }>("/prompts/all"),
    staleTime: 5 * 60_000,
    retry: false,
  });

  // Merge: ALL_PROMPTS always present; API prompts (from KB/DB) added on top without duplicates
  const allPrompts = useMemo<Prompt[]>(() => {
    const staticTitles = new Set(ALL_PROMPTS.map((p) => p.title.toLowerCase()));
    const apiPrompts: Prompt[] = (apiData?.items || [])
      .filter((a: any) => !staticTitles.has((a.title || "").toLowerCase()))
      .map((a: any) => ({
        id: a.id,
        category: mapApiCategory(a.category),
        workflow: (a.workflow ?? "milestone") as WorkflowType,
        title: a.title,
        outcome: a.description || a.title,
        time: a.time_min ? `${a.time_min} min` : "15 min",
        difficulty: (a.difficulty ?? "medium") as DifficultyType,
        content: a.content,
        tags: ["for_profit", "nonprofit"] as TagType[],
        pinned: a.pinned ?? false,
      }));
    return [...apiPrompts, ...ALL_PROMPTS]; // API/KB first (higher quality), static below
  }, [apiData]);

  const isLive = apiData?.source === "db" && !!apiData?.items?.length;

  // IDs of "new" prompts — DB-backed ones not in the static set
  const newPromptIds = useMemo(() => {
    if (!apiData?.items?.length) return new Set<string>();
    const staticTitles = new Set(ALL_PROMPTS.map((p) => p.title.toLowerCase()));
    return new Set(
      apiData.items
        .filter((a) => !staticTitles.has(a.title.toLowerCase()))
        .map((a) => a.id as string)
    );
  }, [apiData]);

  // Personalization helpers
  const companyName = useMemo(() => {
    if (!user?.full_name) return "your company";
    const firstName = user.full_name.split(" ")[0];
    return `${firstName}'s startup`;
  }, [user?.full_name]);

  const sector = user?.sector || "[your sector]";
  const stage = user?.stage || "[your stage]";

  function personalize(content: string): string {
    return content
      .replace(/{{company_name}}/g, companyName)
      .replace(/{{sector}}/g, sector)
      .replace(/{{stage}}/g, stage);
  }

  // Filter by founder_type tag
  const tagFiltered = useMemo<Prompt[]>(() => {
    if (!user?.founder_type) return allPrompts;
    return allPrompts.filter((p) =>
      p.tags.includes(user.founder_type as TagType)
    );
  }, [user?.founder_type, allPrompts]);

  // Pinned prompts from tag-filtered set
  const pinnedPrompts = useMemo(
    () => tagFiltered.filter((p) => p.pinned),
    [tagFiltered]
  );

  // Category + search filtered (includes Featured tab)
  const displayed = useMemo<Prompt[]>(() => {
    return tagFiltered.filter((p) => {
      const matchesTab =
        activeTab === "All" ||
        (activeTab === "Featured" ? p.pinned :
         activeTab === "New"      ? newPromptIds.has(p.id)
                                  : p.category === activeTab);
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.content.toLowerCase().includes(q) ||
        p.outcome.toLowerCase().includes(q);
      return matchesTab && matchesSearch;
    });
  }, [tagFiltered, activeTab, searchQuery, newPromptIds]);

  function handleCopy(id: string, content: string) {
    navigator.clipboard.writeText(content).catch(() => {});
    setCopiedId(id);
    toast({ title: "Copied to clipboard" });
    setTimeout(() => setCopiedId(null), 2000);
    // Track usage for DB-backed prompts (non-static IDs are UUIDs, not "d1"/"f1" etc.)
    if (id.length > 5) {
      apiClient.post(`/prompts/${id}/use`, {}).catch(() => {});
    }
  }

  function handleToggleExpand(id: string) {
    setExpandedId((prev) => (prev === id ? null : id));
  }

  const hasPersonalization = !!user?.sector || !!user?.stage;

  return (
    <div className="max-w-5xl mx-auto w-full space-y-8 animate-fade-in pb-16">

      {/* ── Header ── */}
      <div className="space-y-1">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-[8px] bg-primary/10">
            <BookOpen className="h-6 w-6 text-primary" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-sans text-2xl lg:text-3xl font-bold">
                Founder OS
              </h1>
              {isLive && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 bg-emerald-500/10 border border-emerald-500/20 rounded-full px-2 py-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Live
                </span>
              )}
            </div>
            <p className="text-muted-foreground text-sm mt-0.5">
              {allPrompts.length} prompts built for how founders actually work
            </p>
          </div>
        </div>

        {/* Personalization banner */}
        {hasPersonalization && (
          <div className="mt-4 inline-flex items-center gap-2 bg-primary/5 border border-primary/20 rounded-[8px] px-4 py-2.5 text-sm">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-foreground/80">
              Showing prompts for{" "}
              <span className="font-semibold text-foreground">
                {sector}
              </span>{" "}
              founders at{" "}
              <span className="font-semibold text-foreground">
                {stage}
              </span>{" "}
              stage — prompts pre-fill your context
            </span>
          </div>
        )}
      </div>

      {/* ── Pinned / Today's Recommended row ── */}
      {pinnedPrompts.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Star className="h-4 w-4 text-amber-500 fill-amber-500" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              Today's Recommended
            </h2>
          </div>
          <div className="flex gap-4 overflow-x-auto pb-2 scrollbar-thin">
            {pinnedPrompts.map((p) => (
              <PinnedCard
                key={p.id}
                prompt={p}
                personalizedContent={personalize(p.content)}
                copiedId={copiedId}
                onCopy={handleCopy}
                onExpand={(id) => {
                  setExpandedId(id);
                  // Scroll to main grid — tab switch if needed
                  if (activeTab !== "All" && activeTab !== p.category) {
                    setActiveTab("All");
                  }
                }}
              />
            ))}
          </div>
        </div>
      )}

      {/* ── Search bar ── */}
      <div className="relative max-w-xl">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
        <Input
          placeholder="Search prompts by title, outcome, or keyword..."
          className="pl-10 h-11 bg-card border-2 rounded-[8px] focus-visible:ring-primary/30"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        {searchQuery && (
          <button
            onClick={() => setSearchQuery("")}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* ── Category tabs ── */}
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
        {CATEGORIES.map((cat) => {
          const isActive = activeTab === cat;
          const isSpecial = cat === "All" || cat === "New" || cat === "Featured";
          const catConfig = !isSpecial ? CATEGORY_CONFIG[cat as CategoryType] : null;
          return (
            <button
              key={cat}
              onClick={() => setActiveTab(cat)}
              className={`flex-shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] text-sm font-medium transition-all ${
                isActive
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-card border-2 border-border text-muted-foreground hover:text-foreground hover:border-primary/30"
              }`}
            >
              {catConfig && (
                <span
                  className={`w-1.5 h-1.5 rounded-full ${catConfig.dot} ${
                    isActive ? "opacity-75" : ""
                  }`}
                />
              )}
              {cat === "New" ? (
                <span className="flex items-center gap-1">✨ New</span>
              ) : cat === "Featured" ? (
                <span className="flex items-center gap-1">⭐ Featured</span>
              ) : cat}
              {!isSpecial && (
                <span
                  className={`text-xs rounded-full px-1.5 py-0.5 ${
                    isActive
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {tagFiltered.filter((p) => p.category === cat).length}
                </span>
              )}
              {cat === "New" && newPromptIds.size > 0 && (
                <span
                  className={`text-xs rounded-full px-1.5 py-0.5 ${
                    isActive
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-emerald-500/20 text-emerald-600"
                  }`}
                >
                  {newPromptIds.size}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ── Results count ── */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {displayed.length === 0
            ? "No prompts match"
            : `${displayed.length} prompt${displayed.length !== 1 ? "s" : ""}`}
          {searchQuery && (
            <span>
              {" "}
              for{" "}
              <span className="font-medium text-foreground">
                "{searchQuery}"
              </span>
            </span>
          )}
        </p>
        {searchQuery && (
          <button
            onClick={() => setSearchQuery("")}
            className="text-xs text-primary hover:underline"
          >
            Clear search
          </button>
        )}
      </div>

      {/* ── Prompt grid ── */}
      {displayed.length === 0 ? (
        <div className="text-center py-24 bg-card border-2 border-dashed border-border rounded-[8px]">
          <BookOpen className="h-12 w-12 text-muted-foreground mx-auto mb-4 opacity-30" />
          <h3 className="text-lg font-semibold mb-1">No prompts found</h3>
          <p className="text-muted-foreground text-sm max-w-xs mx-auto">
            Try a different keyword or switch to "All" categories.
          </p>
          <Button
            variant="outline"
            className="mt-4"
            onClick={() => {
              setSearchQuery("");
              setActiveTab("All");
            }}
          >
            Reset filters
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {displayed.map((p) => (
            <div key={p.id} className="relative">
              {newPromptIds.has(p.id) && (
                <span className="absolute -top-2 -right-2 z-10 bg-emerald-500 text-white text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full shadow-sm">
                  New
                </span>
              )}
              <PromptCard
                prompt={p}
                personalizedContent={personalize(p.content)}
                isExpanded={expandedId === p.id}
                onToggleExpand={handleToggleExpand}
                copiedId={copiedId}
                onCopy={handleCopy}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
