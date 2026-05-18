ALTER TABLE founder_profiles ADD COLUMN IF NOT EXISTS vault_data JSONB DEFAULT '{}'::jsonb;
