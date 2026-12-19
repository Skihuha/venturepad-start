# Imuka deal flow in the Investor Command Center — plan

*Written 19 Dec 2026. **Status: shelved (19 Dec 2026).** None of Imuka's listings is
complete (no company, amount, revenue or verification), so they add little to investor
deal flow. Nothing is built; kept here in case Imuka offers full listings later.*

*Read with `docs/INVESTOR_COMMAND_CENTER_PLAN.md` (the investor page) and
`docs/INVESTOR_DATA_PRODUCT_PLAN.md` (the deal data).*

## 1. What Imuka has (checked 19 Dec 2026)

Imuka Access (imuka.co) is a deal broker in Nairobi and Kampala. Its `/deals` page is a
single-page app that reads `GET https://imuka.co/api/v1/deals` with no sign-in.

| | Today |
|---|---|
| Listings | 50: Uganda 33, Kenya 17 |
| Kind | `investment` 24, `entrepreneur` 26 |
| Deal type | Equity 25, Business for sale 12, Profit-sharing 5, Debt 3, other 5 |
| Stage (free text) | seed 16, Mature 14, early growth 8, idea 6, growth 5, start-up 1 |
| Sector | Agriculture is in 25 of them; 14 have no sector |
| Company name | hidden in all 50 ("Confidential opportunity IMK-INV-783954") |
| Amount wanted, monthly revenue, share offered | empty in all 50 |
| Verified business | `business_verified = false` in all 50 |
| Description | a template ("Explore a equity funding opportunity in commercial agriculture. Speak with Imuka Access for details and an introduction.") |
| Dates | from 2023-06-01; 40 added in 2026 |
| Useful extras | `deal_reference`, `funds_use`, `products`, `documents_available` (certificate of registration, bank account, tax certificate, …) |

`GET /api/v1/public/opportunities` also gives 8 grant calls with no apply links. Our
own funding-call feeds already cover that, so they are left out.

**What this means.** The public feed is a set of teasers. It is not deal data. Each listing
says only "an agriculture company in Uganda at seed wants equity; ask Imuka". It
has no name, no amount and no verification, so it cannot be ranked by cheque size and it
cannot feed the deal database or the graph (`deal_radar`, `INVESTOR_DATA_PRODUCT_PLAN.md`).
Its value is as **live deal flow that an investor can ask for an introduction to**, in
Uganda and Kenya, mostly in agriculture. Our own opted-in founders are thin there today.

## 2. The rule that comes first: permission

Imuka's Terms of Service (in its site bundle, "Intellectual Property Rights") say:

> All content, trademarks, and materials on our platform are owned by Imuka or our licensors.
> You may not reproduce, distribute, or create derivative works without written permission.
> Limited license granted for personal, non-commercial use.

`robots.txt` allows crawling, but that is not a licence. Copying the listings into
VenturePrep and showing them to investors would be reproduction for commercial use.
**So nothing is ingested until Imuka agrees in writing.** That agreement is also the only
way the intro step can work, because Imuka holds the names.

Ask Imuka for (one short partnership note):
1. Permission to show their open listings to verified investors on VenturePrep, named as
   Imuka's, with a link to the listing on imuka.co.
2. A supported way to read them: their `/api/v1/deals` with a key, or a feed they send us.
   Use the same fields as today plus `status` (open/closed) and, where the founder agrees,
   the amount and stage.
3. An intro route: an email address or webhook for "investor X asks about IMK-INV-…".
   Imuka keeps its own process and fees; we only pass the request on.
4. The other direction, if they want it: VenturePrep founders who opt in can be listed on
   Imuka. That is a separate consent switch per founder, off by default.
5. What each side reports back (intro sent, meeting, deal), so both can count results.

## 3. The naming exception

CLAUDE.md says: lists we read data from are never named to users. That rule exists so that
a founder or investor goes to the funder's or the article's own page, and not to a
middleman. Here Imuka *is* the counterparty, because the intro goes through them. So these
listings must be labelled **"Listed by Imuka Access"** with a link to the listing. This needs
an explicit exception added to CLAUDE.md, limited to partners with a signed agreement
(`partners.agreement_signed_on` set). SME Support Centre and the news lists stay unnamed.

## 4. Data model (one migration, after the agreement)

```sql
partners (
  id text PRIMARY KEY,                 -- 'imuka'
  name text, site text,
  intro_email text,                    -- where intro requests go
  agreement_signed_on date,            -- NULL = nothing shown, the sync does not run
  active boolean DEFAULT false
)

partner_deals (
  id uuid PRIMARY KEY,
  partner_id text REFERENCES partners,
  external_id text,                    -- dealid
  reference text,                      -- IMK-INV-783954
  canonical_id text,                   -- Imuka's own merge key (26 of 50 have one)
  kind text, deal_type text,
  country text,                        -- ISO code via toCountryCode
  sectors text[],                      -- mapped to our sector words via sectorTerms
  stage text,                          -- normStage(): idea | mvp | seed | series_a | growth
  amount_usd numeric,                  -- only when the partner gives it
  products text, funds_use text[], documents text[],
  listing_url text,
  listed_on date,
  first_seen_at timestamptz, last_seen_at timestamptz,
  status text CHECK (status IN ('open','closed')),   -- closed = gone from two syncs in a row
  raw jsonb,                           -- as received, for audits
  UNIQUE (partner_id, external_id)
)

partner_intro_requests (
  id uuid PRIMARY KEY,
  investor_user_id uuid REFERENCES auth.users,
  partner_deal_id uuid REFERENCES partner_deals,
  note text CHECK (char_length(note) BETWEEN 10 AND 800),
  status text DEFAULT 'sent' CHECK (status IN ('sent','introduced','declined','no_reply')),
  sent_at timestamptz, updated_at timestamptz,
  UNIQUE (investor_user_id, partner_deal_id)
)
```

