// ── Guides (/guides/:slug) ───────────────────────────────────────────────────
// Plain answers to questions founders ask before a raise. The lists come from the same
// rules the tools use (deck slides per stage, the Simulator's questions, the data room
// checklist), so a guide can't drift from the product. No invented numbers, no legal advice.
import { JOBS, REQUIRED, jobLabel, type Stage } from "../../../supabase/functions/_shared/deck-core.ts";
import { CHECKLIST, checklistFor, type RoomStage } from "@/lib/dataroom-checklists";

export interface GuideSection { heading: string; text?: string[]; list?: string[]; ordered?: boolean; links?: { label: string; to: string }[] }
export interface Guide {
  slug: string; title: string; description: string; updated: string;
  /** The answer, first. */
  answer: string;
  sections: GuideSection[];
  next: { label: string; to: string };
}

const does = (id: string) => JOBS.find((j) => j.id === id)?.does ?? "";
const slides = (stage: Stage) => REQUIRED[stage].map((j) => `${jobLabel(j)}: ${does(j)}.`);
const added = (stage: Stage, before: Stage) => REQUIRED[stage].filter((j) => !REQUIRED[before].includes(j)).map((j) => `${jobLabel(j)}: ${does(j)}.`);
const room = (stage: RoomStage) => checklistFor(stage).map((c) => `${c.label}: ${c.why}`);
const roomAdded = (stage: RoomStage, before: RoomStage) => CHECKLIST.filter((c) => c.stages.includes(stage) && !c.stages.includes(before)).map((c) => `${c.label}: ${c.why}`);

