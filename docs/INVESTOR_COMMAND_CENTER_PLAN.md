# Investor Command Center: plan

Status: **P0 shipped 2026-12-02**; P1 next. Decisions: founders visible by default (opt-out, may become opt-in later); before an intro investors see startup name, sector, raise and the pitch deck; free; 20 intros/week. Page: `frontend/src/pages/InvestorDashboardPage.tsx` (`/investor/dashboard`).

## 1. Where it stands today

**What the page promises vs. what it delivers**

| The page says / promises | Reality |
|---|---|
| Firm name + title in the header | Never loads: it calls `/investor/profile`, which exists only on the Python server (not migrated, and Render isn't switched), so it falls back to "Welcome" |
| "Your Thesis" (sectors, stages, geographies, cheque size) | Same data source, so it never shows |
| Verified / under-review status | Status works via `role_applications`; "verified" reads the missing profile, so it never shows |
| "Founder matching based on your thesis" | Doesn't exist (no code, no data model) |
| "A watchlist" | Doesn't exist |
| "Intro requests" | Doesn't exist. Old table `investor_connections` is empty and unused |
| "Your firm and thesis details are already saved" | True only in the old project (`investor_profiles`, 3 rows; `investor_applications`, 3 rows), which wasn't migrated |

**What we can build on (new project, live numbers)**

- **Investors:**
  - 5 investor accounts;
  - investor thesis data in old `investor_profiles` (sectors, stages, geographies, business models, cheque min/max, firm, title, LinkedIn).
- **Founders (43):**
  - 29 with a startup name, 42 with a readiness score, 33 with a raise target;
  - sector / stage / country / business model / revenue range / traction summary;
  - 32 Founder DNA reports and 20 scored investor simulations.
- **Market Intelligence:**
  - 1,925 investor profiles (one can be the investor's own fund);
  - 334 published deals with sectors, countries and co-investors;
  - 12-month activity and the Africa map.
- **Data rooms:** `dataroom_shares` / `dataroom_views` (token links, NDA flag, expiry, view tracking). The tables exist but nothing uses them yet.
- **Email:** `send-email` function + branded templates. Notifications: `notifications` table.

## 2. Principles (non-negotiable)

1. **Founder consent first.** A founder is invisible to investors until they switch on "Show my startup to verified investors". They choose which fields are shown. Contact details and the data room are shared only when the founder accepts an intro.
2. **Verified investors only.** Deal flow is visible only to approved investor accounts (`role_applications.status = 'approved'`).
3. **Everything explainable.** Every match shows *why* (sector ✓, stage ✓, cheque fits raise ✓, country ✓). Every number shown comes from real data.
4. **Fair to founders.** Intro requests are rate-limited per investor. Founders see who viewed or saved them, and can decline without explanation.
5. **Same backend as the rest of the app:** own Supabase, RLS on every table, server functions in eu-west-1.

## 3. What goes on the page (final layout)

```
┌ Header ─ Firm · Title · [Verified ✓ | Under review]  · "Edit thesis" ───────────┐
├ KPI row ─ New matches (7d) · Watchlist · Intros pending · Intros accepted ─────┤
├ 1. Deal flow ─ ranked founder cards (match %, "why matched", readiness, raise)  │
│     filters: sector · stage · country · cheque fit · readiness ≥ · new only    │
│     actions: Save to watchlist · Request intro · Not a fit (hides, teaches)    │
├ 2. Watchlist / pipeline ─ Watching → Intro requested → Meeting → Passed/Invested│
├ 3. Intro requests ─ status per founder; accepted → contact + data-room link    │
├ 4. Market pulse for YOUR thesis ─ deals in your sectors/countries (12 mo),     │
│     most active co-investors, map (reuses Market Intelligence components)      │
├ 5. Your fund profile ─ claim your entry in the investor directory; how         │
│     founders see you; your 12-month activity                                   │
└ 6. Thesis & settings ─ edit thesis, weekly digest email on/off ───────────────┘
```

On phones: KPI row → tabs (Deal flow · Watchlist · Intros · Market), with cards in a single column.

## 4. Data model (new migrations)

| Table | Purpose | Key RLS |
|---|---|---|
| `investor_accounts` | One row per investor user: firm, title, LinkedIn, thesis (`sectors[]`, `stages[]`, `countries[]`, `business_models[]`, `ticket_min/max_usd`), `verified`, `investor_id` (→ `investors`, their fund profile), `digest_enabled` | owner read/write (thesis); `verified` admin-only |
| `founder_listings` | Founder opt-in card: `founder_user_id`, `is_published`, the fields they chose to show, `one_liner`, `raise_usd`, `use_of_funds`, `published_at` | founder full control; **verified investors read published rows only** |
| `investor_watchlist` | `investor_user_id`, `listing_id`, `stage` (watching / intro_requested / meeting / passed / invested), `note`, `hidden` | investor owner only |
| `intro_requests` | `investor_user_id`, `listing_id`, `message`, `status` (pending / accepted / declined / expired), `responded_at`, `dataroom_share_id` | the two parties; status changes only via RPC (founder accepts/declines) |
| `listing_views` | who viewed which listing, when (deduped per day) | founder reads views of their own listing; investor inserts own |
| view `investor_matches` | match score per (investor, published listing), computed in SQL | security_invoker, so it inherits the RLS above |

**Migration of old data:** the 3 old `investor_profiles` (and 3 `investor_applications`) are moved into `investor_accounts` with the same user IDs. The approved application in `role_applications` is merged too.

**Matching score (0–100, explainable):**

| Criterion | Points |
|---|---|
| Sector overlap | 35 |
| Stage fit | 25 |
| Country / region fit (pan-Africa counts) | 15 |
| Cheque fits the raise (ticket range overlaps `raise_usd`) | 15 |
| Readiness boost (readiness score, DNA report present, simulation score) | 10 |

The UI lists the criteria that matched. "Not a fit" feedback lowers similar listings later (Phase 3).

## 5. Server functions / RPCs

- `get_investor_command_center()`: one call returns header, KPIs, top matches and intro counts (fast on mobile, single round trip).
- `request_intro(listing_id, message)`:
  - checks the investor is verified;
  - rate limit: 10 open requests and 20 per week;
  - creates the request;
  - sends the founder a notification and an email.
- `respond_to_intro(request_id, accept bool)`, founder only. On accept:
  - creates a `dataroom_shares` link for that investor (expiring, NDA flag as the founder chose);
  - reveals contact details to both parties;
  - emails both.
- Weekly digest (pg_cron, like opportunities-verify): "N new founders match your thesis", only to investors with `digest_enabled`.
- Fix the existing `/investor/profile` and `/investor/application-status` cloud routes to read `investor_accounts`.

## 6. Founder side (required for deal flow to have content)

- **Dashboard card:** "Get discovered by verified investors". Switch it on, preview the card, pick which fields to show.
- **Pre-fill** from data we already have: startup name, sector, stage, country, raise target, traction summary, readiness score, DNA archetype, best simulation score.
- **"Who's interested":** views, saves (anonymised as "a seed fund in Nairobi" until an intro), and intro requests with Accept / Decline.
- **Data room:** on accept, share selected Vault files via the existing data-room links, and track views.

## 6b. P0 as built

- `investor_profiles` (carried over from the old project, 3 verified investors) is the single source for firm and thesis. There is no separate `investor_accounts` table.
- `update_my_investor_profile(jsonb)`: owner edits; `verified` can't be changed by the investor.
- The trigger on `role_applications` creates or verifies the profile on approval and un-verifies it on rejection.
- `my_investor_application_status()` also recognises approvals from the old project. Before this, those 3 investors were sent back to the application form.
- `public.users` mirrors `auth.users`, and its role follows `user_roles`. This matters for the Python API.
- On the page: firm, title, verified/under-review/rejected state, the thesis with an Edit dialog, and honest status cards for the parts not built yet.

## 7. Phases

| Phase | Scope | Done when |
|---|---|---|
| **P0: make the page truthful** (small) | `investor_accounts` + migrate the 3 old profiles; fix `/investor/profile`; show firm, thesis, verified status; "Edit thesis"; replace "coming soon" with live sections or honest per-feature status | An investor sees their real firm, thesis and status; nothing on the page is fake |
| **P1: founder opt-in + deal flow** | `founder_listings`, founder dashboard card, `investor_matches`, deal-flow cards with "why matched", filters, view tracking | A verified investor sees only published founders, ranked with explanations; founders control visibility |
| **P2: watchlist + intros + data room** | watchlist pipeline, `request_intro` / `respond_to_intro`, notifications + emails, data-room handoff, rate limits | Full loop: investor requests → founder accepts → both get contacts + data room; RLS tested both ways |
| **P3: market pulse + fund profile + digest** | thesis-filtered Market Intelligence panel, claim fund profile, weekly digest, "not a fit" learning | The investor's own activity and market view; weekly email |
| **P4: admin & quality** | verification queue (auto-verify by work-email domain = fund website, else admin), abuse reports, metrics (match → intro → accept rates) | Admins can verify, suspend and see funnel metrics |

## 8. Testing & acceptance

- **RLS tests**, run as anon, founder A, founder B, an unverified investor, a verified investor, and admin:
  - unpublished founders are never visible;
  - contacts are only visible after an accepted intro;
  - nobody can change another party's intro status.
- **Unit tests:** match score (each criterion, pan-Africa rule, cheque overlap), rate limits.
- **Playwright on phone + desktop,** with seeded demo data: the investor flow, then the founder accept flow.
- **Speed:** `get_investor_command_center` under 300 ms from eu-west-1 (checked with the speed test page).

## 9. Decisions (answered 2026-12-02)

1. Visible by default for now (opt-out).
2. Name, sector, raise amount and pitch deck are visible before an intro.
3. 20 intros/week (assumed; not yet confirmed).
4. Free for now.

### Original questions

1. Founder visibility: **opt-in (recommended)** or opt-out?
2. Before an intro, may investors see the startup name, or only an anonymised card ("Fintech · Seed · Kenya · raising $500K")?
3. Intro limits per investor: 20/week OK?
4. Is the investor command center free, or a paid tier for investors (credits / subscription)?
