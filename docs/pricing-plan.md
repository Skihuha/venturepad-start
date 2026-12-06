# VenturePrep pricing: packages from KES 100 (no subscription)

December 2026. **Built** (packages, M-Pesa and card through Paystack, advisor escrow and
payouts). Goal: 1,000 paying founders a month, profit on every sale from day one, no
subscriptions. All prices in Kenyan shillings, VAT included.

---

## 1. What's true today (checked)

- **Users:** 56 sign-ups, 3 in the last 30 days. Nobody has bought credits yet: the only
  credit transactions in 90 days are the 50-credit sign-up bonus and small spends.
- **Credits:** packs of 100–1,200 credits for KES 650–6,500 (about KES 6.5 a credit).
  Costs: Founder DNA re-take 5, Deck Doctor 8 (4 for a new version), simulation 6 (the
  Credits page wrongly says 10), term sheet read 8 (4 again), negotiation practice 4.
- **Paystack:** a **live** key is set on the Render service `ventureprep-v`, with
  `PAYSTACK_CURRENCY=KES` and a fixed rate of 130 KES per US$. Credit purchases go through
  the Python backend there. Supabase has no Paystack key.
- **Problems to fix before charging anyone:**
  1. Every Render service is on the **free plan**. Free servers go to sleep, and Paystack's
     payment confirmations (webhooks) go to that server. Payments must move to a Supabase
     Edge Function, which doesn't sleep.
  2. **Advisor payments are fake** in the current app: the browser makes up a
     "paystack_ref" and saves it. No money is collected. The amount is hard-coded at $150.
  3. The advisor fee in the old backend is 15% (`PLATFORM_FEE_PCT = 0.15`).
- **Our cost per use is tiny.** The AI (Groq, gpt-oss-120b) costs shillings per action,
  even at the higher price Groq reportedly moved to on 1 Dec 2026 (US$0.33 in / US$0.71 out
  per million tokens) and with every call counted twice for retries:

  | Action | AI cost (KES, cautious) |
  |---|---|
  | Deck Doctor review (12 slides) | 5 |
  | Investor meeting (15 turns + feedback) | 15 |
  | Term sheet read | 5 |
  | Negotiation practice | 8 |
  | Founder DNA report | 2 |
  | One Vee chat message | 0.25 |

  So the real costs are **VAT, payment fees and fixed hosting**, not AI.

## 2. What others charge, and why

| Who | Price | What it tells us |
|---|---|---|
| Safaricom daily data bundles | KES 20 (250MB) to KES 99 (1.5GB) for 24 hours | Kenyans already buy "a day of access" in small amounts with M-Pesa. That's the habit to copy. |
| Nairobi coworking day pass | KES 2,000–2,500 + VAT (Ikigai, Nairobi Garage, TuWork); 5-day bundle ≈ KES 1,600/day | What a founder pays for one productive day. Our day pass is ~10% of that. |
| ChatGPT Go (Kenya) | ~KES 650/month at launch (US$5), later US$8 globally | General AI is cheap. We charge for investor-specific results, not chat. |
| Slidebean | US$12/month starter; US$99/month with coaching | Western tools are monthly subscriptions in dollars: hard for founders without cash. |
| PitchBob | from ~US$19.9/month, or ~US$29.9 one-time | Even AI pitch tools offer one-time purchases. |
| Fiverr / Contra deck reviews | US$50–100 quick review; US$199–695 deeper; senior VC US$2,000+ | A human deck review costs KES 6,500–13,000+. Our KES 299 review is ~3–5% of that. |
| Kenyan commercial lawyer | indicative KES 15,000–40,000 per hour (partner) | Our KES 399 term sheet read helps a founder prepare; they should still see a lawyer before signing. |
| Clarity.fm (expert calls) | keeps 15% | The low end for advisor marketplaces. |
| Intro.co (expert calls) | keeps 30% of bookings it brings, 10% of bookings the expert brings | The two-rate model we copy for advisors. |
| Paystack Kenya | M-Pesa 1.5%, local cards 2.9%, international cards 3.8%, no monthly fee | Push M-Pesa. Blended with 85% M-Pesa it's ~1.8%, ~2.0% with VAT on the fee (Finance Act 2026). |

**Why they charge that way:** Western tools charge monthly because their users have cards and
steady budgets. Kenyan products that win with cash-tight users (data bundles, Fuliza, betting,
matatu fares) charge small amounts often, for a short time, with M-Pesa. Founders also use us
in bursts: the week before a pitch, the day a term sheet arrives. So we sell **bursts**:
one action, one day, one week.