export const GUIDES: Guide[] = [
  {
    slug: "pitch-deck-slides",
    title: "What slides should a pitch deck have?",
    description: "The slides investors expect at pre-seed, seed and Series A, in order, and what each one has to prove. The same list Deck Doctor checks.",
    updated: "2026-12-24",
    answer: `A pre-seed deck needs ${REQUIRED.pre_seed.length} slides: ${REQUIRED.pre_seed.map((j) => jobLabel(j).toLowerCase()).join(", ")}. A seed deck needs ${REQUIRED.seed.length}, adding traction and how the business makes money. A Series A deck needs ${REQUIRED.series_a.length}. This is the list Deck Doctor, VenturePrep's deck review, checks at each stage.`,
    sections: [
      { heading: "Pre-seed: the slides to have", text: ["There is little data at this stage, so the deck has to show a real problem, a clear idea and why you are the person to do it."], list: slides("pre_seed"), ordered: true },
      { heading: "Seed: add these", text: ["Keep the pre-seed slides. Now investors also want proof that people use it and pay for it."], list: added("seed", "pre_seed") },
      { heading: "Series A: add these", list: added("series_a", "seed") },
      { heading: "How long should it be?", text: ["Keep the main deck to about 10 to 15 slides and move the rest to an appendix.", "Aim for under 60 words a slide. If a slide needs a paragraph to make sense, it is doing two jobs: split it or cut it."] },
      { heading: "Mistakes that cost you the meeting", list: [
        "A market slide with one huge number for the whole continent. Start from the customers you can reach, times what they pay, then show where you go next.",
        "Growth as a percentage with no starting point. Say from what number, to what number, over how many months.",
        "An ask with no plan. Say how much, how many months it lasts, and what you will have reached by then.",
        "Numbers that differ between slides. Check every figure appears the same way each time.",
      ] },
    ],
    next: { label: "Check your deck with Deck Doctor", to: "/tools/deck-doctor" },
  },
  {
    slug: "investor-questions",
    title: "What questions will investors ask you?",
    description: "Questions to practise before a first investor meeting at pre-seed, seed and Series A, and what a strong answer includes.",
    updated: "2026-12-24",
    answer: "At pre-seed, investors mostly ask about you: why this problem, why you, and what early signs you have. At seed, the questions move to traction, customers and what one customer costs and earns. At Series A, expect growth, retention and margins, number by number. These are the areas VenturePrep's Pitch Simulator practises at each stage.",
    sections: [
      { heading: "Pre-seed questions", list: [
        "Why are you the person to build this?",
        "How did you find this problem, and who feels it most?",
        "What have you built so far, and who is using it?",
        "Has anyone paid you yet, or promised to?",
        "How big can this get? Start from the number of customers and what each one pays.",
        "How much are you raising, and what does it get you to?",
      ] },
      { heading: "Seed questions", list: [
        "Where is revenue today, and how fast is it growing?",
        "Do customers come back?",
        "Walk me through how you won your last customer, from first contact to payment.",
        "What does it cost you to get a customer, and how long until you earn it back?",
        "What is the biggest gap on your team?",
        "How much runway do you have, and what do you need to show to raise a Series A?",
      ] },
      { heading: "Series A questions", list: [
        "Give me revenue today and growth over the last twelve months.",
        "Do older customers spend more over time?",
        "Break down the cost of winning a customer by channel.",
        "Could a new salesperson hit their target with the way you sell today?",
        "What stops a well-funded competitor from copying this in a year?",
        "What is the plan if growth stalls?",
      ] },
      { heading: "What a strong answer has", list: [
        "The number first, then the story behind it.",
        "A date and a starting point: \"from 30 pharmacies to 140 over five months\" beats \"40% growth\".",
        "The weak spot, said before they find it, and what you are doing about it.",
        "An end. Answer the question, then stop.",
      ] },
      { heading: "When you don't know", text: ["Say so, say when you will send it, and send it. A guess that turns out wrong in due diligence costs more than \"I don't have that number with me\"."] },
    ],
    next: { label: "Practise with the Pitch Simulator", to: "/tools/simulator" },
  },
  {
    slug: "data-room-checklist",
    title: "What goes in a startup data room?",
    description: "A data room checklist for African startups at pre-seed, seed and Series A: what investors expect to find and why they look for it.",
    updated: "2026-12-24",
    answer: `At pre-seed, a data room needs ${checklistFor("pre_seed").length} items, starting with your deck, certificate of incorporation, cap table and financial model. At seed, investors expect ${checklistFor("seed").length}, adding accounts, licences and existing investment documents. This is the checklist VenturePrep's Founder Vault uses.`,
    sections: [
      { heading: "Pre-seed checklist", list: room("pre_seed") },
      { heading: "Add these at seed", list: roomAdded("seed", "pre_seed") },
      { heading: "Add these at Series A", list: roomAdded("series_a", "seed") },
      { heading: "The ones investors stop without", text: ["If you only have a day, get these in place first."], list: CHECKLIST.filter((c) => c.critical).map((c) => c.label) },
      { heading: "Before you share it", list: [
        "Give each investor their own link, so you can see who opened what and switch one off.",
        "Check that the numbers in the deck match the accounts.",
        "Leave out customers' personal data and anything a contract says you can't share.",
        "Send the deck first. Share the full room when an investor asks for it.",
      ] },
    ],
    next: { label: "Build your data room in Founder Vault", to: "/tools/vault" },
  },
  {
    slug: "raise-first-round-kenya",
    title: "How do you raise a first round in Kenya?",
    description: "Eight steps to a first raise for founders in Kenya: who has backed startups like yours, what to prepare, and the documents investors ask for.",
    updated: "2026-12-24",
    answer: "Start with investors who already back startups in your sector in Kenya, get your deck and documents ready before you write to them, and contact them in small groups so you can improve between meetings. VenturePrep lists investors by sector from published rounds, each with its article.",
    sections: [
      { heading: "The steps", ordered: true, list: [
        "Decide what the money is for. Write down what you will have reached when it runs out, then work back to the amount.",
        "Check what rounds like yours look like. Compare your number with recent seed rounds.",
        "List 20 to 30 investors who backed a startup in your sector, in Kenya or nearby, in the last three years. Skip funds that only say they invest there.",
        "Get the deck to the point where a stranger can say what you do after one slide.",
        "Prepare the documents below before the first meeting, not after someone asks.",
        "Write to a first group of five to ten. Say which of their investments made you write.",
        "After each meeting, write down the questions you answered badly and fix them before the next group.",
        "Before you sign, work out how much of the company you will own afterwards, and have a lawyer read the terms.",
      ], links: [{ label: "How big is a seed round in Africa?", to: "/seed-round-size" }, { label: "Investors by country and sector", to: "/investors" }, { label: "Dilution calculator", to: "/tools/dilution-calculator" }] },
      { heading: "Documents to have ready in Kenya", list: [
        "Certificate of incorporation from the Business Registration Service (BRS).",
        "Cap table: who owns what today, including anything promised.",
        "KRA PIN and tax compliance certificate.",
        "Any licence your sector needs, for example from the Central Bank of Kenya for some financial services.",
        "Data protection registration, if you handle personal data and the rules apply to you.",
        "Financial model, and management accounts if you are already trading.",
      ], text: ["Rules change and depend on your business. Check with the authority or a lawyer; this is not legal advice."] },
      { heading: "Money that isn't equity", text: ["Grants, competitions and accelerators can pay for the proof an investor will ask for. Check who can apply and the closing date on the funder's own page."], links: [{ label: "Funding calls open now", to: "/funding-calls" }] },
    ],
    next: { label: "See who funds startups like yours", to: "/investors" },
  },
];
export const guideBySlug = (slug: string | undefined) => GUIDES.find((g) => g.slug === slug);
