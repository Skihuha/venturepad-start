-- ─────────────────────────────────────────────────────────────────────────────
-- Founder DNA v2 and the new Deck Doctor share one small table: a log of free AI
-- calls (quiz follow-up questions, deck format checks) so they can be rate-limited
-- per user. Written by Edge Functions only. DNA reports themselves keep using
-- agent0_sessions / agent0_reports (report_data.version = 2).
-- Safe to run twice.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ai_free_usage (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_free_usage_user_idx ON public.ai_free_usage (user_id, kind, created_at DESC);
ALTER TABLE public.ai_free_usage ENABLE ROW LEVEL SECURITY;  -- no policies: service role only
GRANT ALL ON public.ai_free_usage TO service_role;
