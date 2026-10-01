# Move everything from Render into Lovable Cloud

## Why Render is "down"
The Render server itself is online, but its health check reports `database: false, redis: false`. It can no longer reach its database or its job queue, so almost every request fails. Likely causes: the free database expired/paused, or the connection addresses changed. Instead of repairing Render, we move everything into Lovable Cloud and retire Render.

## Scope
Render runs 35 sections (~50 data tables), scheduled jobs, AI calls (Claude/OpenAI/Gemini etc.), file uploads, payments (Paystack) and emails (Resend). This is too large for one step, so it moves in phases. After each phase, those pages work on the live site with no Render dependency.

## Phases
1. **Investors** — investor directory, matching, investor tracker (CRM pipeline + custom stages).
2. **Founder core** — dashboard, account settings, personalization, notifications, team, referrals, testimonials.
3. **AI agents** — Founder DNA (Agent 0), Investor Simulation, VentureChat (Vee), specialized agents, skills. AI runs through Lovable AI (no API keys needed); prompts and personas are copied over as-is.
4. **Files & media** — deck upload/review/build, pitch voice & video analysis, Founder Vault (file storage in Lovable Cloud).
5. **Marketplace & money** — advisors (apply, directory, jobs, messages, deliverables, reviews), credits, subscriptions, Paystack payments + webhook. Needs your Paystack secret key.
6. **Admin & insights** — admin dashboard, user roles, prompts library, market intel, fundraising, finance, accelerator, group sessions, analytics.
7. **Scheduled jobs** — article, event, investor, prompt and deal refresh jobs re-created as timed jobs in Lovable Cloud.
8. **Emails** — login/welcome/notification emails via Lovable's built-in email (needs a sending domain), replacing Resend.
9. **Retire Render** — remove the `/api` proxy; every page served by Lovable Cloud.

## What you need to provide (later phases)
- Paystack secret key (phase 5).
- An email sending domain (phase 8).
- Optional: an export of your old Render database if you want existing data (users' sessions, investors, advisors) carried over; otherwise tables start fresh with starter data.

## Technical details
- Each phase: migration (tables + GRANTs + RLS scoped to `auth.uid()`, admin via `has_role`), then server logic, then register the endpoints in `frontend/src/lib/cloud-routes.ts` (extended to support POST/PATCH/DELETE) so page code stays unchanged.
- Backend logic that can't run in the browser (AI calls, payments, webhooks, scheduled jobs) moves to server endpoints on Lovable Cloud; heavy jobs (deck PDF parsing, video analysis) use AI models that accept files directly instead of Celery workers.
- Python-only pieces (Celery, Redis, Pinecone RAG) are replaced: queue → database job rows + timed jobs; RAG → database text search/embeddings.
- I'll start with phase 1 immediately after approval and continue phase by phase.
