// ── Gee: every line Gee says ──────────────────────────────────────────────────────
// All of Gee's dialogue and the landing-page story live here, so the voice stays
// consistent (rules in config/g-persona.ts) and nothing is hard-coded in pages.
//
// Truth rules for this file:
//  - No invented numbers, users, testimonials or partners. Live numbers are passed
//    in by the page from the database. Logos in TRUSTED_BY are businesses the
//    VenturePrep team confirmed (Dec 2026); add one only when that's true.
//  - Nothing here promises a raise, an investor's interest or a result.
//  - Lines that describe a result (findings, matches) are shown only when the
//    real result exists; the page decides that, the copy only words it.
import type { ToolSlug } from "@/lib/tools";

// ── Public landing page ──────────────────────────────────────────────────────
export const G_LANDING = {
  hero: {
    kicker: "Fundraising intelligence for African founders",
    headline: "Fundraising starts long before the pitch.",
    sub: "Get the clarity, preparation and intelligence to approach the right investors.",
    body: "VenturePrep helps founders understand their fundraising position, strengthen their pitch, practise investor conversations and discover relevant funding opportunities.",
    primaryCta: "Take the Founder DNA check",
    secondaryCta: "Explore VenturePrep",
    note: "Free. About 8 minutes. No account needed to start.",
    gift: "Your first deck review and investor meeting are free too.",
    artLabel: "Gee, the VenturePrep giraffe, looking out towards the horizon",
  },
  meetG: {
    kicker: "Your guide",
    heading: "Meet Gee. Your fundraising scout.",
    speech: "Fundraising can feel like navigating unfamiliar territory. I'm here to help you see what's ahead, understand what matters and prepare for the journey.",
    statement: "Your decisions remain yours. I'll help you make them with a clearer view.",
    howItWorks: [
      "Gee points out what needs attention, from your own results.",
      "The tools do the analysis. Gee never guesses on their behalf.",
      "Gee speaks when you ask, or once at the start of a task. No pop-ups.",
      "Questions about your own startup? Chat with Gee any time.",
    ],
    artLabel: "Gee, the VenturePrep giraffe, thinking",
  },
  problem: {
    kicker: "The gap",
    heading: "Finding investors is not the same as being ready for them.",
    body: "You might have a pitch deck, a business model and a fundraising target. But can you defend your numbers, explain your market and answer the difficult questions?",
    speech: "Let's find out what needs attention before you start knocking on doors.",
    checks: ["Can you defend your numbers?", "Can you explain your market?", "Can you answer the difficult questions?"],
  },
  journey: {
    kicker: "The tools",
    heading: "Five things to get right before you raise.",
    sub: "Each one answers a question investors will ask. Use one, or go through them in order.",
    gStart: "Not sure where to start? Start with Founder DNA. It's free, and every other tool uses it.",
  },
  demo: {
    kicker: "What you get",
    heading: "See what better preparation looks like.",
    speech: "Here's what the tools give back. These are samples from made-up startups, in the same format your results use.",
    sampleLabel: "Sample output · made-up startup",
    seeFull: "See the full sample",
  },
  trust: {
    kicker: "How it works underneath",
    heading: "Better information. More informed decisions.",
    blocks: [
      { title: "Your data stays yours", body: "Decks, notes and answers are private to your account. Nothing goes to an investor unless you share it, for example with a data room link you control." },
      { title: "How the checks are built", body: "Founder DNA scores you against what investors check at your stage. Deck Doctor reads each slide from an investor's point of view and checks your deck against the standard order." },
      { title: "Where investor data comes from", body: "Public sources: fund websites, deal announcements and news. Each match shows why it fits. Always confirm details on the fund's own site before you reach out." },
      { title: "Fictional investors, real questions", body: "Simulator investors are fictional characters. Their focus is modelled on public fund theses, but they never speak for a real person or firm." },
    ],
    trustedHeading: "Businesses that trust VenturePrep",
    liveHeading: "Live from the platform",
    disclaimer: "VenturePrep gives preparation tools and information, not financial or investment advice, and can't guarantee a raise.",
  },
  finalCta: {
    heading: "Before you approach investors, get a clearer view.",
    sub: "Start with your fundraising readiness.",
    cta: "Take the free Founder DNA check",
    secondary: "Sign up free",
    artLabel: "Gee, the VenturePrep giraffe, facing you",
  },
} as const;

/** Businesses that work with VenturePrep (logos in public/brand/trusted/). */
export const TRUSTED_BY = [
  { name: "Kenyan by Blood Foundation", logo: "/brand/trusted/kenyan-by-blood-foundation.png", w: 187, h: 160 },
  { name: "ThatcherX", logo: "/brand/trusted/thatcherx.png", w: 418, h: 160 },
  { name: "The Crib Connect", logo: "/brand/trusted/the-crib-connect.png", w: 169, h: 160 },
  { name: "Studio Haven", logo: "/brand/trusted/studio-haven.png", w: 182, h: 160 },
] as const;

