# Gee database schema

*Migration `supabase/migrations/20261223090000_gee_extension.sql` (December 2026).
Additive and safe to run twice. Tested by `supabase/tests/gee_test.sql` (35 checks).*

## Rules that apply to every Gee table

- Only the `gee` Edge Function (service role) writes. `anon` and `authenticated` have
  no INSERT, UPDATE or DELETE grant, so the browser can't write even its own rows.
- Signed-in users may `SELECT` their own rows (policy "Own rows": `user_id = auth.uid()`),
  so the website can show them later. `gee_idempotency` has no user read access.
- Every row has `user_id … REFERENCES auth.users ON DELETE CASCADE`: deleting the
  account deletes everything Gee stored.
- "Download my data" (`export_my_data`) includes every table with a `user_id`
  column, so the Gee tables are exported with no extra code.
- Soft deletes (`deleted_at`) where the founder deletes from the extension; the API
  hides deleted rows.

## Tables

| Table | Holds | Notable columns and constraints |
|-------|-------|--------------------------------|
| `gee_sessions` | One row per signed-in extension | `auth_session_id` = the Supabase `session_id` claim (a token from another sign-in can't use this row); `device_label`, `extension_version`, `last_seen_at`, `revoked_at`, `revoked_reason` ∈ logout, revoked, replaced, suspended |
| `gee_facts` | Facts the founder adds through Gee (the ledger next to the Vault profile) | `key` (`^[a-z][a-z0-9_]{1,60}$`), `value_text` (≤4000), `value_num`, `as_of`, `source` ∈ founder, document, ai_extracted; `verification` ∈ verified, unverified, ai_extracted; `document_id` |
| `gee_opportunities` | Opportunities the founder analysed | unique (`user_id`, `url_key`); `requirements` jsonb: criteria, priorities, documents, accepts_links, page hash, summary |
| `gee_assessments` | Each assessment result | `result` jsonb (what the API returned), `eligibility`, `fit_score` 0–100, `confidence`, `model`, `prompt_version`, `facts_hash` (which Vault state it used) |
| `gee_applications` | The tracker | `status` ∈ discovered, analysing, eligible, not_eligible, considering, in_progress, awaiting_documents, submitted, successful, unsuccessful, withdrawn. **CHECK: `submitted_at` needs `submission_source = 'founder_confirmed'`**. Unique (`user_id`, `opportunity_id`) |
| `gee_questions` | Questions seen on application forms | unique (`application_id`, `question_key`); `char_limit`, `word_limit`, `category`, `required` |
| `gee_answers` | Every answer written or reused | `kind` ∈ generated, reused; counts; `vault_sources`, `warnings`; `inserted_at`, `inserted_matched` (the page held exactly this text afterwards) |
| `gee_memory` | Answers the founder approved and saved | `fact_keys` + `facts_hash` (when the facts change, the saved answer is marked out of date); `tsv` full-text index |
| `gee_usage` | One row per metered or AI call | `operation`, `units`, `pass_id`, `model`, `prompt_version`, estimated tokens, `latency_ms`, `status` ∈ ok, failed, refunded, `request_id` |
| `gee_audit_log` | Security-relevant actions | `action`, `target_type`, `target_id`, `meta` (ids and counts only, never page or document text) |
| `gee_idempotency` | Stored responses for `Idempotency-Key` retries | primary key (`user_id`, `key`); `route`, `status`, `response` |

## Reused tables (unchanged)

| Table | Used for |
|-------|----------|
| `billing_passes`, `billing_products` | Gee access: an active pass whose `allowances` include `gee`; uses counted in `used`. No product includes `gee` yet. |
| `vault_identity`, `founder_profiles`, `profiles` | Vault facts (profile, Founder DNA answers, sector, stage, country) |
| `vault_files`, `vault_file_pages` | Documents and their text (full-text search) |
| `dataroom_rooms`, `dataroom_room_items`, `dataroom_shares`, `dataroom_views` | Data Rooms, links (128-bit token, bcrypt password, expiry, active flag) and view logs |
| `rate_limit_hits` (via `_shared/rate-limit.ts`) | Per-user request and AI limits |
| `error_logs` | Server failures (no page or Vault text) |

## Functions (service role only)

| Function | Does |
|----------|------|
| `billing_unit(feature)` | Replaced to add `gee_analyse` → `gee` and `gee_answer` → `gee`. Every earlier mapping is unchanged (tested). |
| `gee_account_state(user)` | jsonb: exists, suspended (banned or deleted), has_any_pass, has_active_pass, gee_pass {product, ends_at, allowance, used, remaining}, last_gee_pass_ended_at. The API maps it to suspended, no_subscription, expired, no_entitlement, allowance_used or active. |
| `gee_take(user, feature)` | Takes one Gee use through the existing `billing_take` (same pass order as every other tool) and records it in `billing_usage`. Never falls back to old credits. |
| `gee_search_pages(user, query, limit)` | Full-text search over that founder's own Vault pages only. |
| `gee_purge_idempotency()` | Nightly retention (`gee-retention-nightly`, 00:37 UTC): idempotency rows after 1 day, ended sign-ins after 90 days, usage and audit after 13 months. |

Refunds use the existing `sim_refund_credits(user, feature, reason)` with the Gee features.

## Retention

| Data | Kept |
|------|------|
| Applications, answers, saved answers, facts, opportunities, assessments | Until the founder deletes them or the account |
| Usage and audit rows | 13 months |
| Ended extension sign-ins | 90 days after they end |
| Idempotency records | 1 day |
| Data Room links | Until turned off or expired (the viewer refuses both); view logs follow the existing data-room retention |

## Rollback and backup

The header of the migration lists the exact rollback statements (drops only what
this migration adds and restores `billing_unit`). Production applies migrations
through `supabase-deploy.yml` only after a fresh backup (`db-backup.yml`). The
migration drops nothing and rewrites no existing data.
