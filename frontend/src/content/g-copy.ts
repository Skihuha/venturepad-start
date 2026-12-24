// ── MyGee: every line MyGee says ──────────────────────────────────────────────────────
// All of MyGee's dialogue and the landing-page story live here, so the voice stays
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
// Order: hero → trusted by + numbers → how it works →
// Meet MyGee → pricing → questions → final call.
export const G_LANDING = {
  hero: {
    greeting: "Habari! Welcome.",
    kicker: "For founders building in Africa",
    headline: "Everything between you and",
    headlineAccent: "closing the round.",
    sub: "Find investors who back startups like yours, fix your deck, practise the hard questions and share your data room. MyGee, your co-founder, does it with you.",
    primaryCta: "See who funds startups like mine",
    secondaryCta: "Take the Founder DNA check",
    note: "Free to join. Sign up or log in and Investor Match opens.",
    gift: "My gift when you join: 2 investor profiles, 2 deck reviews and 2 pitch practices, yours until you use them.",
    artLabel: "MyGee, the VenturePrep giraffe, looking out towards the horizon",
  },
  trustedBy: {
    label: "Trusted by",
  },
  live: {
    backers: "investors with a startup round in Africa",
    rounds: "funding rounds recorded",
    calls: "funding calls open now",
  },

  meetG: {
    heading: "Meet MyGee. Your co-founder.",
    speech: "I'll go through your deck with you, practise the hard questions, look for investors who back startups like yours and help you win them over. Bring me the rest of the business too.",
    statement: "The decisions stay yours. You just don't have to make them alone.",
    artLabel: "MyGee, the VenturePrep giraffe, thinking",
  },
  howItWorks: {
    kicker: "How it works",
    heading: "See it work before you sign up.",
    sub: "These are examples with made-up startups. Yours is built from your own company.",
    example: "Example",
    rows: [
      { key: "pitch", n: "1", title: "Practise the hard questions first", body: "Sit a full investor meeting before the real one. The investor asks what your stage gets asked, follows up when an answer is thin, and you see each answer rated with a stronger way to say it.",
        points: ["12 to 14 questions, picked for your stage", "Coach mode for practice, or a timed real meeting", "A score out of 100 and the memo they'd write about you"], cta: "How the Pitch Simulator works", href: "/tools/simulator" },
      { key: "deck", n: "2", title: "Fix the slides they'll question", body: "Deck Doctor reads your deck the way an investor would, slide by slide, and gives you the words to change.",
        points: ["The question each slide invites", "The exact words to change, line by line", "What's missing for your stage"], cta: "How Deck Doctor works", href: "/tools/deck-doctor" },
      { key: "match", n: "3", title: "Reach investors who already back your sector", body: "Investor Match lists funds by what they've actually backed, with the reason and the source for each one.",
        points: ["Rounds they've really done", "Who to contact first", "Your outreach and follow-ups in one place"], cta: "How Investor Match works", href: "/tools/investor-agent" },
    ],
    more: "Then share a Data Room and see when it's opened, and go through the term sheet in the Deal Room.",
    moreCta: "See all the tools",
    deckDemo: {
      label: "Deck Doctor", slide: "Slide 5 · Market", was: "The market is worth $5 billion.",
      ask: "How many of those customers can you actually reach?", now: "12,000 pharmacies in Kenya, at $30 a month: $4.3M a year we can reach first.",
      askLabel: "An investor would ask", wasLabel: "Your slide", nowLabel: "Say this instead",
    },
    matchDemo: {
      label: "Investor Match", query: "Health · Seed · Kenya",
      funds: [
        { name: "Acacia Ridge Capital", fit: "Strong fit", why: "Backed 4 health startups in East Africa in 2 years. Led 2 of them." },
        { name: "Blue Kite Ventures", fit: "Good fit", why: "Joined 3 seed rounds in Kenya. One in health." },
        { name: "Long Rains Fund", fit: "Worth a try", why: "Says it backs health. No recent round on record." },
      ],
      foot: "Made-up funds. Yours are real, with a link to each source.",
    },
  },
  finalCta: {
    heading: "Start with investors who already back your sector.",
    sub: "Create your free account and I'll open Investor Match for you.",
    artLabel: "MyGee, the VenturePrep giraffe, facing you",
  },
  disclaimer: "VenturePrep gives preparation tools and information, not financial or investment advice, and can't guarantee a raise.",
} as const;

