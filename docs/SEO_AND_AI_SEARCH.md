# Being found: Google, Bing, ChatGPT, Perplexity, Gemini, Claude

Decided 24 Dec 2026: public pages may name up to 10 investors each, and AI companies may read
and train on the public pages. The homepage still shows no investor names.

## How it works

| Piece | Where |
|---|---|
| Titles, descriptions, structured data | `frontend/src/lib/seo.ts` (one source for the HTML and the browser) |
| Pages written as HTML at build | `frontend/scripts/prerender.mjs`, `frontend/src/prerender.tsx`; the app takes over in `lib/start.ts` |
| Investor and seed-size pages | `rebuild_public_pages()` nightly at 05:26 Nairobi → `public_pages` → `public_page(key)`, `public_page_index()` |
| Guides | `frontend/src/lib/guides.ts` (titles repeated in `guides-index.ts`) |
| Fresh pages | `.github/workflows/daily-rebuild.yml` at 06:17 Nairobi, and after each database deploy |
| Real 404s | `vercel.json`: only addresses with a private part are rewritten, to `/app.html`; the rest answer 404 |
| Where visits come from | `lib/traffic-source.ts` → Admin › Funnel › "Where people come from" |

**To add a public page:** a route in `App.tsx`, a row in `STATIC` in `lib/seo.ts`, a `<Route>` in
`src/prerender.tsx`, a row in `config/page-scorecard.ts`. The build stops if a public page has no
heading, under 60 words, or the title or description of another page.

**The build stops on Vercel production when the database can't be reached**; the live version stays.
To ship anyway, set `PRERENDER=off` for that build.

**Which investor pages exist:** a country and sector with 8 rounds and 20 investors in 3 years (it stays
up down to 5 and 12), and the 25 funds in most rounds. More appear by themselves as data fills. Raise
`FUNDS` in a new migration only when Search Console shows most of the first 25 as indexed.

## Set up once (needs the owner's accounts)

1. **Daily rebuild.** Vercel › Project › Settings › Git › Deploy Hooks: name "daily", branch `main`. Copy the
   address into GitHub › Settings › Secrets and variables › Actions as `VERCEL_DEPLOY_HOOK`.
2. **Google Search Console.** Add the domain `ventureprepservices.com`, verify by DNS, submit `sitemap.xml`.
   Ask for indexing of `/`, `/investors`, `/seed-round-size`, `/africa-funding`, `/funding-calls`.
3. **Bing Webmaster Tools.** Import from Search Console. Bing's index also feeds other assistants.
4. **First monthly report.** Market › Reports: draft, read, publish. It gets its own page on the next rebuild.

## Every week (about 2 hours)

1. Ask the 25 questions below in ChatGPT, Perplexity and Google, signed out or in a private window.
   Log: date, question, tool, named us (yes/no), linked us (yes/no), who was named instead.
2. Admin › Funnel › Where people come from: visits and sign-ups per source.
3. Search Console: pages indexed, and searches where we show at positions 5 to 20. Improve that page's first answer.
4. Send 5 messages from the templates below.

### The 25 questions

Investors: Who invests in fintech startups in Kenya? · Which VCs fund Nigerian startups? · Seed investors in Egypt ·
Climate investors in East Africa · Agritech investors in Kenya · Investors in South African fintech · What has Enza Capital invested in? · Which funds back pre-seed startups in Africa?

Data: How big is a seed round in Africa? · How much did African startups raise this year? · Median Series A in Africa · Which African country raises the most startup funding? · Where can I find African startup funding data?

Getting ready: What slides should a pitch deck have? · What questions do investors ask at pre-seed? · What goes in a data room for a startup? · How do I raise a first round in Kenya? · How much equity do I give up with a SAFE? · What is a normal valuation cap for an African startup?

Tools: Best tools for African founders raising money · Pitch deck review for African startups · Practise a pitch with an investor online · How do I find investors for my startup in Africa?

Funding: Grants open now for African startups · Accelerators in Africa accepting applications

## Words to use everywhere

Same sentence on LinkedIn, Crunchbase, directories and in every bio, so search engines and assistants connect them:

> VenturePrep helps founders in Africa find investors who back startups like theirs, and get their deck and pitch ready.

When a profile exists, add its address to `sameAs` in `lib/seo.ts`.

**Profiles, in order:** LinkedIn company page, Crunchbase, F6S, Product Hunt, YouTube, G2 or Capterra once customers can review.

## Messages (change every bracket; send only true numbers)

**To a journalist**
> Hi [name], I read your piece on [article]. We count African startup rounds from published articles, each linked to its source. The median seed round over the last two years is [number from /seed-round-size]. The full table by country is here: [link]. Use it freely with a link; I can pull a cut for [their beat] if useful.

**To a hub or accelerator**
> Hi [name], your founders at [hub] may find this useful: investors who backed [sector] startups in [country], each with the article. It's free and needs no sign-up: [link]. If you keep a resources page, you're welcome to add it. Tell us what's missing and we'll fix it.

**To a fund with a page**
> Hi [name], we list [fund]'s published African rounds here: [link]. If anything is wrong or missing, tell me or claim the page and correct it.

**Answering in a community** (Reddit, LinkedIn, founder groups)
> Answer the question fully in the post first. Say you work on VenturePrep. Link one page only if it adds something. Never post from a second account.

## Before spending more time on it

- A person should read the four guides and put their name on them. Named authors with real experience are trusted more.
- Add the people behind VenturePrep to `/about`.
- Nobody can promise a place in ChatGPT's answers. Judge it on visits and sign-ups by source after 8 weeks.
