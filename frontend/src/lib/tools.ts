// ── Tool catalog ─────────────────────────────────────────────────────────────
// One description per founder tool, used by: the intro line at the top of
// each tool (what it does, what it uses), first-visit hints, the public
// preview pages (/tools/:slug) with clearly labelled samples, "What's next"
// after each tool, the search box and the Home path checklist.
//
// Truth rule: samples are made up and always shown under a "Sample" label.
// Names here are the plain names used everywhere (no A0–A4 codes).

export type ToolSlug =
  | "founder-dna" | "deck-doctor" | "simulator" | "investor-agent" | "deal-room"
  | "funding" | "market" | "vault" | "crm" | "advisors" | "events";

export interface SampleBlock { heading: string; lines: string[] }

export interface ToolInfo {
  slug: ToolSlug;
  name: string;
  href: string;
  /** One line: what it does. */
  oneLine: string;
  /** Feature key for the cost badge (lib/billing FEATURE_UNIT); absent = free. */
  feature?: string;
  /** Plain-words cost for signed-out visitors. */
  costText: string;
  whatYouGet: string[];
  /** 2–3 first-visit tips shown inside the tool. */
  hints: string[];
  /** Labelled sample output for the preview page. */
  sample?: { title: string; blocks: SampleBlock[] };
  /** "What's next" after using this tool. */
  next: { label: string; href: string }[];
}