- RLS: `partner_deals` is readable only by approved investors (`role_applications.status
  = 'approved'`) and only while the partner is active. Writes are server only.
  `partner_intro_requests`: the investor reads their own rows; writes go through the Edge
  Function. `status` is server-owned and covered by a `guard_server_columns` test.
- A separate table, not `intro_requests`. That table needs a `founder_user_id`, and
  partner deals have no VenturePrep founder.
- Rows with the same `canonical_id` are one company, so the page shows one card with "2 listings".

## 5. Sync

- New action `partner_sync` in `investor-dealflow` (or a small `partner-sync` function),
  daily on pg_cron at 05:23 Nairobi time. It runs only for partners with
  `agreement_signed_on` set and `active = true`.
- It reads the agreed endpoint with the partner's key (saved as a network secret, never in
  code), at most once a day, then upserts by `(partner_id, external_id)` and sets
  `last_seen_at`. A listing gone from two syncs in a row becomes `closed`. Nothing is
  deleted, because closed rows keep intro history readable.
- Mapping is pure and tested (`_shared/partner-deals.ts`):
  - `growthstage` text → `normStage` ("Early growth: …" → growth, "Business idea" → idea);
  - Imuka sector names → our sector words;
  - country name → ISO;
  - the template description is dropped, because it says nothing.
- Every listing passes `injectionSignals` before it is stored, like news articles.
- Failures go to `error-log.ts`. After 3 failed days in a row, the admin health email says so.
- Admin › News sources gets a "Partners" card: last sync, open/closed counts, and a switch.

## 6. Ranking and the page

- Reuse `rankFounder` with a `PartnerCard` adapter: sector (hard filter), stage, country
  and cheque fit when an amount exists. Readiness, DNA, deck and simulator scores are
  `null`, so partner deals never get those points and never show those reasons. This keeps
  the comparison fair to our own founders, whose work earned those points.
- On `/investor/dashboard`, a new section below "Deal flow — founders who fit your thesis":
  **"More deals in your thesis — listed by Imuka Access"**. Its cards show:
  - deal type, sector, country, stage, listed date, funds use, documents on file;
  - the "why it fits" lines;
  - a "Not verified by VenturePrep" note.
  No score badge: we did not assess these.
- Shown only when at least one deal fits the thesis. 20 at a time, "Show more". Tap targets
  ≥ 40px, 12px text minimum.
- **Ask for an introduction**: a short note, then sent to the partner's `intro_email`
  through `sendLogged` (kind `partner_intro`), with the investor's name, fund, thesis and
  note. It is logged in `partner_intro_requests`. It counts toward the same 20 intro
  requests a week (`INTROS_PER_WEEK`), and `rate-limit.ts` applies.
- "Your intro requests" lists these too, with the Imuka reference and status. Status
  changes only when Imuka reports back (webhook or admin update), never from the browser.
- Market Intelligence: counts only ("12 open listings in Ugandan agriculture"), no cards.

## 7. Phases

| Phase | What | Needs |
|---|---|---|
| 0 | Send the partnership note to Imuka; agree the terms in §2 | the user |
| 1 | Migration, sync, mapping tests, admin card; nothing shown to investors yet | signed agreement + key |
| 2 | Dashboard section, intro requests by email, CLAUDE.md exception | phase 1 live for a week with clean data |
| 3 | Imuka reports back intro outcomes; reply rates in "Your intro requests" | Imuka's webhook or a weekly CSV |
| 4 (optional) | VenturePrep founders opt in to be listed on Imuka | founder consent switch, separate agreement |

## 8. Tests

- `_shared/partner-deals_test.ts`: stage/sector/country mapping on the 50 saved listings;
  template text dropped; injection text refused; closed after two missed syncs.
- `dealflow-core_test.ts`: a partner card never gets readiness points or reasons, and a
  sector miss is filtered out.
- `supabase/tests/partner_deals_test.sql`: an unapproved investor reads nothing; nothing is
  read while `agreement_signed_on` is NULL; browser writes to `status` are reverted; the
  weekly intro limit counts both tables.
- Smoke: the dashboard section is hidden with no fits and pages at 20.

## 9. Measures

- Investors who see one or more partner deals each week.
- Intro requests per 100 views, and the share Imuka marks "introduced".
- Partner deals' share of all intro requests. If it passes about 50%, our own founder
  supply needs work, so watch it.

## 10. Decisions for you

1. **Contact Imuka?** Who sends the partnership note, and do we offer anything in return
   (founders listed on Imuka, a revenue share on closed deals, nothing)?
2. **Naming exception.** OK to name Imuka on these cards, as the intro counterparty, only for
   partners with a signed agreement?
3. **Intro limit.** Do partner intros share the 20 a week, or get their own limit?
4. **Free or paid for investors?** The Command Center is free today; keep it that way here.
5. **Other brokers.** Should the same `partners` tables be open to others later (e.g.
   accelerators' deal lists), on the same "signed agreement first" rule?
