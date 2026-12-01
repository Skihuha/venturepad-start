-- Agent 0 / Founder DNA tables
-- Created: 2026-11-15
-- These tables power the multi-step Founder DNA quiz and store session state,
-- per-answer archetype signals, and the final generated report.

-- ============================================================
-- TABLES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.agent0_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  email TEXT,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','completed','abandoned')),
  current_level INTEGER NOT NULL DEFAULT 1,
  score NUMERIC(5,2) DEFAULT 0,
  founder_stage TEXT NOT NULL DEFAULT 'idea',
  founder_voice_capture TEXT,
  archetype_scores JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.agent0_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.agent0_sessions(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL,
  choice_id TEXT,
  text_answer TEXT,
  archetype_signal TEXT,
  weight INTEGER DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.agent0_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.agent0_sessions(id) ON DELETE CASCADE,
  archetype TEXT NOT NULL,
  archetype_tag TEXT,
  strengths TEXT[] DEFAULT ARRAY[]::TEXT[],
  weaknesses TEXT[] DEFAULT ARRAY[]::TEXT[],
  investor_match TEXT,
  score NUMERIC(5,2) DEFAULT 85,
  report_data JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(session_id)
);

-- ============================================================
-- INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS agent0_sessions_user_id_idx    ON public.agent0_sessions (user_id);
CREATE INDEX IF NOT EXISTS agent0_sessions_email_idx      ON public.agent0_sessions (email);
CREATE INDEX IF NOT EXISTS agent0_answers_session_id_idx  ON public.agent0_answers  (session_id);
CREATE INDEX IF NOT EXISTS agent0_reports_session_id_idx  ON public.agent0_reports  (session_id);

-- ============================================================
-- UPDATED_AT TRIGGER
-- ============================================================

CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_agent0_sessions_updated_at ON public.agent0_sessions;
CREATE TRIGGER set_agent0_sessions_updated_at
  BEFORE UPDATE ON public.agent0_sessions
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_agent0_reports_updated_at ON public.agent0_reports;
CREATE TRIGGER set_agent0_reports_updated_at
  BEFORE UPDATE ON public.agent0_reports
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================
-- ROW-LEVEL SECURITY
-- ============================================================

ALTER TABLE public.agent0_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent0_answers  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent0_reports  ENABLE ROW LEVEL SECURITY;

-- ── agent0_sessions ──────────────────────────────────────────

-- Allow anyone (including anon) to start a session
CREATE POLICY "agent0_sessions_insert"
  ON public.agent0_sessions
  FOR INSERT
  WITH CHECK (true);

-- Authenticated user sees their own sessions; anon sessions remain visible
-- until claimed (user_id IS NULL)
CREATE POLICY "agent0_sessions_select"
  ON public.agent0_sessions
  FOR SELECT
  USING (auth.uid() = user_id OR user_id IS NULL);

-- Owner can update; anon sessions (user_id IS NULL) are also updatable so they
-- can be claimed when a user signs up
CREATE POLICY "agent0_sessions_update"
  ON public.agent0_sessions
  FOR UPDATE
  USING (auth.uid() = user_id OR user_id IS NULL);

-- ── agent0_answers ───────────────────────────────────────────

CREATE POLICY "agent0_answers_select"
  ON public.agent0_answers
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.agent0_sessions s
      WHERE s.id = session_id
        AND (s.user_id = auth.uid() OR s.user_id IS NULL)
    )
  );

CREATE POLICY "agent0_answers_insert"
  ON public.agent0_answers
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.agent0_sessions s
      WHERE s.id = session_id
        AND (s.user_id = auth.uid() OR s.user_id IS NULL)
    )
  );

-- ── agent0_reports ───────────────────────────────────────────

CREATE POLICY "agent0_reports_select"
  ON public.agent0_reports
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.agent0_sessions s
      WHERE s.id = session_id
        AND (s.user_id = auth.uid() OR s.user_id IS NULL)
    )
  );

CREATE POLICY "agent0_reports_insert"
  ON public.agent0_reports
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.agent0_sessions s
      WHERE s.id = session_id
        AND (s.user_id = auth.uid() OR s.user_id IS NULL)
    )
  );

CREATE POLICY "agent0_reports_update"
  ON public.agent0_reports
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.agent0_sessions s
      WHERE s.id = session_id
        AND (s.user_id = auth.uid() OR s.user_id IS NULL)
    )
  );
