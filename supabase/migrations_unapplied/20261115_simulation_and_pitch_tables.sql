-- Simulation and Pitch Analysis tables
-- Created: 2026-11-15
-- These tables power the VC Investor Simulation and Voice/Video Pitch Analysis modules.

-- ============================================================
-- 1. SIMULATION SESSIONS & REPORTS
-- ============================================================

CREATE TABLE IF NOT EXISTS public.simulation_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  persona_id TEXT NOT NULL,
  persona JSONB DEFAULT '{}'::jsonb,
  difficulty TEXT NOT NULL DEFAULT 'medium',
  stage TEXT NOT NULL DEFAULT 'seed',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'abandoned')),
  temperature TEXT NOT NULL DEFAULT 'neutral',
  topics_covered INTEGER DEFAULT 0,
  topics_total INTEGER DEFAULT 9,
  phase INTEGER DEFAULT 1,
  messages JSONB DEFAULT '[]'::jsonb,
  score NUMERIC(5,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.simulation_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.simulation_sessions(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  score NUMERIC(5,2) DEFAULT 75,
  status TEXT NOT NULL DEFAULT 'completed',
  report_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(session_id)
);

-- ============================================================
-- 2. PITCH SESSIONS & REPORTS (Voice and Video)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.pitch_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  session_type TEXT NOT NULL DEFAULT 'voice' CHECK (session_type IN ('voice', 'video')),
  pitch_context JSONB DEFAULT '{}'::jsonb,
  transcript TEXT,
  duration_seconds NUMERIC(8,2) DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'processing', 'completed', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pitch_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.pitch_sessions(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  session_type TEXT NOT NULL DEFAULT 'voice' CHECK (session_type IN ('voice', 'video')),
  overall_score NUMERIC(4,1) DEFAULT 7.5,
  report_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(session_id)
);

-- ============================================================
-- 3. INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS sim_sessions_user_id_idx ON public.simulation_sessions (user_id);
CREATE INDEX IF NOT EXISTS sim_reports_session_id_idx ON public.simulation_reports (session_id);
CREATE INDEX IF NOT EXISTS pitch_sessions_user_id_idx ON public.pitch_sessions (user_id);
CREATE INDEX IF NOT EXISTS pitch_sessions_type_idx ON public.pitch_sessions (session_type);
CREATE INDEX IF NOT EXISTS pitch_reports_session_id_idx ON public.pitch_reports (session_id);

-- ============================================================
-- 4. TRIGGERS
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

DROP TRIGGER IF EXISTS set_simulation_sessions_updated_at ON public.simulation_sessions;
CREATE TRIGGER set_simulation_sessions_updated_at
  BEFORE UPDATE ON public.simulation_sessions
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_simulation_reports_updated_at ON public.simulation_reports;
CREATE TRIGGER set_simulation_reports_updated_at
  BEFORE UPDATE ON public.simulation_reports
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_pitch_sessions_updated_at ON public.pitch_sessions;
CREATE TRIGGER set_pitch_sessions_updated_at
  BEFORE UPDATE ON public.pitch_sessions
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS set_pitch_reports_updated_at ON public.pitch_reports;
CREATE TRIGGER set_pitch_reports_updated_at
  BEFORE UPDATE ON public.pitch_reports
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ============================================================
-- 5. ROW LEVEL SECURITY (RLS)
-- ============================================================

ALTER TABLE public.simulation_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.simulation_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pitch_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pitch_reports ENABLE ROW LEVEL SECURITY;

-- Simulation Sessions RLS
CREATE POLICY "sim_sessions_insert"
  ON public.simulation_sessions
  FOR INSERT
  WITH CHECK (true);

CREATE POLICY "sim_sessions_select"
  ON public.simulation_sessions
  FOR SELECT
  USING (auth.uid() = user_id OR user_id IS NULL);

CREATE POLICY "sim_sessions_update"
  ON public.simulation_sessions
  FOR UPDATE
  USING (auth.uid() = user_id OR user_id IS NULL);

-- Simulation Reports RLS
CREATE POLICY "sim_reports_insert"
  ON public.simulation_reports
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.simulation_sessions s
      WHERE s.id = session_id
        AND (s.user_id = auth.uid() OR s.user_id IS NULL)
    )
  );

CREATE POLICY "sim_reports_select"
  ON public.simulation_reports
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.simulation_sessions s
      WHERE s.id = session_id
        AND (s.user_id = auth.uid() OR s.user_id IS NULL)
    )
  );

CREATE POLICY "sim_reports_update"
  ON public.simulation_reports
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.simulation_sessions s
      WHERE s.id = session_id
        AND (s.user_id = auth.uid() OR s.user_id IS NULL)
    )
  );

-- Pitch Sessions RLS
CREATE POLICY "pitch_sessions_insert"
  ON public.pitch_sessions
  FOR INSERT
  WITH CHECK (true);

CREATE POLICY "pitch_sessions_select"
  ON public.pitch_sessions
  FOR SELECT
  USING (auth.uid() = user_id OR user_id IS NULL);

CREATE POLICY "pitch_sessions_update"
  ON public.pitch_sessions
  FOR UPDATE
  USING (auth.uid() = user_id OR user_id IS NULL);

-- Pitch Reports RLS
CREATE POLICY "pitch_reports_insert"
  ON public.pitch_reports
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.pitch_sessions s
      WHERE s.id = session_id
        AND (s.user_id = auth.uid() OR s.user_id IS NULL)
    )
  );

CREATE POLICY "pitch_reports_select"
  ON public.pitch_reports
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.pitch_sessions s
      WHERE s.id = session_id
        AND (s.user_id = auth.uid() OR s.user_id IS NULL)
    )
  );

CREATE POLICY "pitch_reports_update"
  ON public.pitch_reports
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.pitch_sessions s
      WHERE s.id = session_id
        AND (s.user_id = auth.uid() OR s.user_id IS NULL)
    )
  );