## 3. The model (as built)

Founders buy a **package**: one M-Pesa payment, no renewal. Each package lasts a set time
and includes a number of uses. Every AI action takes one use from the package that ends
soonest; if the AI fails, the use is given back. Old credits still work as a fallback
until they run out.

### Free
- First Founder DNA report.
- **Welcome gift on sign-up** (replaces the 50 free credits): 1 deck review, 1 investor
  meeting, 2 investor profiles, valid 7 days. Costs us about KES 20 per sign-up.
- 1 investor profile a day; Deal Room counter-offer emails; deck format check, Deal Room
  planning, "Price my round", explain cards, calculators, the Vault.

### Packages

| Package | KES (VAT incl.) | Lasts | Includes |
|---|---|---|---|
| **Day Access** | **100** | 24 hours | 2 deck reviews, 2 investor meetings, 5 investor profiles |
| Pitch Pack | 300 | 7 days | 4 deck reviews, 6 meetings, 15 investor profiles, 1 Founder DNA retake |
| Deal Pack | 500 | 14 days | 4 term sheet reads, 4 negotiation practices, 2 meetings, 5 investor profiles |
| Raise Week | 700 | 7 days | 6 deck reviews, 12 meetings, 30 investor profiles, 2 term sheet reads, 3 practices, 1 DNA retake |
| Raise Month | 1,999 | 30 days | 15 deck reviews, 40 meetings, 100 investor profiles, 6 term sheet reads, 10 practices, 2 DNA retakes |

Prices and allowances live in the `billing_products` table, so they can change without a
deploy.

### What we keep on each package

AI cost per use (from section 1): deck 5, meeting 15, term sheet 5, practice 8, DNA 2,
investor profile 0. VAT is 16/116 of the price; Paystack about 2.04% (fee plus VAT on it).

| Package | Price | VAT | Paystack | AI if every use is taken | **Kept, typical (60% used)** | **Kept, worst case** |
|---|---|---|---|---|---|---|
| Day Access | 100 | 14 | 2 | 40 | **60 (60%)** | 44 (44%) |
| Pitch Pack | 300 | 41 | 6 | 112 | **185 (62%)** | 141 (47%) |
| Deal Pack | 500 | 69 | 10 | 82 | **372 (74%)** | 339 (68%) |
| Raise Week | 700 | 97 | 14 | 246 | **442 (63%)** | 343 (49%) |
| Raise Month | 1,999 | 276 | 41 | 789 | **1,209 (60%)** | 893 (45%) |

Every package is profitable even if the founder uses everything in it.

### Advisors (as built)
- **We collect the full amount** by M-Pesa or card and hold it. The price is worked out on
  our server from the advisor's listed price (× 1.5 fast, × 2.5 express), shown in KES at
  the app's fixed rate of 130 per US$.
- When the payment lands we record the split: **we keep 30%** when the founder found the
  advisor on VenturePrep, **10%** when the advisor brought their own client. Admin →
  **Payments** shows, for every job: what the founder paid, what we keep, what the advisor
  gets, and whether it's paid out. Admin can switch the source (30% ↔ 10%) and mark a
  payout paid with the M-Pesa code.
- Payouts are made by hand for now (M-Pesa or bank). The founder releases the job when they
  accept the work.
- On a KES 5,000 job at 30%: KES 1,500 − KES 207 VAT − KES 102 Paystack = **KES 1,191
  kept**; the advisor gets KES 3,500.

## 4. 1,000 paying founders a month

**Expected mix:** half buy Day Access (1.5 times a month on average), 25% a Pitch Pack, 10% a
Deal Pack, 10% Raise Week, 5% Raise Month, plus 50 advisor jobs averaging KES 5,000.

| | KES / month |
|---|---|
| Package sales | 369,950 |
| − VAT (16% inside the price) | −51,028 |
| − Paystack (~2.04%) | −7,547 |
| − AI (60% of allowances used) | −78,150 |
| − Fixed hosting (Supabase Pro, Render, Lovable, email, domain; with buffer) | −15,000 |
| + Advisor commission, after VAT and fees | +59,555 |
| **Left before salaries and marketing** | **≈ 277,800 (~US$2,140)** |

**Cautious:** 1,000 founders each buy one Day Access and nothing else, no advisor jobs:
≈ KES 60,000 kept − 15,000 hosting = **KES 45,000**. Still profitable; the larger packages
are where the money is, so the app points to them when a founder runs out.

