# Investor & Startup Knowledge Graph: plan

Status: **data layer built and crawling** (2026-12-02). The UI comes after the graph is big.
Decisions: global scope (not Africa-only), no caps on co-investors (the UI chooses how many to show), the data should map itself by following the chain.

**Live state (2026-12-02):**
- **Nodes:** 2,658 investors, 1,587 startups.
- **Links:** 2,899 investment links, 6,176 co-investor pairs, 15,696 startup pairs sharing investors. The most-connected investor has 101 co-investors.
- **Built:**
  - resolver and reversible merges;
  - Wikidata seed;
  - `graph-crawl` running every 3 minutes;
  - review queues (152 possible duplicates, 73 unverified AI claims).
- **Not a source:** startuplist.africa blocks automated access (Vercel bot checkpoint), so it isn't used.

## 1. The idea in one picture

```
   Investor A ──invested in──▶ Startup X ◀──invested in── Investor B
       │                                                     │
       └──────────── co-investors (same round / same startup) ┘
       │
       └──invested in──▶ Startup Y ◀── Investor C ──▶ Startup Z …
```

Every investor and every startup is a **node** with its own profile. Every investment is an **edge**, backed by a source. Co-investment ("A and B backed the same startup") and similarity ("X and Y were backed by the same investors") are derived from those edges, never typed in by hand. Expanding the graph means following the edges outward: investor → their startups → those startups' other investors → their startups → …

## 2. Where we are today (live numbers, 2026-12-02)

| | Count | Notes |
|---|---|---|
| Investors | 1,925 | 1,264 are US CDFIs (lenders with no deal data), 385 have at least one published deal |
| Startups (companies) | 527 | 264 have published deals; **89 have 2+ investors** |
| Investment edges (deal ↔ investor) | 591 | all linked by ID |
| Co-investor pairs already derivable | **1,000** | computed on the fly; never stored |
| Portfolio claims in `investor_listings` (text) | 1,324 | 574 distinct startup names, **404 have no startup profile**; 148 listing investors aren't in `investors` |

**What already works:**
- Deals link investors to companies by ID.
- The investor profile shows co-investors, and the deal list links to company and investor pages.

**What doesn't work yet:**
- **Co-investors** are plain names (not clickable) and capped at 10.
- **No company similarity:** nothing says "startups backed by the same investors".
- **Portfolio lists from investor websites** are free text, so 404 startups have no profile.
- **No expansion:** the graph only grows when someone adds deals by hand.
- **Matching** uses the thesis only and ignores the graph.

## 3. Principles

1. **Every edge has a source.** An investment shows its source link (press release, fund portfolio page, filing). Claims from an investor's own portfolio page are labelled *"listed by the investor"*. Investments confirmed by an announcement are labelled *"confirmed deal"*. Nothing unsourced is shown.
2. **One entity, one profile.** "Partech", "Partech Africa" and "Partech Partners" resolve to one node. Aliases are kept, and merges are reversible.
3. **Bounded expansion.** The "tree" is followed until it leaves our market, not forever. Otherwise one hop from Sequoia reaches the whole world. See section 6.
4. **Explainable matching.** Every graph-based match says why: "backed 3 fintechs like yours", "co-invests with Partech 4×".
5. **Same backend:** own Supabase, RLS, eu-west-1. Public read for published graph data; writes only from the server.

## 4. Data model (additions)

Nodes stay in `investors` and `companies`; edges stay in `deals` + `deal_investors` and `investor_portfolio`. New:

| Object | Purpose |
|---|---|
| `entity_aliases (entity_type, entity_id, alias, alias_norm, source)` | Name variants and domains, used for resolution |
| `investor_portfolio.evidence` (`confirmed_deal` / `investor_listed` / `press`), `confidence`, `first_seen`, `last_seen` | Edge provenance and strength |
| `graph_frontier (entity_type, name, website, depth, discovered_from, status, attempts, last_error)` | The crawl queue: names found but not yet profiled |
| `graph_review_queue` | Ambiguous matches ("is *Norrsken22* = *Norrsken Foundation*?") for admin review |
| Materialized view `investor_coinvest_edges (a, b, shared_deals, shared_companies, first_date, last_date)` | Co-investor graph, refreshed nightly |
| Materialized view `company_shared_investor_edges (x, y, shared_investors, jaccard)` | "Backed by the same investors" |
| Materialized view `investor_similarity (a, b, score)` | Combines portfolio overlap, sector overlap and co-investment |
| RPC `get_ego_graph(entity_type, id, hops=1..2, limit)` | Small subgraph for the profile network view (one round trip) |

## 5. Profiles (what each node page shows)

- **Investor profile** (existing page, extended):
  - **Co-investors:** clickable, with "N deals together" and the last shared deal.
  - **Portfolio:** confirmed deals and listed portfolio, each with its source.
  - **Mini network graph:** 1 hop, expandable to 2.
  - **Similar investors.**
  - **12-month activity.**
