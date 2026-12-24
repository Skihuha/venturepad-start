// Titles only, so every page can name a guide without downloading the guides themselves.
// test/seo.test.ts checks they match lib/guides.ts.
export const GUIDES: { slug: string; title: string; description: string; updated: string }[] = [
  { slug: "pitch-deck-slides", title: "What slides should a pitch deck have?", updated: "2026-12-24", description: "The slides investors expect at pre-seed, seed and Series A, in order, and what each one has to prove. The same list Deck Doctor checks." },
  { slug: "investor-questions", title: "What questions will investors ask you?", updated: "2026-12-24", description: "Questions to practise before a first investor meeting at pre-seed, seed and Series A, and what a strong answer includes." },
  { slug: "data-room-checklist", title: "What goes in a startup data room?", updated: "2026-12-24", description: "A data room checklist for African startups at pre-seed, seed and Series A: what investors expect to find and why they look for it." },
  { slug: "raise-first-round-kenya", title: "How do you raise a first round in Kenya?", updated: "2026-12-24", description: "Eight steps to a first raise for founders in Kenya: who has backed startups like yours, what to prepare, and the documents investors ask for." },
];
