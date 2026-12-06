# VenturePrep pricing: pay-as-you-use and day passes (KES)

December 2026. A plan, not built yet. Goal: 1,000 paying founders a month, profit on every
sale from day one, no subscriptions. All prices in Kenyan shillings, VAT included, paid
with M-Pesa through Paystack.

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

## 3. The model

### Free (to win users)
- First Founder DNA report.
- **First Deck Doctor review free**, replacing the 50 sign-up credits. It costs us ~KES 5
  and is the strongest "wow" moment.
- Deck format check, Deal Room planning, "Price my round", explain cards, sample term
  sheet tour, all calculators, the Vault, data room basics.
- Vee: 10 messages a day.

### Pay per use (M-Pesa prompt on the phone, or from a wallet)

| Action | Price (KES, VAT incl.) | VAT | Payment fee | AI | **We keep** | Margin |
|---|---|---|---|---|---|---|
| Deck Doctor review | 299 | 41 | 6 | 5 | **247** | 82% |
| Deck: new version | 149 | 21 | 3 | 5 | **120** | 81% |
| Investor meeting (simulation) | 199 | 27 | 4 | 15 | **153** | 77% |
| Term sheet read | 399 | 55 | 8 | 5 | **331** | 83% |
| Term sheet: new version | 199 | 27 | 4 | 5 | **163** | 82% |
| Negotiation practice | 149 | 21 | 3 | 8 | **117** | 79% |
| Founder DNA re-take | 99 | 14 | 2 | 2 | **81** | 82% |

### Passes (one payment, no auto-renew, no card needed)

| Pass | Price | Lasts | Fair-use limits | We keep (typical use) | We keep (worst case: every limit used) |
|---|---|---|---|---|---|
| **Day Pass** | KES 249 | 24 hours | 2 deck reviews, 4 investor meetings, 2 term sheet reads, 3 practices, 80 Vee messages | 167 (67%) | 86 (34%) |
| **Pitch Week** | KES 999 | 7 days | 6 decks, 15 meetings, 6 term sheets, 10 practices, 400 Vee | 690 (69%) | 376 (38%) |
| **Raise Month** | KES 2,499 | 30 days | 15 decks, 40 meetings, 15 term sheets, 25 practices, 1,500 Vee | 1,761 (70%) | 778 (31%) |

A Day Pass costs less than one deck review plus one meeting bought separately (KES 498).
That's the upsell: "Doing more than one thing today? Get the Day Pass for KES 249."
The limits exist to stop abuse, not to protect costs: even a founder who maxes out every
pass still leaves us at least 31%.

### Wallet
Top up any amount from KES 100 by M-Pesa. Each action or pass is paid from it in one tap,
without an M-Pesa prompt every time. Refunds (when the AI fails) go back to the wallet, as
credits do today. Existing credits convert at **1 credit = KES 5** (56 users; most hold
the 50 free credits, so about KES 250 each).

### Advisors
- The advisor sets their price in KES; **minimum KES 1,500** a session.
- **VenturePrep keeps 30% when we found the client**, **10% when the advisor brings their
  own client** through their booking link (the Intro.co model). The payment fee comes out
  of our share.
- The founder pays into escrow by M-Pesa. Money goes to the advisor when the founder
  accepts the deliverable (the flow the app already has). Payout to M-Pesa or bank through
  Paystack Transfers (check that Kenya M-Pesa payouts are on our Paystack account).
- On a KES 5,000 session at 30%: KES 1,500 commission − KES 207 VAT − KES 102 payment fee
  = **KES 1,191 kept**; the advisor gets KES 3,500.
- 30% is above Clarity's 15%. To keep good advisors: 10% for their own clients, and their
  first 3 marketplace bookings at 20%.

## 4. 1,000 paying founders a month

**Expected mix:** 40% pay per use (~KES 498 each, e.g. a deck review plus a meeting),
35% buy Day Passes (1.5 each), 18% Pitch Week, 7% Raise Month, plus 50 advisor bookings
averaging KES 5,000.

| | KES / month |
|---|---|
| Revenue from tools (average KES 685 per founder) | 684,675 |
| − VAT (16% inside the price) | −94,438 |
| − Paystack fees (~2.0%) | −13,939 |
| − AI | −81,432 |
| − Fixed hosting (Supabase Pro, Render starter, Lovable, email, domain; with buffer) | −15,000 |
| + Advisor commission, after VAT and fees | +59,566 |
| **Left before salaries and marketing** | **≈ 539,000 (~US$4,150)** |

**Cautious mix:** 60% buy one deck review, 30% one Day Pass, 8% a week, 2% a month, and only
10 advisor bookings: ≈ **KES 285,000 a month** left.

**Break-even:** 90 Day Passes a month (3 a day) cover all fixed hosting. From the first
paying founder onward, every sale's price is more than its VAT, payment fee and AI cost.

## 5. Tax and compliance
- Prices include 16% VAT from day one, so nothing changes when we register. At ~KES 685k a
  month we pass the **KES 5M yearly VAT threshold** in about 8 months, and registration
  becomes compulsory. Once registered, receipts must go through **KRA eTIMS**.
- Since 1 July 2026, payment-processing fees carry VAT (counted above).
- Advisor payments: we are an agent collecting for the advisor; VAT is due on our
  commission only. Confirm this with an accountant before launch.

## 6. Building it (after you approve the prices)

1. **`payments` Edge Function** (Supabase, always on): start an M-Pesa prompt with
   Paystack's charge API or a Paystack checkout (M-Pesa and card); verify the Paystack
   webhook signature (HMAC-SHA512 with the secret key); verify every reference again with
   Paystack before granting anything, and never grant twice.
2. **Tables:** `price_list` (change prices without a deploy), `purchases`, `passes` (user,
   type, start, end, usage against limits), `wallets` (KES balance). Convert credits.
3. **One `charge(user, action)` database function** used by every Edge Function in place of
   `sim_spend_credits`: active pass with room → use it; else wallet; else answer "pay
   KES X" so the app shows the M-Pesa prompt. Refunds return to the pass or wallet.
4. **Every place that charges today switches to it:** founder-dna (re-take), deck-doctor
   (review, new version, first one free), sim-room (meeting), deal-room (read, new version,
   practice; counter email free), dataroom-intel (stays free, rate-limited), Vee
   (10 free messages a day, unlimited on a pass).
5. **Advisors:** real escrow through `payments`, 30% / 10% fee, payouts with Paystack
   Transfers. Remove the fake payment code.
6. **Screens:** a new "Pricing & wallet" page in place of Credits; "KES 249 Day Pass" and
   "Pay KES 299 with M-Pesa" buttons where the founder needs them; the price shown on
   every button before they tap.
7. **Keys:** the Paystack secret key must be added to Supabase secrets, and the webhook URL
   set in the Paystack dashboard. Test with Paystack's **test** keys first, then switch to
   live.

## 7. Decisions for you
1. Do these prices work: 249 / 999 / 2,499 passes, 199–399 per action?
2. Is the first Deck Doctor review free (instead of 50 sign-up credits)?
3. Advisors: 30% when we find the client and 10% when they bring their own, with 20% for each
   advisor's first 3 bookings?
4. Should I copy the Paystack key from Render into Supabase secrets without showing it, or
   will you paste it in the Supabase dashboard?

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
