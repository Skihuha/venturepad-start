# Incident Log

A running record of things that actually broke in production, and near-misses
caught before they did. Kept deliberately lightweight — a paragraph per
entry, not a formal postmortem template. The point is to remember what
already happened so it doesn't happen twice, not to perform process.

Two categories, kept distinct:
- **Incident** — actually happened in production, observed via logs, an
  error report, or a user-visible failure.
- **Near-miss** — found and fixed before it ever ran in production (code
  review, an audit pass, CI catching it), recorded because the *pattern* is
  worth remembering even though nobody was actually affected.

---

## Incidents

### LLM provider billing exhaustion cascading into every request failing
**What happened**: The primary LLM provider (Anthropic) hit a billing/quota
limit. Every request that reached it failed, and because there was no
circuit breaker, every subsequent request kept retrying against the same
guaranteed-failing provider before falling back — paying the latency and
API-call cost of a doomed request on every single call instead of failing
fast.
**Fix**: A Redis-backed circuit breaker (`backend/app/services/llm_service.py`)
that trips on a terminal-looking error (billing/quota exhaustion markers)
and skips straight to the next provider in the fallback chain for 5 minutes,
instead of re-attempting a call known to be doomed.
**Follow-up incident**: The circuit breaker's admin alert email was firing
on every trip, which became noise — the alert-email trigger was disabled
(the skip-logic itself was kept) per explicit request.

### Cross-platform `package-lock.json` breaking Linux CI/deploys
**What happened**: A `package-lock.json` generated on Windows only recorded
the Windows-specific native binding for the `rolldown` bundler
(`@rolldown/binding-win32-x64-msvc`). `npm ci` on any Linux runner (GitHub
Actions, and — this was the real risk — Vercel's Linux build servers) failed
with "Cannot find native binding." Caught by the newly-built CI pipeline's
very first real run.
**Fix**: Deleted `node_modules` + `package-lock.json`, reinstalled fresh
with a modern npm, confirmed all platform variants were recorded.
**Why it matters beyond the fix**: this is the exact class of drift
Dependabot (`.github/dependabot.yml`, added after this) would flag
automatically instead of relying on CI to catch it after the fact.

---

## Near-misses (caught before production impact)

### Video analysis tab bypassing its own "Coming Soon" gate
**Found while**: consolidating the Voice/Video/Pitch pages into one hub.
`PitchAnalysisPage`'s embedded video tab was a full, separate implementation
of live video recording/analysis that never got the `VIDEO_REVIEW_ENABLED`
gate applied to the standalone `/video` route — meaning the "Coming Soon"
decision was live everywhere except the one entry point (the main nav's
"Pitch Master") users actually used.
**Fix**: consolidated to one implementation so there's a single place the
gate can apply.

### `VoicePage.tsx` crash on first render
**Found while**: the same consolidation pass. `AudioWaveform` was used in
JSX but never imported — a `ReferenceError` on the very first screen anyone
reaching `/voice` would see. Caught via `tsc`, not by anyone hitting it.

### Credit balance race condition + Paystack webhook double-credit
**Found via**: the production-readiness audit, not a live incident —
no evidence this was ever actually triggered. `deduct_credits` /
`refund_credits` / the Paystack webhook / the admin grant endpoint all did
an unlocked read-modify-write on `UserCredits.balance`, and the webhook's
idempotency check was check-then-insert with no DB constraint behind it —
both are races that only bite under real concurrent load, which is exactly
why they hadn't surfaced yet.
**Fix**: `SELECT FOR UPDATE` row locking on every mutation site, plus a
unique constraint on `credit_transactions.paystack_reference` so the
database itself, not just an app-level check, prevents a double-credit.

### `/health` reporting healthy regardless of database state
**Found via**: the same audit. The endpoint the CD pipeline's post-deploy
smoke test trusts returned a static `{"status": "ok"}` that never touched
Postgres or Redis — a DB outage during a deploy would still have reported a
green deploy.
**Fix**: real `SELECT 1` + Redis ping, DB failure now correctly returns 503.
