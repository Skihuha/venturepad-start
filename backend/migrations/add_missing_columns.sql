-- =============================================================
-- VenturePrep Migration: Add Missing Columns to Existing Tables
-- Run this in the Supabase SQL Editor (or via psql) once.
-- All statements use IF NOT EXISTS / safe patterns.
-- =============================================================

-- -----------------------------------------------------------
-- 1. deck_uploads — add original_filename and slide_count
-- -----------------------------------------------------------
ALTER TABLE deck_uploads
  ADD COLUMN IF NOT EXISTS original_filename TEXT,
  ADD COLUMN IF NOT EXISTS slide_count       INTEGER DEFAULT 0;

-- -----------------------------------------------------------
-- 2. deck_analyses — add slides_data, analysis_data, version
-- -----------------------------------------------------------
ALTER TABLE deck_analyses
  ADD COLUMN IF NOT EXISTS slides_data   JSONB   DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS analysis_data JSONB   DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS version       INTEGER DEFAULT 1;

-- -----------------------------------------------------------
-- 3. advisor_requests — add description
-- -----------------------------------------------------------
ALTER TABLE advisor_requests
  ADD COLUMN IF NOT EXISTS description TEXT;

-- -----------------------------------------------------------
-- 4. dashboard_activity — add action column
--    (NOT NULL with a sensible default so existing rows are fine)
-- -----------------------------------------------------------
ALTER TABLE dashboard_activity
  ADD COLUMN IF NOT EXISTS action VARCHAR NOT NULL DEFAULT 'activity';

-- -----------------------------------------------------------
-- 5. founder_profiles — extra personalisation columns
--    (may already exist if add_founder_personalization.sql ran)
-- -----------------------------------------------------------
ALTER TABLE founder_profiles
  ADD COLUMN IF NOT EXISTS country        TEXT,
  ADD COLUMN IF NOT EXISTS sector         TEXT,
  ADD COLUMN IF NOT EXISTS stage          TEXT,
  ADD COLUMN IF NOT EXISTS founder_type   TEXT DEFAULT 'for_profit',
  ADD COLUMN IF NOT EXISTS impact_mission TEXT,
  ADD COLUMN IF NOT EXISTS funding_target TEXT;

-- -----------------------------------------------------------
-- 6. advisor_applications — align columns with current model
--    The Alembic init created a slightly different schema
--    (applicant_email, expertise_areas_json, etc.).
--    We add the columns the Python model actually references.
-- -----------------------------------------------------------
ALTER TABLE advisor_applications
  ADD COLUMN IF NOT EXISTS user_id          UUID,
  ADD COLUMN IF NOT EXISTS linkedin_url     TEXT,
  ADD COLUMN IF NOT EXISTS portfolio_url    TEXT,
  ADD COLUMN IF NOT EXISTS expertise_areas  JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS sector_focus     JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS years_experience TEXT,
  ADD COLUMN IF NOT EXISTS geography        TEXT,
  ADD COLUMN IF NOT EXISTS why_join         TEXT;

-- Index on user_id for fast lookup (advisor apply / status check)
CREATE INDEX IF NOT EXISTS idx_advisor_applications_user_id
  ON advisor_applications (user_id);

-- -----------------------------------------------------------
-- Done.  Verify with:
--   \d deck_uploads
--   \d deck_analyses
--   \d advisor_requests
--   \d dashboard_activity
--   \d founder_profiles
--   \d advisor_applications
-- -----------------------------------------------------------
