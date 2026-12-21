# Gee API reference

*Generated route table from `supabase/functions/gee/index.ts` (December 2026). The
machine-readable spec is served by the function itself: `GET /v1/openapi.json`
(OpenAPI 3.1, request bodies from the zod schemas in `gee/schemas.ts`).*

Base URL: `https://<project>.supabase.co/functions/v1/gee`. Locally:
`http://127.0.0.1:54321/functions/v1/gee` (see `supabase/tests/gee-stack/`).

## Calling it

| Header | Required | Meaning |
|--------|----------|---------|
| `Authorization: Bearer <access token>` | every route | The founder's Supabase Auth access token (1 hour; the extension refreshes it). |
| `X-Gee-Session: <uuid>` | every route except `POST /v1/auth/session` | The extension sign-in returned by `POST /v1/auth/session`. Revoked, missing or mismatched sessions get 401. |
| `Idempotency-Key: <8–100 chars>` | optional; used by the extension on AI calls and sharing | A retry after the first call finished returns its stored response (kept 24 h) without charging again. The same key on another route gives 409. Two calls sent at the same moment are not de-duplicated (see the final audit). |
| `X-Request-Id` | optional | Echoed back; generated if absent. Quote it when reporting a problem. |

Every response is JSON and carries `x-request-id`. Errors look like
`{ "error": "<plain-language message>", "code": "<machine code>" }` (the shape all
VenturePrep Edge Functions use). Database and model errors are never passed through.

