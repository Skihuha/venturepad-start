-- ─────────────────────────────────────────────────────────────────────────────
-- Deal Interrogator (Deal Room): saved deals, every uploaded version of a term
-- sheet with what the AI read from it, and negotiation-practice sessions.
-- Numbers are computed in the app (src/lib/deal-math.ts); the database only stores
-- terms. Versions and practice sessions are written by the deal-room Edge Function.
-- Safe to run twice.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.deal_files (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title          text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  path           text NOT NULL DEFAULT 'review' CHECK (path IN ('plan', 'review', 'compare')),
  investor_name  text,
  crm_entry_id   uuid,                              -- crm_investor_entries.id (no FK: legacy table)
  terms          jsonb NOT NULL DEFAULT '{}'::jsonb,  -- DealTerms
  cap_table      jsonb NOT NULL DEFAULT '{"founders": 90, "investors": 0, "pool": 10}'::jsonb,
  assumptions    jsonb NOT NULL DEFAULT '{}'::jsonb,  -- exits, next round, runway inputs
  compare_terms  jsonb,                             -- the other offer, for 'compare'
  status         text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'signed', 'declined', 'archived')),
  latest_version integer NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS deal_files_user_idx ON public.deal_files (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.deal_file_versions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id     uuid NOT NULL REFERENCES public.deal_files(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  version     integer NOT NULL,
  source_name text,
  source_text text,                                 -- the document's text, as read
  terms       jsonb NOT NULL DEFAULT '{}'::jsonb,   -- what the AI read (before the founder's edits)
  clauses     jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{topic, quote, plain, why, unusual}]
  summary     text,
  missing     jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (deal_id, version)
);

CREATE TABLE IF NOT EXISTS public.deal_practice (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id     uuid NOT NULL REFERENCES public.deal_files(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  investor    text NOT NULL,
  asks        jsonb NOT NULL DEFAULT '[]'::jsonb,
  messages    jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{role: investor|founder, content}]
  debrief     jsonb,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS deal_practice_deal_idx ON public.deal_practice (deal_id, created_at DESC);

DO $$ BEGIN
  IF to_regproc('public.update_updated_at_column') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS deal_files_updated ON public.deal_files;
    CREATE TRIGGER deal_files_updated BEFORE UPDATE ON public.deal_files FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
END $$;

ALTER TABLE public.deal_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deal_file_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deal_practice ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Own deals" ON public.deal_files;
CREATE POLICY "Own deals" ON public.deal_files FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "Read own deal versions" ON public.deal_file_versions;
CREATE POLICY "Read own deal versions" ON public.deal_file_versions FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Read own practice" ON public.deal_practice;
CREATE POLICY "Read own practice" ON public.deal_practice FOR SELECT TO authenticated USING (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.deal_files TO authenticated;
GRANT SELECT ON public.deal_file_versions, public.deal_practice TO authenticated;
GRANT ALL ON public.deal_files, public.deal_file_versions, public.deal_practice TO service_role;
