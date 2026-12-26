// ── "Ask MyGee about this": what MyGee says about each part of the app ──────────
// components/g/GeePointer.tsx looks up the element the founder right-clicked,
// tapped in "Point at something" mode, or pressed "?" on. Keys are the
// element's data-gee, data-testid or data-tour name (lib/gee-point.ts walks up
// from the element to the nearest one listed here); "page:<tool>" is the
// fallback for anything else on a tool page.
//
// Static text: free, instant, reviewed like all of MyGee's copy (rules in
// config/g-persona.ts). Only "Ask a follow-up" uses an AI call, through MyGee chat.
// Describe what the part does; never a result, a number or a promise.
import type { GoalKey } from "@/lib/goals";

export interface GeeAnchor {
  title: string;
  /** What it is and what to do with it, in one or two short sentences. */
  what: string;
  /** One line for a founder with this goal (lib/goals.ts GoalKey). */
  goal?: Partial<Record<GoalKey, string>>;
  /** Where to go to use it, when that's another page. */
  href?: string;
  /** Tool name for the "Open …" button. */
  tool?: string;
}

const RAISE = "raise_first", NEXT = "raise_next";

export const GEE_ANCHORS: Record<string, GeeAnchor> = {
  // ── Pages (fallbacks) ──────────────────────────────────────────────────────
  "page:home": { title: "Home", what: "Your goal, your next step, your readiness score and what's due. Start each visit here." },
  "page:founder-dna": { title: "Founder DNA", what: "Investors back the founder before the product. Everyday questions show what kind of founder you are, how investors will read you and how to answer it.", href: "/agent0", tool: "Founder DNA" },
  "page:deck-doctor": { title: "Deck Doctor", what: "Upload your deck as a PowerPoint or a PDF. It's read slide by slide the way an investor reads it, with a rewrite for each weak slide.", href: "/deck/review", tool: "Deck Doctor" },
  "page:simulator": { title: "Pitch Simulator", what: "A practice meeting with a fictional investor who pushes on your numbers, then a debrief on where you were strong and where you lost the room.", href: "/simulation", tool: "Pitch Simulator" },
  "page:investor-agent": { title: "Investor Match", what: "Funds that have backed companies like yours, with the evidence for each match and who to contact first.", href: "/investor-agent", tool: "Investor Match" },
  "page:deal-room": { title: "Deal Room", what: "Paste or upload a term sheet or SAFE. Each clause is explained in plain words, with what it means for you in numbers.", href: "/term-sheet", tool: "Deal Room" },
  "page:funding": { title: "Funding calls", what: "Open grants, competitions and programmes with their deadlines. Save the ones that fit and Home reminds you before they close.", href: "/opportunities", tool: "Funding calls" },
  "page:vault": { title: "Founder Vault", what: "Your documents and company facts in one place. Every tool reads them, and you share them with investors as a data room.", href: "/project", tool: "Founder Vault" },
  "page:crm": { title: "Investor tracker", what: "Every investor you're talking to, the stage each conversation is at, and when to follow up.", href: "/crm", tool: "Investor tracker" },
  "page:advisors": { title: "Advisors", what: "People who have raised or invested before. Share a deck review or practice debrief and they comment on it.", href: "/advisors", tool: "Advisors" },
  "page:market": { title: "Market", what: "Recent deals and investor activity in your sector, from public news.", href: "/market-intelligence", tool: "Market" },
  "page:events": { title: "Events", what: "Live sessions and events for founders. Join the ones that fit your stage.", href: "/sessions", tool: "Events" },
  "page:general": { title: "This page", what: "Right-click any part of a tool, or press ? on it, and I'll explain what it does." },

  // ── App menus ──────────────────────────────────────────────────────────────
  "nav-dashboard": { title: "Home", what: "Back to your goal, next step and readiness score.", href: "/dashboard", tool: "Home" },
  "m-tab-home": { title: "Home", what: "Back to your goal, next step and readiness score.", href: "/dashboard", tool: "Home" },
  "nav-opportunities": { title: "Funding", what: "Open grants, competitions and programmes with deadlines.", href: "/opportunities", tool: "Funding calls", goal: { grant: "This is where your plan starts: find the calls you qualify for." } },
  "m-tab-funding": { title: "Funding", what: "Open grants, competitions and programmes with deadlines.", href: "/opportunities", tool: "Funding calls" },
  "nav-vault": { title: "Founder Vault", what: "Your documents and company facts. Every tool reads them; you share them as a data room.", href: "/project", tool: "Founder Vault", goal: { [NEXT]: "Investors in a next round expect a data room. Build it here." } },
  "nav-market-intel": { title: "Market", what: "Recent deals and investor activity in your sector.", href: "/market-intelligence", tool: "Market" },
  "m-tab-market": { title: "Market", what: "Recent deals and investor activity in your sector.", href: "/market-intelligence", tool: "Market" },
  "nav-events": { title: "Events", what: "Live sessions and events for founders.", href: "/sessions", tool: "Events" },
  "m-tab-investors": { title: "Investors", what: "Investor Match: funds that have backed companies like yours.", href: "/investor-agent", tool: "Investor Match" },
  "nav-agents": { title: "Tools", what: "Founder DNA, Deck Doctor, Pitch Simulator, Investor Match and the Deal Room." },
  "nav-agent0": { title: "Founder DNA", what: "What kind of founder you are, how investors will read you and how to answer it.", href: "/agent0", tool: "Founder DNA" },
  "nav-agent1-deck": { title: "Deck Doctor", what: "Your deck read slide by slide the way an investor reads it, with a rewrite for each weak slide.", href: "/deck/review", tool: "Deck Doctor" },
  "nav-agent2-sim": { title: "Pitch Simulator", what: "A practice meeting with a fictional investor who pushes on your numbers, then a debrief.", href: "/simulation", tool: "Pitch Simulator" },
  "nav-agent-investors": { title: "Investor Match", what: "Funds that have backed companies like yours, with the evidence for each.", href: "/investor-agent", tool: "Investor Match" },
  "nav-agent5-terms": { title: "Deal Room", what: "Each clause of a term sheet or SAFE in plain words, and what it means for you in numbers.", href: "/term-sheet", tool: "Deal Room" },
  "nav-crm": { title: "Investor tracker", what: "Every investor you're talking to, the stage each conversation is at, and when to follow up.", href: "/crm", tool: "Investor tracker" },
  "nav-advisors": { title: "Advisors", what: "People who have raised or invested before. Share a deck review or practice debrief and they comment on it.", href: "/advisors", tool: "Advisors" },
  "nav-gee": { title: "Application helper", what: "Paste the questions from a grant or accelerator form and I'll draft each answer from your Vault.", href: "/gee/helper", tool: "Application helper" },
  "nav-my-panel": { title: "Your panel", what: "Founder requests, active jobs and what you've delivered.", href: "/advisor/panel", tool: "your panel" },
  "nav-insights": { title: "Insights", what: "Write articles founders read in the app." },
  "nav-investor-home": { title: "Home", what: "Your market this week, founders looking for you and your fund.", href: "/investor/dashboard", tool: "Home" },
  "nav-market-deals": { title: "Deals", what: "Every African startup round we can source, with its sources and who led.", href: "/market-intelligence?tab=deals", tool: "Deals" },
  "nav-market-trends": { title: "Funding trends", what: "How much is raised each month, at which stage, where and in which sectors.", href: "/market-intelligence?tab=pulse", tool: "Funding trends" },
  "m-tab-trends": { title: "Funding trends", what: "How much is raised each month, at which stage, where and in which sectors.", href: "/market-intelligence?tab=pulse", tool: "Funding trends" },
  "m-tab-deals": { title: "Deals", what: "Every African startup round we can source, with its sources and who led.", href: "/market-intelligence?tab=deals", tool: "Deals" },
  "nav-market-leads": { title: "Lead investors", what: "Who leads rounds, at which stage, where and how often.", href: "/market-intelligence?tab=leads", tool: "Lead investors" },
  "nav-market-coinvestors": { title: "Co-investors", what: "Who invests together, and who joins whose leads.", href: "/market-intelligence?tab=coinvestors", tool: "Co-investors" },
  "nav-market-reports": { title: "Reports", what: "Monthly reports and the market's patterns, each with how many rounds it rests on.", href: "/market-intelligence?tab=patterns", tool: "Reports" },
  "m-tab-agents": { title: "Tools", what: "Founder DNA, Deck Doctor, Pitch Simulator, Investor Match and the Deal Room." },
  "m-tab-more": { title: "More", what: "Everything else: your tracker, advisors, events, settings and the tour." },
  "venture-chat": { title: "MyGee chat", what: "Ask me anything about the business. I know your profile, your Vault and your latest results." },

  // ── Home ───────────────────────────────────────────────────────────────────
  "home-goal": { title: "Your goal", what: "What you told me you came to do, and the three tools I'd use for it, in order. Ticked ones you've already used. Change it any time." },
  "home-goal-none": { title: "Set your goal", what: "Tell me what you're working towards in three quick questions, and Home will put the right tools first." },
  "next-step": { title: "Your next step", what: "The one thing to do next: a gap that came up in both your deck and your practice, or else the next tool in your plan you haven't used." },
  "readiness-score": { title: "Readiness score", what: "Out of 100: Founder DNA counts for 20, your latest deck review for 40 and your practice meetings for 40. The list says what would raise it most.", goal: { termsheet: "With a term sheet in hand, this matters less than understanding what you're signing." } },
  "founder-path": { title: "Your path", what: "The six steps most founders take to get investor-ready, ordered for your goal. Each ticks itself when you've done it." },
  "home-week": { title: "This week", what: "Investors to follow up, funding deadlines, your next practice and what I found in my checks, by date. I email you 7 days and 1 day before a saved deadline." },
  "fix-first": { title: "What to fix", what: "The gaps across your Founder DNA, your deck review and your last practice meeting, biggest first. A gap that shows up in both the deck and the pitch comes first." },
  "home-workspace": { title: "Your workspace", what: "Your investor tracker, advisors and articles." },

  // ── Founder DNA ────────────────────────────────────────────────────────────
  "dna-questions": { title: "Founder DNA questions", what: "Answer for how you work today, not how you'd like to. The report is only useful if it's honest." },
  "dna-type": { title: "Your founder type", what: "How you tend to build, and how investors are likely to read that." },
  "dna-raise": { title: "Should you raise now?", what: "Whether to raise now, what kind of money fits your stage, and what to have in place first.", goal: { [RAISE]: "If it says not yet, the list under it is what to fix before you pitch." } },
  "dna-checklist": { title: "What investors at your stage check", what: "The things investors check at your stage, ticked where your answers show you have them." },
  "dna-receipt": { title: "You said, and what it means", what: "One of your own answers, and what an investor would read into it." },
  "dna-since": { title: "Since last time", what: "What moved since your last Founder DNA." },
  "dna-trait-bars": { title: "How you think", what: "Six traits, each with two ends that are both fine. The words under each bar are the answer that placed you there." },
  "dna-investor-room": { title: "In the investor room", what: "For your strongest traits: what an investor reads into it, the question you'll get, how to answer it and the strength to lead with.", goal: { [RAISE]: "Practise these questions before your first meeting." } },
  "dna-edge": { title: "Your edge", what: "The strengths to put first in your pitch and your deck." },
  "dna-moves": { title: "Your next 3 moves", what: "One move per strong trait, each with the tool that helps. They're also on your Home page as to-dos." },
  "dna-is-this-you": { title: "Is this you?", what: "Tell MyGee how well the report describes you. It helps MyGee read founders better." },
  "dna-context": { title: "Where the business is", what: "MyGee only asks what fits your stage, so nobody with an idea gets asked about users." },
  "dna-save-vault": { title: "Save to your Vault", what: "Keeps this report in your Founder Vault so other tools and your data room can use it." },

  // ── Deck Doctor ────────────────────────────────────────────────────────────
  "deck-upload": { title: "Upload your deck", what: "Your deck as a PowerPoint (.pptx) or a PDF. With the .pptx, Deck Doctor can also rewrite it in your own design. Upload a newer version later and it's matched to your last review." },
  "deck-file": { title: "Your deck file", what: "The PowerPoint or PDF that will be reviewed. One review uses one deck review from your package." },
  "deck-rewrite-offer": { title: "Rewrite my deck", what: "Deck Doctor rewrites the words inside your own text boxes, using this review and your Vault facts. Your template, layout, pictures and charts stay as they are. You accept each change before you download." },
  "rewrite-change": { title: "A proposed change", what: "Your words and the rewrite, side by side, with the finding it answers. It fits the same box in the same number of lines. Accept, edit or keep yours." },
  "rewrite-numbers": { title: "Numbers to fill in", what: "Lines where a number would help but your deck and Vault don't have it. Type the real number or reject the line. Nothing is made up." },
  "deck-share-link": { title: "Share or download this review", what: "Download the full review as a PDF, or copy a link. People with the link see your score and top three changes, and sign up to VenturePrep (free) to download the PDF. Links last 30 days; switch one off any time." },
  "shared-review-download": { title: "The full review", what: "The founder's whole Deck Doctor review as a PDF: every slide, the questions an investor will ask, and the words to change. Sign up or sign in to download it." },
  "rewrite-download": { title: "Download your deck", what: "Your own file with the changes you accepted. Everything else in it is exactly as you made it." },
  "deck-health": { title: "Deck health", what: "An overall score for how well the deck makes the case to an investor. It counts for 40 of your readiness score." },
  "deck-findings": { title: "Findings by priority", what: "What an investor would question, most important first, each tied to a slide." },
  "deck-slide": { title: "A slide", what: "What an investor thinks reading this slide, and a rewrite if it's weak." },
  "deck-map": { title: "Your deck vs. the standard order", what: "The order investors expect a story in, with the slides you're missing. Ones required at your stage are marked." },
  "deck-ask": { title: "Does your ask match?", what: "Checks that the amount on your deck matches what your Vault says you're raising. Investors notice when they differ." },
  "deck-pushback": { title: "What an investor will ask", what: "A question this deck invites, and a way to answer it.", goal: { meeting: "Practise these answers in the Pitch Simulator before your meeting." } },
  "deck-save-vault": { title: "Save to your Vault", what: "Keeps the deck in your Founder Vault, ready for a data room." },
  "deck-export": { title: "Export", what: "Download the review or a slide outline to work on your deck." },

  // ── Pitch Simulator ────────────────────────────────────────────────────────
  "persona-list": { title: "Choose an investor", what: "Fictional investors, each with their own focus and style. None of them is a real person." },
  "sim-dna-questions": { title: "Questions from your Founder DNA", what: "Questions your Founder DNA says an investor will ask you. The practice investor will ask them." },
  "sim-target-investor": { title: "Practising for a real investor", what: "You came from Investor Match: the practice meeting uses what that fund is likely to ask." },
  "sim-areas": { title: "What you'll be asked", what: "The areas an investor covers at your stage, and how much each one counts. Tap an area for a question you may get." },
  "sim-scoring": { title: "How you're scored", what: "How each answer is rated, and how the ratings become your score out of 100." },
  "sim-enter": { title: "Start the meeting", what: "Starts the practice meeting. Answer as you would in the room; you get a debrief at the end." },
  "sim-delta": { title: "Your score", what: "Out of 100, with the change since your last practice meeting. It counts for 40 of your readiness score." },

  // ── Investor Match ─────────────────────────────────────────────────────────
  "agent-confirm": { title: "Your search", what: "Check your sector, stage, country and raise. Matches are only as good as these." },
  "agent-sector": { title: "Sector", what: "The sector investors must have backed. Use the one investors would file you under." },
  "agent-country": { title: "Country", what: "Where you operate. Investors with recent rounds in your country come first." },
  "agent-raise": { title: "Your raise", what: "How much you're raising. Funds whose cheques fit are ranked higher." },
  "agent-less-obvious": { title: "Less obvious first", what: "Puts funds that back companies like yours ahead of well-known names everyone emails." },
  "agent-find": { title: "Find investors", what: "Runs the search. Only strong and good fits use your allowance." },
  "agent-results": { title: "Your matches", what: "Each investor with the evidence: companies like yours they backed and recent rounds.", goal: { [RAISE]: "Add the best few to your tracker, then practise for each in the Simulator." } },
  "agent-card": { title: "An investor", what: "Why this fund fits, who to contact first, their cheque size and how to apply, each with its source." },
  "agent-not-chatbot": { title: "Not in a chatbot's answer", what: "A general chatbot asked the same question didn't name this investor, so fewer founders are likely to find them." },
  "agent-peers": { title: "Companies they backed", what: "Companies like yours this investor has funded, with the source." },
  "agent-sector-map": { title: "Who backs your sector now", what: "Which investors have been most active in your sector over the years you choose." },
  "agent-draft": { title: "Write my first email", what: "A first email to this investor, built from your Vault and their portfolio. Edit it before you send." },
  "agent-prep": { title: "Before you pitch them", what: "What this fund is likely to ask, and a practice meeting with those questions." },
  "agent-practise": { title: "Practise for this investor", what: "Opens the Pitch Simulator with this fund's likely questions." },
  "agent-outcomes": { title: "What happened", what: "Tell us if they replied or met you. It goes to your tracker and helps other founders see real reply rates." },
  "agent-export": { title: "Email me these investors", what: "Sends you the list with a spreadsheet you can open in Excel or Google Sheets." },
  "agent-add-all": { title: "Add to tracker", what: "Puts these investors in your investor tracker so you can follow each conversation." },

  // ── Deal Room ──────────────────────────────────────────────────────────────
  "deal-start": { title: "Where are you in your raise?", what: "Pick where you are: checking an offer, comparing offers, or planning a round." },
  "deal-list": { title: "Your deals", what: "Term sheets and SAFEs you've added, with each version you uploaded." },
  "deal-verdict": { title: "The verdict", what: "One line on the deal overall: what's standard, and what deserves a second look." },
  "explain-card": { title: "A clause, explained", what: "What this clause says in plain words, what's usual, and what it would mean for you." },
  "price-panel": { title: "Price my round", what: "Work out the valuation, dilution and what each investor gets for the amount you raise." },
  "compare-table": { title: "Compare offers", what: "Two offers side by side: the deal, the dilution and the terms that differ." },
  "counter-email": { title: "Counter email", what: "A polite email asking for changes to the terms you want to push back on. Edit it before sending." },
  "version-diff": { title: "What changed", what: "The differences between two versions of the same term sheet." },

  // ── Funding calls ──────────────────────────────────────────────────────────
  "opps-saved": { title: "Saved calls", what: "Only the calls you saved. Home lists their deadlines." },
  "opp-apply-gee": { title: "Apply with MyGee", what: "Opens the application helper: I draft each answer from your Founder Vault, within the word limit." },
  "opps-more": { title: "More calls", what: "Shows the next calls in the list." },

  // ── Investor tracker ───────────────────────────────────────────────────────
  "crm-import": { title: "Import investors", what: "Add investors from a spreadsheet (CSV) you already keep." },
  "crm-follow-up": { title: "Follow up by", what: "The date you want to follow up. Home reminds you when it's due." },
  "crm-empty": { title: "Your tracker", what: "Empty for now. Add investors from Investor Match, import a spreadsheet, or add one by hand." },
};

/** MyGee's word for a part that has no notes of its own: the page's. */
export const GEE_ANCHOR_KEYS = new Set(Object.keys(GEE_ANCHORS));