**Access levels** (decided on the server from the account's VenturePrep package, never from the request):

- `open`: any signed-in account that isn't suspended (reads, deletes, revoking links, sign-out).
- `premium`: an active package that includes Gee (non-AI work).
- `metered`: as premium, plus a Gee use left. One use per call; refunded if the model fails or the page isn't an opportunity.

**Paging:** `?page=1&limit=20` (20 at most). Responses: `{ items, page, limit, has_more }`.

## Routes

| Method | Path | Access | Body schema | What it does |
|--------|------|--------|-------------|--------------|
| POST | `/v1/auth/session` | open | RegisterSession | Register this extension sign-in (after Supabase Auth sign-in) |
| GET | `/v1/auth/me` | open |  | Who is signed in, and their Gee access |
| GET | `/v1/auth/status` | open |  | Account state only |
| POST | `/v1/auth/logout` | open |  | End this extension sign-in and its Supabase session |
| GET | `/v1/auth/sessions` | open |  | Extension sign-ins on this account |
| POST | `/v1/auth/sessions/{id}/revoke` | open |  | End one extension sign-in |
| GET | `/v1/entitlements` | open |  | Gee access from the founder's VenturePrep package |
| GET | `/v1/subscription/status` | open |  | Same as /v1/entitlements |
| POST | `/v1/subscription/portal` | open |  | Where to buy or renew a package (VenturePrep packages page) |
| POST | `/v1/page/analyse` | premium | PageBody | Classify a page: opportunity, application form, both or neither (no AI) |
| POST | `/v1/page/extract` | premium | PageBody | Deadline, amounts, document requirements, form summary (no AI) |
| POST | `/v1/opportunities/analyse` | metered | AnalyseBody | Read an opportunity and assess it against the Vault (1 Gee use) (AI) |
| GET | `/v1/opportunities` | open |  | Opportunities analysed (paged) |
| GET | `/v1/opportunities/{id}` | open |  | One opportunity with its latest assessment |
| POST | `/v1/applications/detect` | premium | DetectBody | Application questions on a page, with limits and Vault readiness |
| POST | `/v1/applications/generate-answer` | metered | GenerateBody | Write one answer from the Vault (1 Gee use; reusing a saved answer is free) (AI) |
| POST | `/v1/applications/validate-answer` | premium | ValidateBody | Exact counts, limits and Vault consistency of any answer |
| POST | `/v1/applications/insert-log` | open | InsertLogBody | Record that the founder inserted an answer (never submits); `ask_feedback` / `feedback_round` after the 5th, 25th and 75th |
| POST | `/v1/answers/feedback` | open | AnswerFeedbackBody | What the founder thinks of Gee's answers; reasons and note become standing wishes |
| GET | `/v1/answers/wishes` | open |  | The founder's standing wishes for every answer |
| PUT | `/v1/answers/wishes` | open | WishesBody | Change the standing wishes (empty clears them) |
| GET | `/v1/applications/history` | open |  | Applications (paged; ?status=) |
| GET | `/v1/applications/{id}` | open |  | One application with questions and answers |
| POST | `/v1/memory/save-answer` | premium | SaveMemoryBody | Save an answer the founder approved |
| GET | `/v1/memory/search` | open |  | Saved answers (?q= ranks by similarity) |
| PUT | `/v1/memory/{id}` | open | UpdateMemoryBody | Edit a saved answer |
| DELETE | `/v1/memory/{id}` | open |  | Delete a saved answer |
| POST | `/v1/documents/analyse-requirements` | premium | RequirementsBody | Documents a page or opportunity asks for |
| POST | `/v1/documents/recommend` | premium | RecommendBody | Match requirements to Vault documents (available, outdated, expired, missing) |
| GET | `/v1/documents/availability` | open |  | The founder's Vault documents, classified |
| POST | `/v1/data-rooms` | premium | CreateRoomBody | Create a Founder Vault data room |
| GET | `/v1/data-rooms` | open |  | Data rooms (paged) |
| GET | `/v1/data-rooms/{id}` | open |  | A room: documents, links, link states |
| POST | `/v1/data-rooms/{id}/documents` | premium | AddDocsBody | Add Vault documents to a room |
| POST | `/v1/data-rooms/{id}/share` | premium | ShareBody | Create a link (founder must confirm; expiry required) |
| POST | `/v1/data-rooms/{id}/revoke` | open | RevokeBody | Turn a room's links off (always allowed) |
| POST | `/v1/tracking` | premium | CreateTrackingBody | Track an application |
| GET | `/v1/tracking` | open |  | Tracked applications (paged; ?status=) |
| GET | `/v1/tracking/{id}` | open |  | One tracked application |
| PATCH | `/v1/tracking/{id}` | open | PatchTrackingBody | Change status, deadline, notes, documents; submission needs founder confirmation |
| DELETE | `/v1/tracking/{id}` | open |  | Delete a tracked application |
| GET | `/v1/usage` | open |  | Uses left and the last 30 days |
| GET | `/v1/usage/history` | open |  | Gee calls (paged) |
| POST | `/v1/applications/suggest` | premium | SuggestBody | What Gee can offer for one field right away (a Vault fact or a saved answer; no AI, no use) |
| GET | `/v1/vault/files` | open |  | The founder's pitch deck, financial model and cap table, with what Gee read from each |
| POST | `/v1/vault/upload` | premium | multipart: `file`, `slot`, `replace_id` | Add a pitch deck, financial model or cap table to the Founder Vault and read it at once (no use). PDF, PPTX, DOCX, XLSX, CSV, TXT, MD up to 20 MB; 20 a day. 201 new, 200 already in the Vault; 415 wrong type, 422 unreadable (password, damaged) |
| POST | `/v1/vault/read` | premium |  | Read the founder's deck, plan or financial model into facts (no use; once per file version) |
| GET | `/v1/vault/facts` | open |  | Vault facts with provenance, conflicts and outdated flags |
| POST | `/v1/vault/facts` | premium | FactBody | Add a fact the founder supplies (dated, unverified) |
| DELETE | `/v1/vault/facts/{id}` | open |  | Delete a fact the founder added |
| GET | `/v1/openapi.json` | none | | This API as OpenAPI 3.1 |
| GET | `/v1/health` | none | | `{ "ok": true }` |

## Error codes

| HTTP | Code | When |
|------|------|------|
| 400 | `invalid_json`, `invalid_request` | Body isn't JSON or fails validation (the message names the field). |
| 400 | `confirmation_required` | Sharing without `confirmed: true`, or marking submitted without `confirm_submitted: true`. |
| 400 | `bad_idempotency_key` | Key shorter than 8 or longer than 100 characters. |
| 401 | `auth_required`, `session_expired`, `bad_token` | No token, or Supabase Auth rejects it. |
| 401 | `session_required`, `session_revoked`, `session_mismatch` | Missing, ended, or another sign-in's Gee session. |
| 402 | `subscription_required` | No active VenturePrep package. |
| 402 | `subscription_expired` | The package that included Gee has ended. |
| 402 | `not_entitled` | The active package doesn't include Gee. |
| 402 | `allowance_used` | All Gee uses spent (premium routes still work). |
| 403 | `account_suspended` | Suspended or deleted account; its extension sign-ins are revoked. |
| 404 | `not_found`, `no_route` | Unknown id (including another founder's: indistinguishable from missing) or path. |
| 405 | `method_not_allowed` | Known path, wrong method. |
| 409 | `already_tracked`, `room_empty`, `idempotency_key_reused` | Conflicts. |
| 413 | `too_large` | Body over 400,000 characters. |
| 429 | `rate_limited` | Over 60 requests a minute, or the AI hourly (60) or daily (300) limit. |
| 500 | `misconfigured`, `server_error` | Server problem; details are in `error_logs`, not in the response. |
| 503 | `ai_unavailable`, `ai_busy` | Every model in the chain failed or is rate limited; the use is refunded. |

## Main shapes (abridged)

**`POST /v1/opportunities/analyse`**: `{ page: PageSnapshot, force?: boolean }` returns:

```json
{ "status": "analysed", "opportunity_id": "…", "application_id": "…", "name": "Green Harvest Grant 2027",
  "organisation": "Harvest Trust", "summary": "…", "amount": "US$25,000", "deadline": "2027-03-31", "deadline_passed": false,
  "eligibility": { "status": "eligible", "matched_criteria": [], "unmatched_criteria": [], "unknown_criteria": [] },
  "fit_assessment": { "score": 86, "meaning": "…not your chance of being funded.", "breakdown": [], "gaps": [], "recommendations": [] },
  "missing_information": [], "required_documents": [{ "label": "Pitch deck", "status": "available", "files": [] }],
  "attachments": { "accepts_links": true, "data_room_link_suitable": true }, "vault_conflicts": [],
  "page_instructions_ignored": false, "confidence": "high", "cached": false, "model": "…", "prompt_version": "gee-opportunity-v1" }
```

Or `{ "status": "no_opportunity", "message": "…You weren't charged." }`.

**`POST /v1/applications/generate-answer`**: `{ question, help?, field: { maxlength?, char_limit?, word_limit? }, application_id?, opportunity_id?, tone?, instruction?, reuse_memory_id? }` returns:

```json
{ "status": "ready", "answer_id": "…", "kind": "generated", "generated_answer": "…",
  "character_limit": 500, "word_limit": null, "character_count": 212, "word_count": 34, "within_limit": true,
  "counting_rule": "Characters include spaces, punctuation and line breaks.",
  "vault_sources": [{ "fact_id": "…", "label": "Traction", "value": "…", "verification": "unverified", "outdated": false }],
  "missing_information": [], "verification_warnings": [{ "type": "unsupported_figure", "message": "…" }],
  "memory_suggestions": [], "pages_used": ["Deck.pdf, page 2"], "gaps": ["…"], "requires_founder_review": true }
```

`verification_warnings` can include `not_in_vault` (a sentence the founder's files and facts don't back). `pages_used` lists the file pages given to the writer. `POST /v1/applications/suggest` also returns `pages` (the pages Gee would write from) and takes `help` (the text under the label, used for one-word labels like "Raising").

Or `{ "status": "insufficient_information", "missing_information": [...], "ask_founder": [...] }` (not charged).

**`POST /v1/data-rooms/{id}/share`**: `{ confirmed: true, expires_in_days: 1–90, allow_download?, password? (6+), recipient_email?, label? }` returns **201** `{ share_id, url, expires_at, allow_download, has_password, note }`.

**`PATCH /v1/tracking/{id}`**: `{ status?, deadline?, notes?, documents_selected?, confirm_submitted? }`. Setting `status: "submitted"` needs `confirm_submitted: true`.

**PageSnapshot** (what the content script sends): `{ url (http/https), title, main_text (≤80k), headings (≤80), sections (≤60), fields (≤150: field_id, label, help, tag, type, name, required, maxlength, options, accepts_file), iframes (≤20: origin, readable), links_accepted_hint }`.
