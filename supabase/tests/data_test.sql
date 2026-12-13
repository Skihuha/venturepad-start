-- Clean data and privacy (audit #5, #20, #23, #43).
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;
CREATE FUNCTION pg_temp.refused(stmt text, name text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE passed boolean := false;
BEGIN
  BEGIN EXECUTE stmt; passed := true; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'ok  % (refused: %)', name, SQLERRM; END;
  IF passed THEN RAISE EXCEPTION 'FAILED: % (was allowed)', name; END IF;
END $$;
CREATE FUNCTION pg_temp.act_as(uid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.check(boolean, text), pg_temp.refused(text, text), pg_temp.act_as(uuid) TO authenticated;

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000000f1', 'f1@test.local'), ('00000000-0000-0000-0000-0000000000f2', 'f2@test.local');
INSERT INTO public.profiles (id, email, full_name, sector, stage, country) VALUES
  ('00000000-0000-0000-0000-0000000000f1', 'f1@test.local', 'Amina K.', 'Agtech', 'mvp', 'Kenya')
  ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name, sector = EXCLUDED.sector, stage = EXCLUDED.stage, country = EXCLUDED.country;

-- A new founder row takes the sign-up facts, not a placeholder.
INSERT INTO public.founder_profiles (user_id, full_name) VALUES ('00000000-0000-0000-0000-0000000000f1', 'Founder');
SELECT pg_temp.check((SELECT full_name = 'Amina K.' AND sector = 'Agtech' AND country = 'Kenya' FROM public.founder_profiles WHERE user_id = '00000000-0000-0000-0000-0000000000f1'),
  'new founder row is filled from profiles');

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
UPDATE public.founder_profiles SET sector = 'Fintech' WHERE user_id = auth.uid();
SELECT pg_temp.check((SELECT sector = 'Fintech' FROM public.profiles WHERE id = auth.uid()), 'changing sector in founder_profiles updates profiles');
UPDATE public.profiles SET full_name = 'Amina Kamau' WHERE id = auth.uid();
SELECT pg_temp.check((SELECT full_name = 'Amina Kamau' FROM public.founder_profiles WHERE user_id = auth.uid()), 'changing name in profiles updates founder_profiles');
UPDATE public.profiles SET sector = '' WHERE id = auth.uid();
SELECT pg_temp.check((SELECT sector = 'Fintech' FROM public.founder_profiles WHERE user_id = auth.uid()), 'a blank never wipes the other copy');

-- Download my data
SELECT pg_temp.check((SELECT (public.export_my_data()->'profile'->>'full_name') = 'Amina Kamau'), 'export has my profile');
SELECT pg_temp.check((SELECT jsonb_array_length(public.export_my_data()->'founder_profiles') = 1), 'export has my founder profile');
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000f2');
SELECT pg_temp.check((SELECT public.export_my_data()->'founder_profiles' IS NULL), 'export never includes someone else''s rows');
SELECT pg_temp.act_as(NULL);
SELECT pg_temp.refused($$SELECT public.export_my_data()$$, 'export needs sign-in');
RESET ROLE;

-- Events
INSERT INTO public.networking_events (title, link, location, is_active, starts_at)
  VALUES ('Test mixer', 'https://example.com/e1', 'Nairobi', true, '2026-12-09T22:30:00Z');
SELECT pg_temp.check((SELECT event_date = DATE '2026-12-10' AND date_time LIKE '%2026%EAT' FROM public.networking_events WHERE link = 'https://example.com/e1'),
  'event day is the Nairobi day of starts_at, with a label');
SELECT pg_temp.refused($$INSERT INTO public.networking_events (title, link, location, is_active, event_date, event_end_date) VALUES ('Bad', 'https://example.com/e2', 'x', true, '2027-01-05', '2027-01-01')$$,
  'an event cannot end before it starts');
SELECT pg_temp.refused($$INSERT INTO public.networking_events (title, link, location, is_active, date_time) VALUES ('Undated', 'https://example.com/e3', 'x', true, 'sometime soon')$$,
  'a listed event needs a real date');

-- Retention
INSERT INTO public.agent0_sessions (id, user_id, created_at) VALUES
  ('00000000-0000-0000-0000-00000000a0a0', NULL, now() - interval '31 days'),
  ('00000000-0000-0000-0000-00000000a0a1', NULL, now() - interval '2 days');
INSERT INTO public.page_visits (path, created_at) VALUES ('/retention-test', now() - interval '13 months'), ('/retention-test', now());
SELECT public.run_data_retention();
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.agent0_sessions WHERE id IN ('00000000-0000-0000-0000-00000000a0a0', '00000000-0000-0000-0000-00000000a0a1')),
  'guest DNA runs older than 30 days are deleted, newer kept');
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.page_visits WHERE path = '/retention-test'), 'page views older than 12 months are deleted');
SET LOCAL ROLE authenticated;
SELECT pg_temp.refused($$SELECT public.run_data_retention()$$, 'members cannot run the retention job');
-- ── Data room welcome: optional email by default, folder events, owners only ──
RESET ROLE;
INSERT INTO public.dataroom_shares (id, user_id, token) VALUES
  ('00000000-0000-0000-0000-00000000d001', '00000000-0000-0000-0000-0000000000f1', 'welcometesttoken0001');
SELECT pg_temp.check((SELECT ask_email FROM public.dataroom_shares WHERE id = '00000000-0000-0000-0000-00000000d001'),
  'new links ask for an optional email by default');
INSERT INTO public.dataroom_views (share_id, event, files_viewed, folder) VALUES
  ('00000000-0000-0000-0000-00000000d001', 'folder_open', '[]', 'Traction & Customers'),
  ('00000000-0000-0000-0000-00000000d001', 'cover_view', '[]', NULL);
SELECT pg_temp.refused($$INSERT INTO public.dataroom_views (share_id, event, files_viewed, folder)
  VALUES ('00000000-0000-0000-0000-00000000d001', 'folder_open', '[]', repeat('x', 121))$$, 'folder names are capped');
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
SELECT pg_temp.check((SELECT count(*) = 2 FROM public.dataroom_views WHERE share_id = '00000000-0000-0000-0000-00000000d001'),
  'the founder sees folder opens and welcome views on their link');
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000f2');
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.dataroom_views WHERE share_id = '00000000-0000-0000-0000-00000000d001'),
  'another founder sees none of it');
RESET ROLE;
ROLLBACK;
\echo 'Data and privacy tests passed'