/** The five modules on the landing page. Names are the product's real names. */
export interface JourneyModule {
  slug: ToolSlug; step: string; name: string; also?: string; benefit: string; detail: string; href: string; cta: string;
}
export const G_JOURNEY: JourneyModule[] = [
  { slug: "founder-dna", step: "1", name: "Founder DNA", benefit: "Know where you stand.", detail: "14 questions, free. A readiness score for your stage, your blind spots, and the first questions investors will ask you.", href: "/agent0", cta: "Take the check" },
  { slug: "deck-doctor", step: "2", name: "Deck Doctor", benefit: "See your deck the way an investor reads it.", detail: "A slide-by-slide read, a rewrite for every weak slide, and the slides investors expect that you're missing.", href: "/tools/deck-doctor", cta: "Explore Deck Doctor" },
  { slug: "simulator", step: "3", name: "Pitch Simulator", benefit: "Practise the hard questions before the real meeting.", detail: "A fictional investor pushes on your numbers. The debrief shows where you were strong and where you lost the room.", href: "/tools/simulator", cta: "Explore the Simulator" },
  { slug: "investor-agent", step: "4", name: "Investor Match", benefit: "Find investors who back startups like yours.", detail: "Matches on sector, stage, country and what each fund has actually backed, with the reason for every match.", href: "/tools/investor-agent", cta: "Explore the Investor Match" },
  { slug: "vault", step: "5", name: "Data Room", benefit: "Share information investors can review quickly.", detail: "A checklist for your stage shows what's missing. Share a room with a link and see when it's opened. It lives in your Founder Vault.", href: "/tools/vault", cta: "Explore the Data Room" },
];

// ── Inside the product ───────────────────────────────────────────────────────
export const G_DASHBOARD = {
  firstGreeting: "Welcome. Before we look for investors, let's understand where your fundraising preparation stands.",
  returning: "Here's your next step, based on what you've done so far.",
  allDone: "You've done every step. Keep your materials current as things change.",
};

/** Opening line for each tool, shown once at the top (dismissable). */
export const G_TOOL_INTRO: Partial<Record<ToolSlug, string>> = {
  "founder-dna": "Let's establish your starting point. Answer as accurately as you can. There are no points for guessing.",
  "deck-doctor": "I'll help you understand what an investor might question. Let's look at the evidence behind your story.",
  simulator: "Let's put your pitch under a little pressure. The objective is to identify the questions you need to prepare for.",
  "investor-agent": "I'll scout investors whose record fits your sector, stage and country. A fit is a reason to reach out, not a promise of interest.",
  vault: "Let's make sure the information you share is organised and easy to review.",
};

export const G_RESULTS = {
  dnaComplete: "Your assessment highlights areas that need attention. Let's go through them.",
  dnaNoRisks: "Your answers held up well. The questions investors will ask are below. Prepare for them anyway.",
  deckFirstFinding: (slide: number | null, what: string) =>
    slide ? `Start with slide ${slide}. ${what}` : `Start here. ${what}`,
  deckNoGaps: "No critical gaps in this version. The improvements below are what's left.",
  simComplete: "You handled some questions well. Let's review the areas that need stronger supporting evidence.",
  simAllStrong: "You handled these questions well. Read the debrief anyway: the real meeting will push further.",
  simAllWeak: "Most answers need stronger supporting evidence. Let's go through them one at a time.",
  investorsReady: "Here's what I found. Each match is based on sector, stage, country and what they've backed. It's a reason to reach out, not a sign they're interested. Check their site before you do.",
  roomComplete: "Everything investors usually expect at this stage is here.",
  roomMissing: (n: number) => `${n} item${n === 1 ? "" : "s"} investors usually ask for ${n === 1 ? "is" : "are"} still missing.`,
};

export const G_DECK_GROUPS = {
  critical: { title: "Critical gaps", hint: "Fix these first: an investor is likely to stop here." },
  important: { title: "Important improvements", hint: "Questions an investor will push on." },
  minor: { title: "Minor refinements", hint: "Wording and clarity." },
  strengths: { title: "Existing strengths", hint: "Slides that already do their job." },
} as const;

/** Loading lines. Task-specific, never a fake percentage. */
export const G_LOADING_COPY = {
  generic: "Checking your information.",
  deckRead: "Reading your slides.",
  deckReview: "Reviewing your deck.",
  investors: "Comparing investor criteria.",
  feedback: "Preparing your feedback.",
  results: "Organising your results.",
  dna: "Checking your answers against each other.",
  vault: "Opening your vault.",
  stillWorking: "Still working. This one takes a little longer.",
};

export const G_ERRORS = {
  document: "I couldn't process that document. Check the file format and try again. Your previous work is still here.",
  generic: "Something went wrong on our side. Your work is still here. Try again in a moment.",
  offline: "You're offline. Your work is still here. I'll be ready when you reconnect.",
};