/** Businesses that work with VenturePrep (logos in public/brand/trusted/). */
export const TRUSTED_BY = [
  { name: "Kenyan by Blood Foundation", logo: "/brand/trusted/kenyan-by-blood-foundation.png", w: 187, h: 160 },
  { name: "ThatcherX", logo: "/brand/trusted/thatcherx.png", w: 418, h: 160 },
  { name: "The Crib Connect", logo: "/brand/trusted/the-crib-connect.png", w: 169, h: 160 },
  { name: "Studio Haven", logo: "/brand/trusted/studio-haven.png", w: 182, h: 160 },
] as const;

/**
 * Quotes from those businesses. Empty until a business gives a real quote and
 * permission to show it; the homepage shows nothing while this is empty.
 */
export const TRUSTED_QUOTES: { quote: string; name: string; role: string; business: string }[] = [];

// ── Inside the product ───────────────────────────────────────────────────────
export const G_DASHBOARD = {
  firstGreeting: "I'm MyGee, your co-founder. Before we look for investors, let's see where we stand.",
  returning: "Here's your next step, based on what you've done so far.",
  allDone: "You've done every step. Keep your materials current as things change.",
  /** "MyGee checked for you": what the background checks found (gee-checks). */
  checksTitle: "MyGee checked for you",
  checksHow: "Every week MyGee runs your last Investor Match search again, and each day it looks for new funding calls that fit your Founder DNA and for numbers in your Vault your deck doesn't show yet. MyGee tells you here; you decide what to do.",
  checksNone: "Nothing new this week. MyGee will look again.",
};

/** Opening line for each tool, shown once at the top (dismissable). */
export const G_TOOL_INTRO: Partial<Record<ToolSlug, string>> = {
  "founder-dna": "Investors back the founder before the product. Let's see what kind of founder they'll meet. Pick what you'd really do: there are no right answers.",
  "deck-doctor": "Let's go through your deck together. I'll read it the way an investor would and show you what they'll question.",
  simulator: "Let's practise your pitch before the real meeting. We're looking for the questions you still need an answer to.",
  "investor-agent": "I'll look for investors whose record fits your sector, stage and country. A fit is a reason to reach out, not a promise of interest.",
  vault: "Let's make sure the information you share is organised and easy to review.",
  "deal-room": "Start with where you are: an offer to check, offers to compare, or a round to plan. I'll explain each clause in plain words.",
  funding: "Save the calls that fit you. I'll keep their deadlines on Home.",
  crm: "Put every investor you talk to here, with a date to follow up. Home reminds you when it's due.",
};