**Break-even:** 250 Day Access sales a month (about 8 a day) cover fixed hosting.

## 5. Tax and compliance
- Prices include 16% VAT from day one. Registration becomes compulsory above KES 5M a year;
  once registered, receipts go through **KRA eTIMS**.
- Since 1 July 2026, payment-processing fees carry VAT (counted above).
- Advisor payments: we collect as an agent for the advisor; VAT is due on our commission
  only. Confirm with an accountant.

## 6. How it's built
- **Database** (`supabase/migrations/20261212090000_billing_packages.sql`):
  `billing_products`, `billing_payments`, `billing_passes`, `billing_usage`,
  `billing_unlocks`. `sim_spend_credits` now takes from a package first, then old credits;
  `sim_refund_credits` gives the use back. `billing_fulfil` grants a package or records the
  advisor split, once per payment. A trigger stops anyone but the server marking an
  advisor job paid.
- **`payments` Edge Function**: M-Pesa prompt (Paystack charge API), card checkout
  (Paystack hosted page), status check (asks Paystack again), and the Paystack webhook
  (signature checked with HMAC-SHA512).
- **Screens**: Packages page at `/credits`; "Uses 1 deck review · 2 left" next to buttons;
  advisor payment in KES by M-Pesa or card; investor profiles open per use; Admin →
  Payments.

## 7. To switch it on
1. Add `PAYSTACK_SECRET_KEY` to Supabase → Edge Functions → Secrets (test key first).
2. In Paystack → Settings → API Keys & Webhooks, set the webhook URL to
   `https://bujqxjqwhrisugtipdfn.supabase.co/functions/v1/payments`.
3. Check that M-Pesa is enabled on the Paystack account (Kenya), then switch to the live key.

## Sources
- Paystack Kenya fees: [naiforge](https://naiforge.com/blog/kenya-payment-gateway-comparison), [wise-hustlers](https://wise-hustlers.com/blog/payment-gateway-comparison-kenya) (third-party, Aug–Nov 2026; confirm on Paystack's pricing page)
- Groq gpt-oss-120b price: [Groq docs](https://console.groq.com/docs/model/openai%2Fgpt-oss-120b), [price rise report](https://pricingsaas.com/news/article/groq-raised-gpt-oss-120b-and-20b-token-prices)
- Coworking day passes: [Business Radar](https://businessradar.co.ke/coworking-spaces-nairobi-prices-compared/), [TechCabal Aug 2025](https://techcabal.com/2025/08/29/nairobi-co-working-spaces-restaurants/)
- Safaricom daily bundles: [Kenya News Agency, Aug 2026](https://www.kenyanews.go.ke/%E2%80%8E%E2%80%8Esafaricom-launches-pata-more-campaign/)
- ChatGPT Go Kenya: [Tech-ish, Oct 2025](https://tech-ish.com/2025/10/25/openai-makes-chatgpt-plus-cheaper-in-kenya-chatgpt-go/), [TechWeez, Jan 2026](https://techweez.com/2026/01/17/chatgpt-go-new-cheaper-plan/)
- Slidebean: [Techpresso review](https://academy.techpresso.co/reviews/is-slidebean-worth-it); PitchBob: [xpay](https://www.xpay.sh/saas-pricing/pitchbob-io/), [Gappsy](https://www.gappsy.com/tools/pitchbob/)
- Deck reviews: [Fiverr](https://fiverr.com/criskrit/review-your-investor-pitch-deck), [Contra](https://contra.com/s/cZbRcgmM-3-round-pitch-deck-review-package)
- Lawyer rates: [Global Law Experts](https://globallawexperts.com/commercial-lawyer-fees-kenya/)
- Advisor marketplaces: [Clarity help](https://clarity.fm/help/topics/6/payments-fees), [TechCrunch on Intro](https://techcrunch.com/2021/10/13/intros-app-attracts-andreessen-seven-seven-six-kevin-durant-to-connect-celebrity-e-design-experts-with-those-seeking-advice)
- Kenya VAT: [PwC](https://taxsummaries.pwc.com/kenya/corporate/other-taxes), [KPMG on Finance Act 2026](https://kpmg.com/us/en/taxnewsflash/news/2026/07/kenya-tax-measures-finance-act-2026-cbc-reporting.html)
- KES rate ~129–130 per US$: [Wise](https://wise.com/us/currency-converter/usd-to-kes-rate)
