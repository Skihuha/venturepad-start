ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS enabled_features text[],
  ADD COLUMN IF NOT EXISTS notification_preferences jsonb NOT NULL DEFAULT '{}'::jsonb;