- **Startup profile** (existing company page, extended):
  - **All rounds, with investors (clickable).**
  - **"Also backed by these investors":** startups sharing investors.
  - **Mini network graph.**
- **Thin profiles:** a node created from a name gets an auto-built profile from its edges (sectors, stages and countries derived from its deals). It is flagged "Profile being built" until it's enriched with a description, website and logo.
- **Phones:** the graph becomes a list ("Co-investors", "Also backed"), with the graph as an optional full-screen view.

## 6. Expansion: how the tree gets mapped

**A breadth-first crawl from the seeds**, run server-side on a schedule, not in the browser:

1. **Seeds:**
   - the 385 active investors;
   - the 264 funded startups;
   - the 404 startup names and 148 investor names from listing portfolios.
2. **For each frontier node:**
   - **Resolve** it against existing nodes (normalised name + website domain + aliases). On a match, add an edge only. If ambiguous, send it to the review queue.
   - **Fetch evidence from allowed public sources:**
     - the investor's own portfolio page;
     - funding announcements: the startup's press page, TechCabal / Disrupt Africa / Techpoint / WeeTracker funding posts, and startuplist.africa;
     - regulator and fund reports already used for deals.
   - **Extract** structured facts with the LLM: round, date, amount, investors and lead, plus the source URL. Strict JSON, quote-anchored: the investor name must appear in the source text.
   - **Write** nodes and edges with their evidence, and push newly discovered names to the frontier at `depth + 1`.
3. **Stop rules, so it stays our market:**
   - Expand a startup only if it operates in Africa or has an African founder.
   - Expand an investor only if it has at least one African deal. Global funds (e.g. Sequoia) get a profile, but only their African deals are followed.
   - Maximum depth 3 from the seeds.
   - CDFIs are not expanded (they're lenders with no co-investment data).
4. **Freshness:**
   - weekly re-crawl of active nodes;
   - 12-month activity recomputed nightly;
   - stale edges are kept but marked "last seen".

**Expected size** (estimate after depth 2): about 1,500–2,500 African-active investors, 2,000–4,000 startups and 5,000–10,000 investment edges. The bound comes from the African deal count, about 300–600 disclosed rounds a year.

## 7. Matching with the graph

| Signal | Example "why" shown | Used in |
|---|---|---|
| Portfolio similarity | "Backed 3 seed-stage fintechs in Kenya" | Founder → investor (Investor Finder), Command Center deal flow |
| Co-investor lift | "Co-invests with Partech (4 deals); Partech matches you" | Founder → investor |
| Shared-investor similarity | "Same investors as Moniepoint and Paystack" | Investor → founder (Command Center), comparables |
| Warm path | "Your advisor's portfolio company was backed by X" | Later; needs consent |

The current thesis score (sector 35 / stage 25 / country 15 / cheque 15 / readiness 10) stays the base. Graph signals add up to +20, with each one shown separately.

## 8. Phases

| Phase | Scope | Done when |
|---|---|---|
| **G0: Connect what we have** (small) | `entity_aliases` + resolver; turn the 1,324 listing portfolio claims into edges (create the 404 startup and 148 investor profiles as thin profiles); co-investor and similarity views; clickable co-investors | Every name on an investor or startup page links to a profile; 1,000+ co-investor pairs browsable |
| **G1: Graph on the profiles** | `get_ego_graph`, network view (desktop) + lists (phone), "also backed by", similar investors | Any node → its 1–2 hop neighbourhood in under 300 ms |
| **G2: Expansion crawler** | frontier queue, source fetchers, LLM extraction with quote check, review queue, nightly run, stop rules | Graph grows on its own; every new edge has a source URL; review queue under 5% of new edges |
| **G3: Graph matching** | similarity signals in Investor Finder and Command Center, "why" chips | Matches show graph reasons; offline check: known co-investors rank higher than random |
| **G4: Quality & ops** | admin merge/split UI, source health, coverage dashboard (nodes, edges, depth, freshness) | Admins can fix wrong merges in a click; weekly coverage report |

## 9. What it needs

- **Network access for the crawler.** It runs on the server (Render or Supabase Edge + pg_cron), so its hosts are allowed there, not in this session.
- **AI capacity.** Extraction runs thousands of LLM calls. The current Groq free tier (8K tokens/min) is too small; a paid Groq tier or Anthropic credits is needed before G2.
- **Optional paid data** (Briter Bridges, Crunchbase API, Dealroom) would speed this up a lot. It's licensed data, so it's a budget and terms decision.

## 10. Decisions needed

1. **Scope:** follow the tree only through African-active investors and startups (recommended), or global?
2. **Sources:** public web only (recommended to start), or budget for a licensed dataset?
3. **Listed portfolio** (investor's own page, unconfirmed by an announcement): show it labelled "listed by the investor" (recommended), or hide it until confirmed?
4. **Angels (individual people) as nodes:** only those with public investment records and a public profile (recommended), or funds/organisations only?
5. **Who sees the graph:** founders and investors (signed in), or also public SEO pages?
