# Gee browser extension: system architecture

*December 2026. Product name: "Gee by VenturePrep". Code names use `gee`.*

Gee is a Chrome side-panel extension. It reads the funding page a founder is on,
checks the opportunity against their Founder Vault, and writes answers to its
questions from Vault facts. The founder edits and approves every answer, and Gee
inserts it only when they press Insert. Gee never submits a form and never shares
a document without an explicit confirmation.

## Parts

```
 Chrome (founder's browser)                         Supabase project (bujqxjqwhrisugtipdfn)
 ┌───────────────────────────────┐                  ┌──────────────────────────────────────────┐
 │ Side panel (React)            │  HTTPS, JWT +    │ Auth (email code)                         │
 │  sign-in, gates, analysis,    │  X-Gee-Session   │                                          │
 │  answers, Data Room, tracking │ ───────────────▶ │ Edge Function `gee`  (/functions/v1/gee)  │
 │                               │                  │  auth → session → account state → limits │
 │ Service worker                │                  │  → handler → usage + audit               │
 │  opens panel, right-click menu│                  │      │            │            │          │
 │                               │                  │  Postgres (RLS)  _shared/ai.ts  dataroom  │
 │ Content script (on demand)    │                  │  gee_* tables    (Groq chain)   viewer fn │
 │  read page, insert approved   │                  └──────────────────────────────────────────┘
 │  text, highlight, pick, watch │
 └───────────────────────────────┘
```

| Part | Where | Notes |
|------|-------|-------|
| Side panel | `extension/src/panel/` | React 18, no remote code. Talks only to the `gee` API and Supabase Auth (CSP `connect-src` is the project origin). |
| Service worker | `extension/src/background/sw.ts` | Opens the panel on the toolbar click; "Write this answer with Gee" on editable fields. Holds no tokens and makes no API calls. |
| Content script | `extension/src/content/` | Not declared in the manifest. Injected only after the founder acts (toolbar click, right-click menu, Alt+G, or a site the founder allowed). Reads visible text, questions and limits; inserts approved text; never submits. |
| API | `supabase/functions/gee/` | One Edge Function, 45 routes under `/v1`, plus `/v1/openapi.json` and `/v1/health`. `verify_jwt = false`: it checks the user itself. |
| Shared logic | `supabase/functions/_shared/gee/` | Counting, Vault facts, opportunity reading and scoring, consistency checks, documents, memory, AI workflows. Unit tested. |
| Database | `supabase/migrations/20261223090000_gee_extension.sql` | 11 `gee_*` tables, 4 RPCs, nightly retention. Reuses billing passes, Vault files and data rooms. |
| Data Room viewer | existing `dataroom` function, `/?d=<token>` | Unchanged; enforces revoked and expired links and passwords. |

## A request, step by step

1. **Who.** `Authorization: Bearer <Supabase access token>` → `auth.getUser()`. No token or a bad one gives a 401.
2. **Which sign-in.** `X-Gee-Session` must name a `gee_sessions` row that belongs to that user, isn't revoked, and was made from the same Supabase session (`session_id` claim). Only `POST /v1/auth/session` skips this.
3. **May they.** `gee_account_state(user)` reads suspension and billing passes. `decide(state, access)` applies the route's level:
   - `open`: reads, deletes, revoking links, sign-out. Allowed for any account that isn't suspended.
   - `premium`: non-AI work such as reading pages, checking answers, sharing. Needs an active package that includes Gee.
   - `metered`: AI. Needs a Gee use left. One use is taken (`gee_take`) and refunded if the model fails or the page isn't an opportunity.
   A suspended account gets 403 and all its extension sign-ins are revoked.
4. **Limits.** Per user: 60 requests a minute (`GEE_RATE_PER_MINUTE`), AI 60 an hour and 300 a day, plus the platform-wide `AI_DAILY_CALLS`.
5. **Handler.** Every query filters by the user id from step 1. Nothing from the request body is trusted for identity or access.
6. **Record.** `gee_usage` (operation, units, model, estimated tokens, latency, status) and `gee_audit_log` (ids and counts only). Errors go to `error_logs` without page or Vault text.

## Data flows

- **Reading a page.** The content script makes a snapshot: visible text with heading and list markers, sections, fields with labels, help text and limits, and frames (cross-origin frames are reported, not read). Navigation, cookie banners, scripts and hidden text are skipped. The snapshot goes to the API only when the founder opens the panel on that tab or presses a button.
- **Analysing an opportunity.** The page text is fenced as untrusted, and the model returns structured JSON (zod-validated). Deterministic code then decides:
  - the deadline
  - amounts
  - document requirements
  - eligibility against Vault facts
  - the fit score (eligibility 50 + priorities 30 + documents 20, capped at 25 if a firm rule fails)
  - confidence

  The result is cached for 24 hours per page and Vault state. A repeat check is free.
- **Writing an answer.** The question is mapped to Vault categories, and facts and document snippets are retrieved. Three outcomes are possible:
  - If nothing relevant exists, the API says what's missing and charges nothing.
  - A saved answer that still fits, and whose facts haven't changed, is reused free.
  - Otherwise the model writes from the facts. Code then counts characters and words and fits the answer to the limit. Every figure is checked against the Vault, and warnings explain anything unsupported, outdated, conflicting or planted by the page.
- **Inserting.** Only after the founder presses Insert and confirms. The native value setter plus input and change events reach React, Vue and plain pages. The value is read back; a mismatch is reported, and the result is logged.
- **Sharing documents.** A Data Room is made from Vault files the founder ticks. A link requires `confirmed: true`, has an expiry (1–90 days), and takes an optional password and recipient. It can be turned off at any time.
- **Tracking.** Applications move through statuses the founder sets. `submitted` needs `confirm_submitted: true` and is stored as `submission_source = 'founder_confirmed'` (a database CHECK).

## Why these choices

- **Edge Function rather than the Python API.** The Python API is legacy (CLAUDE.md), while the Supabase stack already holds auth, billing, the Vault, data rooms, rate limits and the AI chain.
- **Billing passes rather than subscriptions.** VenturePrep sells one-off packages paid by M-Pesa or card. Gee access is an active pass whose `allowances` include `gee`; nothing renews automatically. Which packages include Gee, and how many uses, is the owner's decision (see the final audit).
- **No embeddings.** Retrieval uses Postgres full-text search over Vault pages and the facts ledger. That is enough at current Vault sizes and needs no new service.
