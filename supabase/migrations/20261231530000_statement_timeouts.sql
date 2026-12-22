-- Audit 01 (G): production caps how long a single request may run per role
-- (anon 3s, authenticated 8s, authenticator lock_timeout 8s) — the main defence
-- against one heavy query tying up a connection. These were set by hand on the
-- hosted project and so were missing from a clean migration build. Put them in a
-- migration so every environment (and a fresh restore) has the same ceilings.
-- `supabase db push` runs as a superuser, so ALTER ROLE is permitted.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'ALTER ROLE anon SET statement_timeout = ''3s''';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'ALTER ROLE authenticated SET statement_timeout = ''8s''';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticator') THEN
    EXECUTE 'ALTER ROLE authenticator SET statement_timeout = ''8s''';
    EXECUTE 'ALTER ROLE authenticator SET lock_timeout = ''8s''';
  END IF;
END $$;