export const TOOLS: ToolInfo[] = [
  {
    slug: "founder-dna", name: "Founder DNA", href: "/agent0",
    oneLine: "Investors back the founder before the product. Everyday questions, free: what kind of founder you are, how investors will read you and how to answer it.",
    costText: "Free",
    whatYouGet: ["What kind of founder you are, on six traits", "How investors will read your strongest traits", "The questions they'll ask, and how to answer them", "Your next 3 moves, each with the tool that helps"],
    hints: ["Pick what you would really do, not what sounds good.", "There are no right answers: both ends of every trait are fine.", "Your result shapes the feedback in every other tool."],
    sample: {
      title: "Sample Founder DNA report (made-up founder)",
      blocks: [
        { heading: "Founder type: The Architect", lines: ["Guardian, Evidence, Driver: careful with money, wants a test before a decision, holds the wheel."] },
        { heading: "In the investor room", lines: ["Guardian. An investor may think: \"Will this founder ever think big enough?\"", "You'll be asked: \"What does this look like at a hundred times the size?\"", "Answer it: a five-year picture and the one bet that unlocks it."] },
        { heading: "Your edge", lines: ["Discipline with money: low burn, long runway, no surprises.", "Numbers investors can trust, and a clean due diligence."] },
      ],
    },
    next: [{ label: "Fix your deck with Deck Doctor", href: "/deck/review" }, { label: "See your path on Home", href: "/dashboard" }],
  },
  {
    slug: "deck-doctor", name: "Deck Doctor", href: "/deck/review", feature: "deck_doctor",
    oneLine: "Upload your deck (PowerPoint or PDF). A slide-by-slide read from an investor's point of view, with rewrites for weak slides.",
    costText: "Uses 1 deck review",
    whatYouGet: ["A score for each slide and the deck overall", "What an investor thinks on each slide", "A rewrite for every weak slide", "The missing slides investors expect"],
    hints: ["Upload a PowerPoint or PDF; from Google Slides, download it as either first.", "Save your deck to the Founder Vault in one tap, ready for a data room.", "Upload a new version later to see what changed."],
    sample: {
      title: "Sample deck review (made-up startup)",
      blocks: [
        { heading: "Overall: 62 / 100", lines: ["Clear problem and traction; the ask and use of funds are vague."] },
        { heading: "Slide 4: Market", lines: ["Investor read: \"TAM of $50B for all of Africa isn't your market.\"", "Rewrite: start from the 120,000 pharmacies in Kenya you can reach, then show the next two countries."] },
        { heading: "Missing", lines: ["A slide on how you get customers and what each one costs."] },
      ],
    },
    next: [{ label: "Practise with this deck in the Simulator", href: "/simulation" }, { label: "Find investors who fit", href: "/investor-agent" }],
  },
  {
    slug: "simulator", name: "Pitch Simulator", href: "/simulation", feature: "simulation",
    oneLine: "Pitch to a tough practice investor (a fictional character) and see exactly where you lost the room.",
    costText: "Uses 1 pitch practice",
    whatYouGet: ["A live meeting with a fictional investor modelled on a real fund's public thesis", "Hard follow-up questions on your numbers", "A scorecard: where you were strong and where you lost them", "What to change before the real meeting"],
    hints: ["Pick the kind of investor you're about to meet.", "Answer as you would in the real meeting; short answers are fine.", "Run it again after changes to see your score move."],
    sample: {
      title: "Sample Simulator moment (made-up pitch)",
      blocks: [
        { heading: "Investor (fictional)", lines: ["\"You say 40% month-on-month growth. From what base, and for how many months?\""] },
        { heading: "Founder", lines: ["\"From 30 pharmacies to 140 over five months.\""] },
        { heading: "Scorecard note", lines: ["Good: specific numbers. Lost them: no churn figure when asked twice."] },
      ],
    },
    next: [{ label: "Find investors who fit", href: "/investor-agent" }, { label: "Tighten the deck in Deck Doctor", href: "/deck/review" }],
  },
  {
    slug: "investor-agent", name: "Investor Match", href: "/investor-agent", feature: "investor",
    oneLine: "Describe your startup once. Get the funds that back your sector, stage and country, and why each one fits.",
    costText: "Uses your investor profiles",
    whatYouGet: ["A shortlist of real funds from our investor directory", "Why each one fits your sector, stage and country", "Their recent deals in your space", "Add them to your tracker in one tap"],
    hints: ["Your profile fills the form for you; check it before running.", "Open a fund to see its recent deals and who it co-invests with.", "Add the ones you like to your tracker to plan outreach."],
    sample: {
      title: "Sample investor match (made-up fund and startup)",
      blocks: [
        { heading: "Strong fit: Savanna Seed Partners (made-up)", lines: ["Backed four health startups in East Africa in the last two years.", "Writes first cheques at pre-seed and seed. Published cheque: $100k–$500k.", "Source: the fund's own website and its deal announcements."] },
        { heading: "Before you pitch them", lines: ["Expect: \"Who pays, the pharmacy or the patient?\"", "A match is a reason to reach out, not a sign of interest."] },
      ],
    },
    next: [{ label: "Add them to your investor tracker", href: "/crm" }, { label: "Prepare your data room", href: "/project" }],
  },
  {
    slug: "deal-room", name: "Deal Room", href: "/term-sheet", feature: "deal_review",
    oneLine: "Upload a term sheet. Every clause in plain English, what's standard, what to push back on, and your dilution.",
    costText: "Uses 1 term sheet read",
    whatYouGet: ["Each clause explained in plain English", "What's standard and what's not, for your stage", "What to push back on", "Your dilution, round by round"],
    hints: ["No term sheet yet? Try the sample to see how it reads.", "The calculators work without uploading anything.", "Share a data room with investors from your Founder Vault."],
    sample: {
      title: "Sample clause read (made-up term sheet)",
      blocks: [
        { heading: "Liquidation preference: 2x participating", lines: ["Not standard at seed. The usual ask is 1x non-participating.", "Push back: ask for 1x non-participating; offer a shorter pro-rata window instead."] },
      ],
    },
    next: [{ label: "Share a data room", href: "/project" }, { label: "Talk to an advisor", href: "/advisors" }],
  },
  {
    slug: "funding", name: "Funding", href: "/opportunities",
    oneLine: "Grants, competitions and accelerators open now across Africa, closing soonest first.",
    costText: "Free",
    whatYouGet: ["Open calls with deadlines and links to the official page", "Filters by sector, country and type", "Companies raising like you"],
    hints: ["Save a call for email reminders, or add its deadline to your calendar.", "Check \"Raising like you\" to see who is funding companies like yours."],
    next: [{ label: "See who invests in your space", href: "/market-intelligence" }],
  },
  {
    slug: "market", name: "Market", href: "/market-intelligence",
    oneLine: "Deals, active investors and what's heating up in your sector and country.",
    costText: "Free",
    whatYouGet: ["Signals for your sector and country", "Market reports", "Recent deals"],
    hints: ["Signals change weekly as new deals come in.", "Tap a fund to see its deals and co-investors."],
    next: [{ label: "Find investors who fit", href: "/investor-agent" }],
  },
  {
    slug: "vault", name: "Founder Vault", href: "/project",
    oneLine: "Your documents in one place, and data rooms you can share with investors.",
    costText: "Free",
    whatYouGet: ["One place for your deck, financials and company documents", "A checklist of what investors ask for", "Shareable data rooms with view tracking"],
    hints: ["Start with the checklist: deck, financials, cap table, incorporation.", "Other tools read your documents from here."],
    sample: {
      title: "Sample seed data room (made-up startup)",
      blocks: [
        { heading: "7 of 10 expected items in place", lines: ["In place: pitch deck, cap table, certificate of incorporation, one-pager."] },
        { heading: "Missing: investors usually stop without these", lines: ["Financial model", "Shareholders' agreement and prior investment documents"] },
        { heading: "Shared", lines: ["One link per investor. You see when the room is opened."] },
      ],
    },
    next: [{ label: "Track investors in your tracker", href: "/crm" }],
  },
  {
    slug: "crm", name: "Investor tracker", href: "/crm",
    oneLine: "Track every investor conversation, with outreach drafts and follow-up reminders.",
    costText: "Free",
    whatYouGet: ["A pipeline from first contact to term sheet", "Outreach drafts and follow-ups", "Import from the Investor Match or a CSV"],
    hints: ["Import your existing spreadsheet as a CSV.", "Set a follow-up date and we'll remind you."],
    next: [{ label: "Find more investors", href: "/investor-agent" }],
  },
  {
    slug: "advisors", name: "Advisors", href: "/advisors",
    oneLine: "Book an experienced advisor to review your deck, model or strategy.",
    costText: "Priced per session",
    whatYouGet: ["Vetted advisors with their expertise and reviews", "A shared workspace for files and messages"],
    hints: ["Check each advisor's price and response time before booking."],
    next: [{ label: "Back to your path", href: "/dashboard" }],
  },
  {
    slug: "events", name: "Events", href: "/sessions",
    oneLine: "Pitch nights, demo days and founder sessions near you and online.",
    costText: "Free",
    whatYouGet: ["Upcoming events with dates and links"],
    hints: ["Add an event to your calendar from its card."],
    next: [{ label: "Back to your path", href: "/dashboard" }],
  },
];

export function toolBySlug(slug: string | undefined): ToolInfo | undefined {
  return TOOLS.find((t) => t.slug === slug);
}

/** Tool for an in-app path ("/deck/review?x" → Deck Doctor). */
export function toolForPath(pathname: string): ToolInfo | undefined {
  return TOOLS.find((t) => pathname === t.href || pathname.startsWith(t.href + "/"));
}