export const G_EMPTY = {
  investors: "No investors match these filters yet. Let's widen the search without losing your criteria.",
  reviews: "No reviews yet. Upload your deck when you're ready.",
  rooms: "No data rooms yet. Start one and I'll show you what investors usually ask for.",
};

export const G_SUCCESS = {
  saved: "Saved.",
  copied: "Copied.",
  sent: "Sent.",
};

/** Reactions: short, and always shown with text so nothing relies on motion. */
export type GEvent =
  | "signup_success" | "assessment_complete" | "deck_analysis_complete"
  | "simulation_complete" | "investor_results_ready" | "validation_error";

export const G_REACTION_TEXT: Record<GEvent, string> = {
  signup_success: "You're in. Let's start with where you stand.",
  assessment_complete: "Your assessment is ready.",
  deck_analysis_complete: "Your deck review is ready.",
  simulation_complete: "Your debrief is ready.",
  investor_results_ready: "Your investor matches are ready.",
  validation_error: "Something needs another look.",
};

// ── Ask Gee: contextual guidance per screen ────────────────────────────────────
// Opened only with the "Ask Gee" button. Each tip points at something the tool
// really does; links go to real screens.
export interface GGuide {
  title: string;
  intro: string;
  tips: string[];
  links: { label: string; href: string }[];
}

export const G_GUIDE: Partial<Record<ToolSlug | "home" | "general", GGuide>> = {
  home: {
    title: "Your Home",
    intro: "Home shows your next step, your readiness score and what would raise it.",
    tips: [
      "Readiness is Founder DNA (20 points), Deck Doctor (40) and the Simulator (40).",
      "\"Your next step\" is the first unfinished step on your path.",
      "Blind spots from your Founder DNA appear as to-dos. Tick them off, then retake.",
    ],
    links: [{ label: "Take Founder DNA", href: "/agent0" }, { label: "Review your deck", href: "/deck/review" }],
  },
  "founder-dna": {
    title: "Founder DNA",
    intro: "Fourteen questions about how you work today. The report quotes your own answers back to you.",
    tips: [
      "Answer for how things are now, not how you'd like them to be.",
      "Specific answers score better than confident ones. Numbers help.",
      "Your blind spots become to-dos on Home. Retake later to see what moved.",
    ],
    links: [{ label: "See a sample report", href: "/tools/founder-dna#sample" }],
  },
  "deck-doctor": {
    title: "Deck Doctor",
    intro: "Upload a PDF. Each slide is read from an investor's point of view.",
    tips: [
      "Critical gaps are missing slides and slides that need a rewrite. Fix those first.",
      "\"No proof\" means a claim without a number or source behind it.",
      "Upload a new version later to see what changed and how your health score moved.",
    ],
    links: [{ label: "See a sample review", href: "/tools/deck-doctor#sample" }, { label: "Practise this deck", href: "/simulation" }],
  },
  simulator: {
    title: "Pitch Simulator",
    intro: "The investor is a fictional character. I won't speak for them; I'll help you read the debrief.",
    tips: [
      "Pick the kind of investor you're about to meet.",
      "Short, specific answers beat long ones. Give the number, then the context.",
      "The debrief lists the questions where you need stronger evidence. Start there.",
    ],
    links: [{ label: "Fix the deck first", href: "/deck/review" }],
  },
  "investor-agent": {
    title: "Investor Match",
    intro: "I match on what investors have actually backed. Here's how to read a match.",
    tips: [
      "Sector, stage and country come from their portfolio and published focus.",
      "Cheque size is shown only when the fund publishes it.",
      "Quotes and contacts come from the fund's own site, with the source linked.",
      "A match is not interest. Check their site before you reach out.",
    ],
    links: [{ label: "Track them in your tracker", href: "/crm" }, { label: "Prepare your data room", href: "/project" }],
  },
  vault: {
    title: "Founder Vault and data rooms",
    intro: "Keep your documents here. Build a data room against the checklist for your stage.",
    tips: [
      "Items marked critical are the ones investors usually stop without.",
      "Upload against a checklist slot, so reviewers find things where they expect them.",
      "Share with a link. You can see when a room is opened.",
    ],
    links: [{ label: "Find investors to share with", href: "/investor-agent" }],
  },
  general: {
    title: "Ask Gee",
    intro: "I can help you find your way around VenturePrep.",
    tips: [
      "Start with Founder DNA if you haven't: every other tool uses it.",
      "Home always shows your next step.",
      "For a question about your own startup, chat with me: tap my head at the bottom of the screen.",
    ],
    links: [{ label: "Go to Home", href: "/dashboard" }, { label: "Take Founder DNA", href: "/agent0" }],
  },
};

export const G_UI = {
  askG: "Ask Gee",
  askGLabel: "Ask Gee for guidance on this screen",
  close: "Close",
  dismiss: "Dismiss",
  gSays: "Gee says",
};