export const G_RESULTS = {
  dnaComplete: "Your assessment highlights areas that need attention. Let's go through them.",
  dnaNoRisks: "Your answers held up well. The questions investors will ask are below. Prepare for them anyway.",
  deckFirstFinding: (slide: number | null, what: string) =>
    slide ? `Start with slide ${slide}. ${what}` : `Start here. ${what}`,
  deckNoGaps: "No critical gaps in this version. The improvements below are what's left.",
  rewriteReady: (n: number, slides: number) => `I rewrote ${n} line${n === 1 ? "" : "s"} across ${slides} slide${slides === 1 ? "" : "s"}, each inside its own box. Your design hasn't moved. Accept the ones that sound like you.`,
  rewriteNothing: "Your words already work where they are. I didn't change anything, and nothing was charged.",
  rewriteSheet: "Here's every slide's new wording, measured to fit the boxes in your PDF. Paste it into your design.",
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
// In MyGee's voice: a co-founder who reads, compares and gets things ready. Only ever
// describes work that is really happening.
export const G_LOADING_COPY = {
  generic: "MyGee is getting things ready…",
  deckRead: "MyGee is reading your slides…",
  deckReview: "MyGee is reviewing your deck…",
  deckRewrite: "MyGee is rewriting your slides inside your own boxes…",
  deckRewriteCheck: "MyGee is drawing both versions to check nothing moved…",
  investors: "Looking for investors who back startups like yours…",
  feedback: "MyGee is writing up your feedback…",
  results: "MyGee is organising your results…",
  dna: "MyGee is checking your answers against each other…",
  vault: "Opening your vault…",
  stillWorking: "Still working. This one takes a little longer.",
  /** Founder DNA report, shown in turn while it builds. */
  dnaSteps: [
    "MyGee is reading every word you wrote…",
    "Checking your answers against each other…",
    "Finding your receipts…",
    "Deciding how hard to push you…",
    "Naming your Founder Type…",
  ],
};

// ── First visit: MyGee introduces itself (/welcome) ───────────────────────────
// Shown once per device to signed-out visitors who press Start. Always skippable.
export const G_WELCOME = {
  hello: {
    heading: "Hi there! I'm MyGee.",
    lines: [
      "I'm your co-founder here. From up here I can see a long way ahead.",
      "We'll go through your deck, practise the pitch, look for investors who back startups like yours and get your applications written.",
      "Don't worry if you're just getting started. We'll take it one step at a time, and the decisions stay yours.",
    ],
    question: "Ready to see where we stand?",
    cta: "Let's begin!",
    skip: "Skip, take me to the free check",
    artLabel: "MyGee, the VenturePrep giraffe, saying hello",
  },
  fork: {
    heading: "First things first… have we met before?",
    body: "Tell me whether you're new here or coming back, and I'll take you to the right place.",
    newTitle: "I'm new here!",
    newBody: "Lovely to meet you. Start with the free Founder DNA: investors back the founder first, so find out what kind of founder you are. No account needed.",
    newCta: "Take the free check",
    newAlt: "Or create an account first",
    backTitle: "I've been here before!",
    backBody: "Welcome back. Our work is where you left it.",
    backCta: "Log in",
    back: "Back",
  },
};

// ── First sign-in: MyGee asks what the founder came to do ─────────────────────
// components/onboarding/OnboardingFlow.tsx. MyGee plays each answer back in one
// line, built from the founder's own words or choice; nothing is added.
export const G_ONBOARD = {
  hello: (name: string) => `Hi${name ? `, ${name}` : ""}. I'm MyGee, your co-founder.`,
  helloBody: "I'll set VenturePrep up around what you're trying to do. Three quick questions, about a minute.",
  helloCta: "Let's go",
  skip: "Skip for now",
  back: "Back",
  heardQ: "Before we start: how did you find us?",
  heardWhy: "We're a small team, so knowing this helps a lot.",
  heardOther: "Where was it?",
  heardSkip: "Rather not say",
  goalQ: "What's the main thing you want to get done here?",
  typeHint: "Or type it in your own words",
  send: "Send",
  /** While gee-onboard plays a typed answer back (at most a few seconds). */
  thinking: "Reading that…",
  /** Phones: answer by voice (lib/gee-onboard.ts). */
  speak: "Answer by voice",
  stop: "Stop recording",
  listening: "Listening. Tap stop when you're done.",
  transcribing: "Writing that down…",
  micBlocked: "I can't hear you: the microphone is blocked. Type your answer instead.",
  noSpeech: "I didn't catch that. Try again, or type it.",
  afterGoal: {
    raise_first: "Your first round. Let's make sure you go in prepared.",
    raise_next: "Another round. Investors will compare it with your last one, so your numbers matter.",
    grant: "Grants and competitions. Fitting the call matters more than the size of the prize.",
    deck: "Your deck. It's often the first thing an investor reads, so it's worth getting right.",
    termsheet: "A term sheet. Let's make sure you know what you'd be agreeing to before you sign.",
    meeting: "An investor meeting. Practising the hard questions is the best use of the time before it.",
    explore: "Looking around is fine. I'll show you where most founders start.",
  } as Record<string, string>,
  afterGoalTyped: (text: string) => `Got it: "${text}".`,
  winQ: "What would get you over the line in the next 30 days?",
  afterWin: (win: string) => `So in the next 30 days, the win is: ${win}.`,
  raisingQ: "Where is your raise right now?",
  planTitle: (name: string) => `Here's where I'd start${name ? `, ${name}` : ""}.`,
  planBody: "Built from what you told me. You can change your goal any time from Home.",
  planStart: "Start here",
  planThen: "Then",
  planGo: (tool: string) => `Start with ${tool}`,
  planPractice: "Put pitch practice in my calendar",
  planHome: "Take me Home",
  planTour: "Show me around first",
  saveError: "I couldn't save your goal just now. The plan below still works, and you can set it again from Home.",
  /** Home: the founder's goal and plan. */
  homeTitle: "Your goal",
  homeWin: "In 30 days:",
  homeChange: "Change",
  homeNone: "Tell MyGee what you're working towards, and Home will put the right tools first.",
  homeNoneCta: "Set my goal (1 minute)",
  /** The goal can't be skipped on first sign-in; this is the only way out. */
  signOut: "Sign out",
  goalRequired: "Pick one to continue. You can change it any time.",
  /** MyGee draws the plan (components/g/GeePlanScene.tsx). */
  sceneGoal: "Your goal",
  /** The weekly slot in the calendar (components/onboarding/PracticeStep.tsx). */
  practiceQ: {
    founder: "Investors push hardest on the questions you haven't practised. Want Pitch Simulator practice in your calendar?",
    investor: "Want a weekly deal review in your calendar? I'll have the rounds that fit you ready.",
    accelerator: "Want a weekly cohort check-in in your calendar?",
    advisor: "Want weekly office hours in your calendar, to answer founders?",
  } as Record<string, string>,
  practiceHow: "How often?",
  practiceAt: "At (Nairobi time)",
  practiceGoogle: "Add to Google Calendar",
  practiceIcs: "Other calendars (.ics)",
  practiceSkip: "Not now",
  practiceDone: "Done",
  practiceSaved: (when: string) => `Saved: ${when}. When your calendar opens, tap Save, then come back here.`,
  practiceDetails: {
    founder: "A practice meeting with an investor character who pushes on your numbers. 20 minutes.",
    investor: "Rounds of the last week that fit your thesis, and what changed in your list.",
    accelerator: "How your cohort is doing, and investors active at their stage.",
    advisor: "Founders' requests and the reports shared with you.",
  } as Record<string, string>,
  homePractice: "Pitch practice:",
  homePracticeAdd: "Add pitch practice to my calendar",
  /** Investors, accelerators and advisors (components/onboarding/RoleOnboarding.tsx). */
  roleHelloBody: "I'll set VenturePrep up around what you're here to do. A few quick questions, about a minute.",
  kindQ: "What kind of investor are you?",
  roleGoalQ: "What's the main thing you want from VenturePrep?",
  afterRoleGoal: (label: string) => `${label}. I'll put that first.`,
  thesisQ: "What do you invest in? Say it the way you'd tell a founder: sectors, stages, countries, cheque size.",
  thesisAccelQ: "Which startups do you take into your programme? Sectors, stage, countries, what you offer.",
  thesisHint: "e.g. Pre-seed and seed fintech in Kenya and Nigeria, $25k to $100k, mostly B2B",
  thesisDraft: "Draft it for me",
  thesisDrafting: "Reading what you invest in…",
  thesisReview: "Here's your thesis as I read it. Change anything that's off, then save.",
  thesisNone: "I couldn't turn that into a thesis. Add a sector, stage or country, or fill it in yourself later.",
  thesisSave: "Save my thesis",
  thesisSelf: "I'll fill it in myself",
  thesisSaved: "Saved. Home's lists now read it.",
  thesisSummaryLead: "So:",
};

// ── Sketch cards: the founder's plan drawn as questions ─────────────────────
// components/g/GSketchCard.tsx. One card per tool in the plan (lib/goals.ts
// StepKey). Drawings show the question the tool answers, never a result: the
// only numbers are the founder's own tracker counts (crm), or none.
export type SketchDiagram =
  | { kind: "fork"; left: string; right: string; outcome: string }
  | { kind: "steps"; items: [string, string, string] }
  | { kind: "search"; query: string }
  | { kind: "funnel"; labels: [string, string, string] };

export const G_SKETCH: Record<string, { title: string; diagram: SketchDiagram; label: string }> = {
  dna: { title: "Am I ready to raise?", label: "Founder DNA", diagram: { kind: "fork", left: "Not yet", right: "Ready", outcome: "What to fix first" } },
  deck: { title: "What will investors question?", label: "Deck Doctor", diagram: { kind: "search", query: "Which slide loses them?" } },
  sim: { title: "Can I answer the hard ones?", label: "Pitch Simulator", diagram: { kind: "steps", items: ["Question", "Your answer", "Debrief"] } },
  investors: { title: "Who do I start with?", label: "Investor Match", diagram: { kind: "fork", left: "Backs your sector", right: "In your country", outcome: "Both: start here" } },
  dataroom: { title: "What will they ask to see?", label: "Founder Vault", diagram: { kind: "steps", items: ["Deck", "Numbers", "Team"] } },
  crm: { title: "Where do investors drop off?", label: "Investor tracker", diagram: { kind: "funnel", labels: ["On your list", "Contacted", "Meetings"] } },
  dealroom: { title: "What am I signing?", label: "Deal Room", diagram: { kind: "search", query: "What does this clause mean?" } },
  funding: { title: "Which calls fit me?", label: "Funding calls", diagram: { kind: "search", query: "Open calls for my sector" } },
  advisors: { title: "Who can check it with me?", label: "Advisors", diagram: { kind: "steps", items: ["Your work", "An advisor", "Comments"] } },
};
export const G_SKETCH_UI = {
  funnelEmpty: "Your numbers appear here once investors are in your tracker.",
  done: "Done",
};

// ── MyGee draws the answer (components/g/GeeDrawing.tsx, lib/gee-draw.ts) ─────
// Drawings from real data only; when the data isn't there, MyGee says so.
export const G_DRAW = {
  funnelTitle: "Your investor funnel",
  funnelBands: ["In your tracker", "Contacted", "Meetings", "Term sheets"] as const,
  funnelEmpty: "Your tracker is empty, so there's nothing to draw yet. Add the investors you're talking to and I'll draw where each one stands.",
  funnelOpen: "Open your tracker",
  timelineTitle: "Your deadlines from today",
  today: "Today",
  days: (n: number) => (n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`),
  timelineEmpty: "No deadlines coming up. Save a funding call or check one with MyGee and it lands here.",
  timelineOpen: "Find funding calls",
  dilutionTitle: "Your round, before and after",
  before: "Before",
  after: "After",
  existing: "You and today's shareholders",
  newInvestors: "New investors",
  dilutionNote: "Simple maths: raise ÷ (pre-money + raise). An option pool, notes or SAFEs change it; the Deal Room works those in.",
  dilutionAsk: "Tell me the raise and the pre-money valuation, like \"raise 500k at a 2M pre-money\", and I'll draw it.",
  dilutionOpen: "Open the Deal Room",
  investorTitle: (name: string) => `${name}: who it invests with`,
  investorTogether: (n: number) => `${n} round${n === 1 ? "" : "s"} together`,
  investorSizes: (n: number) => `Round sizes it joined (${n} with an amount)`,
  investorNone: (name: string) => `${name} isn't in VenturePrep's records yet, so I can't draw it.`,
  investorNoPartners: "No co-investors in our records yet.",
  investorOpen: "See the full profile",
  source: "From VenturePrep's published rounds",
  loading: "Drawing it…",
};

// ── "Ask MyGee about this" (components/g/GeePointer.tsx) ──────────────────────
// What each part of the app is lives in content/gee-anchors.ts.
export const G_POINT = {
  menuAsk: "Ask MyGee about this",
  menuHint: "Shift + right-click opens the browser menu",
  pointButton: "Point at something",
  pointHelpPhone: "Tap Point at something, then tap any part of the screen.",
  pointHelpDesktop: "Right-click any part of the screen, or select it and press ?",
  banner: "Tap anything on the screen and I'll explain it.",
  cancel: "Cancel",
  forYourGoal: "For your goal:",
  open: (tool: string) => `Open ${tool}`,
  followUp: "Ask a follow-up",
  followUpText: (title: string) => `About "${title}": `,
  close: "Close",
};

// ── MyGee walks you round (components/g/GeePointer.tsx walk mode) ─────────────
// "Show me around": MyGee moves from menu item to menu item, one line at each
// (lib/gee-walk.ts picks and orders them by role and the founder's goal).
// Also the first visit to a tool: MyGee goes to the control that starts it and
// says the tool's opening line (G_TOOL_INTRO) there, once.
/** MyGee's colour (lib/gee-colour.ts): onboarding hello and the Ask MyGee panel. */
export const G_COLOUR = {
  title: "Pick my colour",
  help: "For my ring and the outline I draw round things. Only on this device.",
  choose: (name: string) => `Make MyGee's colour ${name}`,
};

export const G_WALK = {
  next: "Next",
  back: "Back",
  done: "Got it",
  skip: "Skip",
  count: (i: number, n: number) => `${i}/${n}`,
  yourPlan: (tools: string) => `Your plan uses ${tools}.`,
  /** One line per menu item, by its data-tour name. */
  stops: {
    "nav-dashboard": "Home: your goal, your next step and what's due. Start each visit here.",
    "m-tab-home": "Home: your goal, your next step and what's due. Start each visit here.",
    "nav-agents": "The tools that do the work: Founder DNA, Deck Doctor, Pitch Simulator, Investor Match and the Deal Room. Each reads what you've told the others.",
    "m-tab-agents": "The tools that do the work: Founder DNA, Deck Doctor, Pitch Simulator, Investor Match and the Deal Room.",
    "nav-opportunities": "Funding calls: grants, competitions and programmes with deadlines, checked daily.",
    "m-tab-funding": "Funding calls: grants, competitions and programmes with deadlines, checked daily.",
    "nav-vault": "Founder Vault: upload your deck and numbers once. Every tool reads them, and you share them as a data room.",
    "home-workspace": "Your investor tracker and advisors live here on Home.",
    "m-tab-more": "Your Vault, investor tracker, advisors, events and settings.",
    "nav-market-intel": "Market: recent deals and investor activity in your sector.",
    "nav-my-panel": "Your panel: founder requests, active jobs and what you've delivered.",
    "nav-insights": "Insights: write articles founders read in the app.",
    "m-tab-more-investor": "Lead investors, co-investors, reports and the investor graph.",
    "nav-investor-home": "Home: your market this week, founders looking for you and your fund.",
    "nav-market-deals": "Deals: every round with its sources. Filter it to your thesis and save the search.",
    "nav-market-trends": "Funding trends: how much is raised, at which stage, where and in which sectors.",
    "m-tab-trends": "Trends: how much is raised, at which stage, where and in which sectors.",
    "nav-market-coinvestors": "Co-investors: who invests together, and who joins whose leads.",
    "venture-chat-phone": "Ask me anything here. Or open Ask MyGee, tap Point at something, and tap any part of the screen.",
    "venture-chat-desktop": "Ask me anything here. Or right-click any part of the screen and I'll explain it.",
  } as Record<string, string>,
  welcomeAdvisor: "Welcome. Here's where you'll work with founders.",
  welcomeInvestor: "Welcome. Here's where to see founders getting ready to raise and where deals are happening.",
  /** The MyGee follower (desktop). */
  followLabel: "MyGee follows my cursor",
  /** "Need a hand?" at the top of Ask MyGee */
  handTitle: "Need a hand?",
  handNext: (step: string) => `Go to my next step: ${step}`,
  handTour: "Show me around (3 stops)",
  handAsk: "Ask MyGee a question",
  /** Hold to talk (phones) */
  holdLabel: "Hold to talk to MyGee",
  holdHint: "Hold the microphone, speak, let go.",
  holding: "Listening… let go when you're done.",
  holdWriting: "Writing that down…",
  holdBlocked: "The microphone is blocked. Allow it in your browser, or type instead.",
  holdNothing: "I didn't catch that. Hold a little longer and try again.",
  followHelp: "MyGee stays quiet. Right-click anything to ask about it.",
};

// ── Sign-up and log-in screens ───────────────────────────────────────────────
export const G_AUTH = {
  signupHeading: "Wonderful! Let's get you started.",
  signupSpeech: "I'm glad you're here. Your account keeps your Founder DNA, deck reviews and investor matches in one place, so I can help you keep track. Founders get my gift too: 2 deck reviews, 2 pitch practices and 2 investor profiles. It takes about 2 minutes.",
  signupMatchSpeech: "Create your free account and I'll open Investor Match, where we find who has funded startups in your sector. Founders get my gift too: 2 investor profiles, 2 deck reviews and 2 pitch practices. It takes about 2 minutes.",
  loginMatchSpeech: "Log in and I'll open Investor Match for you.",
  loginHeading: "Welcome back!",
  loginSpeech: "Our work is waiting. Log in and we'll pick up where you left off.",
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

// ── Ask MyGee: contextual guidance per screen ────────────────────────────────────
// Opened only with the "Ask MyGee" button. Each tip points at something the tool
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
      "\"Your next step\" is the first tool in your goal's plan you haven't used yet, or the next step on your path.",
      "Blind spots from your Founder DNA appear as to-dos. Tick them off, then retake.",
    ],
    links: [{ label: "Take Founder DNA", href: "/agent0" }, { label: "Review your deck", href: "/deck/review" }],
  },
  "founder-dna": {
    title: "Founder DNA",
    intro: "Everyday questions about how you work. The report shows how investors will read you, and what to do about it.",
    tips: [
      "Answer for how things are now, not how you'd like them to be.",
      "There are no right answers. Pick what you would really do, not what sounds good.",
      "Your next moves become to-dos on Home. Retake later to see what moved.",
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
    title: "Ask MyGee",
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
  askG: "Ask MyGee",
  askGLabel: "Ask MyGee for guidance on this screen",
  close: "Close",
  dismiss: "Dismiss",
  gSays: "MyGee says",
  firstTime: "First time here",
};

// ── Founder DNA v4: investors back the founder before the product ───────────
// The quiz reads six traits from everyday scenarios (supabase/functions/_shared/dna-traits.ts).
// MyGee speaks at the start, after each chapter (an early read from the founder's own taps),
// after each story (a play-back from the founder-dna function, or the fallback below), and
// with the report. Keys of `reveal` are the trait ends.
export const G_DNA_V4 = {
  title: "What kind of founder will investors meet?",
  intro: "Investors back the founder before the product. You are the business. Let's find out what kind of founder they'll be meeting.",
  introSub: "About 6 minutes. No right answers: pick what you'd really do.",
  contextIntro: "First, where the business is today. I'll only ask what fits your stage.",
  /** {label} = the stage or raise status the profile already holds. */
  confirm: "I have you as \"{label}\". Still right?",
  chapterDone: "Chapter {n} of 3 done",
  reveal: {
    maker: "Early read: you'd rather build it than sell it.",
    persuader: "Early read: you light up when someone says yes.",
    driver: "Early read: you hold the wheel tight.",
    multiplier: "Early read: you build the team that builds the thing.",
    guardian: "Early read: you check the ice before you skate.",
    leaper: "Early read: you jump, then build the parachute.",
    instinct: "Early read: your gut runs this company.",
    evidence: "Early read: you trust a test over a hunch.",
    anchor: "Early read: once you've decided, you don't move easily.",
    adapter: "Early read: show you why, and you change course fast.",
    visionary: "Early read: you start with the big picture.",
    detailer: "Early read: you start with how it works.",
  },
  revealBalanced: "Early read: you sit in the middle here. That's rarer than you'd think.",
  storyIntro: "Now one in your own words.",
  playbackFallback: "Got it. That tells me a lot about how you work.",
  gateTitle: "Your Founder DNA is ready.",
  gateBody: "Sign up free to see how investors will read you, and what to do about it. We'll email you a copy too. Your answers are saved on this device.",
  reportOpener: "This is the founder an investor meets.",
  roomIntro: "Investors back the founder first. Here's how they'll read you, and how to answer it.",
  complete: "That's you, as an investor sees you across the table. The moves at the bottom are on your Home page as to-dos.",
  isThisYou: "Is this you?",
  thanks: "Thanks. That helps me read founders better.",
  askGee: "Ask MyGee about this",
  /** {reads} = what an investor reads into the trait. */
  askGeeQuestion: "From my Founder DNA, investors may think: \"{reads}\". How should I handle that in a meeting?",
  loading: [
    "MyGee is reading your stories…",
    "Placing you on six traits…",
    "Looking at you the way an investor would…",
    "Picking your three next moves…",
  ],
} as const;

/** MyGee's tasks (components/g/GeeTasks.tsx): prepared work that waits for a yes. */
export const G_TASKS = {
  title: "I've prepared these for you",
  how: "Say yes and I'll do it. Nothing is sent, saved or shared before that.",
  doneTitle: "Done together lately",
  words: "The words (change anything)",
  wish: "Want it different?",
  wishHint: "Shorter, warmer…",
  reword: "Rewrite it",
  rewordKept: "I kept your version: my rewrite added something that wasn't in it.",
  openEmail: "Open in my email",
  emailNote: "It goes from your own email. Once it's sent, tap below and I'll log it in your tracker.",
  look: "Take a look",
  no: "Not now",
  dismissed: "Okay, left for now.",
};
/** Programmes (join page, My programme, checkpoint pitch). */
export const G_COHORT = {
  join: "Good, we're doing this programme together. I'll keep track of the steps and prepare what I can.",
  empty: "You're not in a programme right now. If a hub or accelerator invited you, open the link in their email.",
  checkpoint: "This one counts for your programme. Pitch it as you would in a real room, without help from me. We'll go through it together after.",
};
