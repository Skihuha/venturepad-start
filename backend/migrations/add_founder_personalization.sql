-- =============================================================
-- VenturePrep Migration: Founder Profile Personalisation Fields
-- Run this in your Supabase SQL Editor or psql session
-- =============================================================

-- Add new personalization columns to founder_profiles
ALTER TABLE founder_profiles
  ADD COLUMN IF NOT EXISTS country        TEXT,
  ADD COLUMN IF NOT EXISTS sector         TEXT,
  ADD COLUMN IF NOT EXISTS stage          TEXT,
  ADD COLUMN IF NOT EXISTS founder_type   TEXT DEFAULT 'for_profit',
  ADD COLUMN IF NOT EXISTS impact_mission TEXT,
  ADD COLUMN IF NOT EXISTS funding_target TEXT;

-- Comment the new columns for clarity
COMMENT ON COLUMN founder_profiles.founder_type   IS 'for_profit | non_profit | social_enterprise | cooperative';
COMMENT ON COLUMN founder_profiles.impact_mission IS 'For non-profits: their impact statement used to tune AI prompts';
COMMENT ON COLUMN founder_profiles.funding_target IS 'Free text raise target e.g. "$750K seed" or "$500K DFI grant"';
COMMENT ON COLUMN founder_profiles.country        IS 'Country/region of operation (Africa-centric)';
COMMENT ON COLUMN founder_profiles.sector         IS 'Primary sector e.g. fintech, agtech, health';
COMMENT ON COLUMN founder_profiles.stage          IS 'idea | mvp | seed | series_a';
