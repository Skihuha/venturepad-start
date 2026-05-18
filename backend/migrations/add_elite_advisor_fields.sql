ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS key_win VARCHAR;
ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS advising_style VARCHAR;
ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS notable_alumni JSONB DEFAULT '[]'::jsonb;
ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS min_founder_score INTEGER DEFAULT 0;
ALTER TABLE advisor_profiles ADD COLUMN IF NOT EXISTS packages JSONB DEFAULT '[]'::jsonb;
