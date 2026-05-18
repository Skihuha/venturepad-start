-- =============================================================
-- VenturePrep Migration: Advisor Applications Table (Safe Version)
-- No foreign key references to custom tables — safe to run on
-- a fresh Supabase project before the backend has ever started.
-- =============================================================

CREATE TABLE IF NOT EXISTS advisor_applications (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- We store the user UUID as plain text (no FK constraint)
  -- so this runs even before the custom 'users' table is created
  user_id          UUID,
  email            TEXT NOT NULL,
  full_name        TEXT NOT NULL,
  bio              TEXT NOT NULL,
  linkedin_url     TEXT NOT NULL,
  portfolio_url    TEXT,
  expertise_areas  JSONB DEFAULT '[]'::jsonb,
  sector_focus     JSONB DEFAULT '[]'::jsonb,
  years_experience TEXT,
  geography        TEXT,
  why_join         TEXT,
  status           TEXT NOT NULL DEFAULT 'pending',
  rejection_reason TEXT,
  reviewed_by      UUID,
  reviewed_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ DEFAULT now()
);

-- Indexes for fast lookups
CREATE INDEX IF NOT EXISTS idx_adv_apps_email   ON advisor_applications(email);
CREATE INDEX IF NOT EXISTS idx_adv_apps_status  ON advisor_applications(status);
CREATE INDEX IF NOT EXISTS idx_adv_apps_user_id ON advisor_applications(user_id);

-- Also run the founder profile columns in case they weren't applied yet
ALTER TABLE founder_profiles
  ADD COLUMN IF NOT EXISTS country        TEXT,
  ADD COLUMN IF NOT EXISTS sector         TEXT,
  ADD COLUMN IF NOT EXISTS stage          TEXT,
  ADD COLUMN IF NOT EXISTS founder_type   TEXT DEFAULT 'for_profit',
  ADD COLUMN IF NOT EXISTS impact_mission TEXT,
  ADD COLUMN IF NOT EXISTS funding_target TEXT;
