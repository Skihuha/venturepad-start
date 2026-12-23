-- MyGee: tables are read-own-only for users, never writable from the browser;
-- account state covers every billing situation; MyGee uses only MyGee allowances.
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
GRANT EXECUTE ON FUNCTION pg_temp.refused(text, text), pg_temp.act_as(uuid) TO authenticated;

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-00000000ee01', 'gee-a@test.local'),
  ('00000000-0000-0000-0000-00000000ee02', 'gee-b@test.local');
-- new users get the welcome pass from a trigger; start each from a known state
DELETE FROM public.billing_passes WHERE user_id IN ('00000000-0000-0000-0000-00000000ee01', '00000000-0000-0000-0000-00000000ee02');
UPDATE public.user_credits SET balance = 500 WHERE user_id = '00000000-0000-0000-0000-00000000ee01';

-- ── account state ────────────────────────────────────────────────────────────
SELECT pg_temp.check((public.gee_account_state('00000000-0000-0000-0000-00000000ee01') ->> 'has_any_pass')::boolean = false, 'no package at all');
SELECT pg_temp.check(public.gee_account_state('00000000-0000-0000-0000-00000000ee01') -> 'gee_pass' = 'null'::jsonb, 'no MyGee pass');
-- free uses: every founder gets some before a package is needed
SELECT pg_temp.check((public.gee_account_state('00000000-0000-0000-0000-00000000ee02') -> 'free' ->> 'remaining')::int = 10, '10 free uses by default');
SELECT pg_temp.check((public.gee_take('00000000-0000-0000-0000-00000000ee02', 'gee_answer') ->> 'free')::boolean, 'a free use is taken without a package');
SELECT pg_temp.check((public.gee_account_state('00000000-0000-0000-0000-00000000ee02') -> 'free' ->> 'remaining')::int = 9, 'free use counted');
SELECT public.gee_refund('00000000-0000-0000-0000-00000000ee02', 'gee_answer', 'test');
SELECT pg_temp.check((public.gee_account_state('00000000-0000-0000-0000-00000000ee02') -> 'free' ->> 'remaining')::int = 10, 'a failed AI call gives the free use back');
UPDATE public.gee_free_uses SET used = 9 WHERE user_id = '00000000-0000-0000-0000-00000000ee02';
SELECT pg_temp.check((public.gee_take('00000000-0000-0000-0000-00000000ee02', 'gee_analyse') ->> 'ok')::boolean, 'last free use');
SELECT pg_temp.check((public.gee_take('00000000-0000-0000-0000-00000000ee02', 'gee_answer') ->> 'ok')::boolean = false, 'no more free uses');
SELECT pg_temp.check((SELECT used = 10 FROM public.gee_free_uses WHERE user_id = '00000000-0000-0000-0000-00000000ee02'), 'free uses never go past the allowance');
INSERT INTO public.gee_free_uses (user_id, used) VALUES ('00000000-0000-0000-0000-00000000ee01', 10);
SELECT pg_temp.check((public.gee_take('00000000-0000-0000-0000-00000000ee01', 'gee_answer') ->> 'ok')::boolean = false, 'no MyGee use without a MyGee package once free uses are spent, even with old credits');
SELECT pg_temp.check((SELECT balance = 500 FROM public.user_credits WHERE user_id = '00000000-0000-0000-0000-00000000ee01'), 'old credits are never spent on MyGee');

-- an active package without MyGee
INSERT INTO public.billing_passes (user_id, product_id, ends_at, allowances) VALUES ('00000000-0000-0000-0000-00000000ee01', 'day', now() + interval '1 day', '{"deck":2}');
SELECT pg_temp.check((public.gee_account_state('00000000-0000-0000-0000-00000000ee01') ->> 'has_active_pass')::boolean AND public.gee_account_state('00000000-0000-0000-0000-00000000ee01') -> 'gee_pass' = 'null'::jsonb, 'active package without MyGee');

-- an active MyGee package with 2 uses
INSERT INTO public.billing_passes (id, user_id, product_id, ends_at, allowances) VALUES ('00000000-0000-0000-0000-00000000eb01', '00000000-0000-0000-0000-00000000ee01', 'month', now() + interval '20 days', '{"gee":2}');
SELECT pg_temp.check((public.gee_account_state('00000000-0000-0000-0000-00000000ee01') -> 'gee_pass' ->> 'remaining')::int = 2, 'MyGee package with 2 uses');
SELECT pg_temp.check((public.gee_take('00000000-0000-0000-0000-00000000ee01', 'gee_answer') ->> 'ok')::boolean, 'first use');
SELECT pg_temp.check((public.gee_take('00000000-0000-0000-0000-00000000ee01', 'gee_analyse') ->> 'ok')::boolean, 'second use');
SELECT pg_temp.check((public.gee_take('00000000-0000-0000-0000-00000000ee01', 'gee_answer') ->> 'ok')::boolean = false, 'third use refused');
SELECT pg_temp.check((public.gee_account_state('00000000-0000-0000-0000-00000000ee01') -> 'gee_pass' ->> 'remaining')::int = 0, 'allowance used up is reported');
SELECT pg_temp.check((SELECT count(*) = 2 FROM public.billing_usage WHERE user_id = '00000000-0000-0000-0000-00000000ee01' AND unit = 'gee'), 'each use is recorded');
SELECT public.gee_refund('00000000-0000-0000-0000-00000000ee01', 'gee_analyse', 'test');
SELECT pg_temp.check((public.gee_account_state('00000000-0000-0000-0000-00000000ee01') -> 'gee_pass' ->> 'remaining')::int = 1, 'a failed AI call gives the use back');
DO $$ BEGIN
  PERFORM public.gee_take('00000000-0000-0000-0000-00000000ee01', 'deck_doctor');
  RAISE EXCEPTION 'FAILED: gee_take accepted a non-Gee feature';
EXCEPTION WHEN raise_exception THEN
  IF SQLERRM LIKE 'FAILED%' THEN RAISE; END IF; RAISE NOTICE 'ok  gee_take only takes MyGee features';
END $$;

-- expired, refunded, suspended
UPDATE public.billing_passes SET ends_at = now() - interval '1 minute' WHERE id = '00000000-0000-0000-0000-00000000eb01';
SELECT pg_temp.check(public.gee_account_state('00000000-0000-0000-0000-00000000ee01') -> 'gee_pass' = 'null'::jsonb
  AND public.gee_account_state('00000000-0000-0000-0000-00000000ee01') ->> 'last_gee_pass_ended_at' IS NOT NULL, 'an ended MyGee package is reported as ended');
UPDATE auth.users SET banned_until = now() + interval '100 years' WHERE id = '00000000-0000-0000-0000-00000000ee02';
SELECT pg_temp.check((public.gee_account_state('00000000-0000-0000-0000-00000000ee02') ->> 'suspended')::boolean, 'a banned account is suspended');
SELECT pg_temp.check((public.gee_account_state('00000000-0000-0000-0000-0000000000ff') ->> 'exists')::boolean = false, 'unknown user');

-- ── team seat: codes are stored only as hashes and never readable from the browser
INSERT INTO public.gee_team (owner_id, code_hash) VALUES ('00000000-0000-0000-0000-00000000ee01', 'hash-1');
DO $$ BEGIN
  INSERT INTO public.gee_team (owner_id, member_id, code_hash) VALUES ('00000000-0000-0000-0000-00000000ee01', '00000000-0000-0000-0000-00000000ee01', 'hash-2');
  RAISE EXCEPTION 'FAILED: an owner joined their own team';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok  nobody joins their own team'; END $$;

-- ── rows: users read their own, write nothing ────────────────────────────────
INSERT INTO public.gee_applications (id, user_id, name) VALUES
  ('00000000-0000-0000-0000-00000000ea01', '00000000-0000-0000-0000-00000000ee01', 'A grant'),
  ('00000000-0000-0000-0000-00000000ea02', '00000000-0000-0000-0000-00000000ee02', 'B grant');
INSERT INTO public.gee_memory (user_id, question, answer, category, facts_hash) VALUES
  ('00000000-0000-0000-0000-00000000ee02', 'What problem?', 'B secret answer', 'problem', 'x');
DO $$ BEGIN
  INSERT INTO public.gee_applications (user_id, name, status, submitted_at) VALUES ('00000000-0000-0000-0000-00000000ee01', 'x', 'submitted', now());
  RAISE EXCEPTION 'FAILED: submitted_at without the founder confirming';
EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok  submission must be founder-confirmed'; END $$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000ee01","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000ee01', true);
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.gee_applications), 'a founder sees only their own applications');
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.gee_memory), 'a founder cannot read another founder''s saved answers');
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.gee_team), 'a founder sees their own team invites');
DO $$ BEGIN
  BEGIN INSERT INTO public.gee_applications (user_id, name) VALUES ('00000000-0000-0000-0000-00000000ee01', 'x'); RAISE EXCEPTION 'FAILED: browser insert';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  the browser cannot create applications'; END;
  BEGIN UPDATE public.gee_applications SET status = 'successful' WHERE true; RAISE EXCEPTION 'FAILED: browser update';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  the browser cannot change application status'; END;
  BEGIN INSERT INTO public.gee_facts (user_id, key, value_text, source, verification) VALUES ('00000000-0000-0000-0000-00000000ee01', 'revenue_monthly', '1', 'founder', 'verified'); RAISE EXCEPTION 'FAILED: browser fact';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  the browser cannot mark facts verified'; END;
  BEGIN UPDATE public.gee_sessions SET revoked_at = NULL WHERE true; RAISE EXCEPTION 'FAILED: browser session';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  the browser cannot un-revoke a session'; END;
  BEGIN PERFORM public.gee_take('00000000-0000-0000-0000-00000000ee01', 'gee_answer'); RAISE EXCEPTION 'FAILED: user called gee_take';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  users cannot call gee_take'; END;
  BEGIN PERFORM public.gee_account_state('00000000-0000-0000-0000-00000000ee02'); RAISE EXCEPTION 'FAILED: user called gee_account_state';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  users cannot read account state of others'; END;
  BEGIN PERFORM * FROM public.gee_search_pages('00000000-0000-0000-0000-00000000ee02', 'x', 5); RAISE EXCEPTION 'FAILED: user searched pages';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  users cannot search another founder''s pages'; END;
  BEGIN PERFORM code_hash FROM public.gee_team; RAISE EXCEPTION 'FAILED: team code hash readable';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  team invite codes are not readable from the browser'; END;
  BEGIN INSERT INTO public.gee_team (owner_id, code_hash) VALUES ('00000000-0000-0000-0000-00000000ee01', 'x'); RAISE EXCEPTION 'FAILED: browser team insert';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  the browser cannot make team invites'; END;
  BEGIN PERFORM public.gee_refund('00000000-0000-0000-0000-00000000ee01', 'gee_answer', 'x'); RAISE EXCEPTION 'FAILED: user called gee_refund';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  users cannot call gee_refund'; END;
  BEGIN UPDATE public.gee_free_uses SET used = 0 WHERE true; RAISE EXCEPTION 'FAILED: browser reset free uses';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  the browser cannot reset free uses'; END;
  BEGIN PERFORM * FROM public.gee_idempotency; RAISE EXCEPTION 'FAILED: idempotency readable';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  stored responses are not readable from the browser'; END;
END $$;
RESET ROLE;

SET LOCAL ROLE anon;
DO $$ BEGIN
  BEGIN PERFORM * FROM public.gee_applications; RAISE EXCEPTION 'FAILED: anon read';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  signed-out visitors read nothing'; END;
END $$;
RESET ROLE;

-- ── search stays inside one founder's files ──────────────────────────────────
INSERT INTO public.vault_files (id, user_id, filename, storage_path) VALUES
  ('00000000-0000-0000-0000-00000000ef01', '00000000-0000-0000-0000-00000000ee01', 'a.pdf', '00000000-0000-0000-0000-00000000ee01/a.pdf'),
  ('00000000-0000-0000-0000-00000000ef02', '00000000-0000-0000-0000-00000000ee02', 'b.pdf', '00000000-0000-0000-0000-00000000ee02/b.pdf');
INSERT INTO public.vault_file_pages (file_id, version, page_no, text) VALUES
  ('00000000-0000-0000-0000-00000000ef01', 1, 1, 'Our irrigation pumps serve farmers.'),
  ('00000000-0000-0000-0000-00000000ef02', 1, 1, 'Secret irrigation strategy of founder B.');
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.gee_search_pages('00000000-0000-0000-0000-00000000ee01', 'irrigation', 5)), 'search finds only the founder''s own pages');
SELECT pg_temp.check((SELECT bool_and(file_id = '00000000-0000-0000-0000-00000000ef01') FROM public.gee_search_pages('00000000-0000-0000-0000-00000000ee01', 'irrigation', 5)), 'never another founder''s file');

-- ── reading the founder's own files: server-only writes, own rows only ───────
INSERT INTO public.gee_document_reads (file_id, version, user_id, status, kind, pages, facts) VALUES
  ('00000000-0000-0000-0000-00000000ef01', 1, '00000000-0000-0000-0000-00000000ee01', 'read', 'pitch_deck', 1, 3),
  ('00000000-0000-0000-0000-00000000ef02', 1, '00000000-0000-0000-0000-00000000ee02', 'read', 'pitch_deck', 1, 2);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000ee01","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000ee01', true);
SELECT pg_temp.check((SELECT count(*) = 1 AND bool_and(file_id = '00000000-0000-0000-0000-00000000ef01') FROM public.gee_document_reads), 'a founder sees only which of their own files MyGee read');
DO $$ BEGIN
  BEGIN UPDATE public.gee_document_reads SET facts = 99 WHERE true; RAISE EXCEPTION 'FAILED: browser changed a read record';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  the browser cannot change what MyGee read'; END;
END $$;
RESET ROLE;
DELETE FROM public.vault_files WHERE id = '00000000-0000-0000-0000-00000000ef02';
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.gee_document_reads WHERE file_id = '00000000-0000-0000-0000-00000000ef02'), 'deleting a file deletes the record of reading it');

-- ── billing_unit keeps every earlier mapping ─────────────────────────────────
SELECT pg_temp.check(public.billing_unit('deck_doctor') = 'deck' AND public.billing_unit('simulation') = 'meeting' AND public.billing_unit('investor') = 'investor'
  AND public.billing_unit('agent0') = 'dna' AND public.billing_unit('gee_answer') = 'gee', 'billing units unchanged, MyGee added');
-- The owner decided (Dec 2026): the five founder packages include applications; the gift doesn't (free uses cover it).
SELECT pg_temp.check((SELECT array_agg(id || ':' || (allowances->>'gee') ORDER BY sort, id) @> ARRAY['day:3','deal:5','pitch:10','week:15','month:40'] AND count(*) = 5
  FROM public.billing_products WHERE allowances ? 'gee'), 'only the founder packages include applications with MyGee');

-- ── retention ────────────────────────────────────────────────────────────────
INSERT INTO public.gee_idempotency (user_id, key, route, status, response, created_at)
  SELECT '00000000-0000-0000-0000-00000000ee01', k, 'test', 200, '{}'::jsonb, t
  FROM (VALUES ('old-key-0001', now() - interval '2 days'), ('new-key-0001', now())) v(k, t);
INSERT INTO public.gee_usage (user_id, operation, status, request_id, created_at) VALUES
  ('00000000-0000-0000-0000-00000000ee01', 'answer_generate', 'ok', 'r-old', now() - interval '14 months'),
  ('00000000-0000-0000-0000-00000000ee01', 'answer_generate', 'ok', 'r-new', now());
SELECT public.gee_purge_idempotency();
SELECT pg_temp.check((SELECT array_agg(key ORDER BY key) = ARRAY['new-key-0001'] FROM public.gee_idempotency WHERE user_id = '00000000-0000-0000-0000-00000000ee01' AND key LIKE '%-key-0001'), 'retention drops day-old idempotency records only');
SELECT pg_temp.check((SELECT array_agg(request_id) = ARRAY['r-new'] FROM public.gee_usage WHERE request_id IN ('r-old', 'r-new')), 'retention drops usage older than 13 months only');
SELECT pg_temp.check((SELECT count(*) = 1 FROM cron.job WHERE jobname = 'gee-retention-nightly'), 'retention runs nightly');
-- MyGee's background checks: server writes, founders read their own and only mark them seen/dismissed.
RESET ROLE;
INSERT INTO public.gee_checks (user_id, kind, title, body, link, action_label, dedupe_key) VALUES
  ('00000000-0000-0000-0000-00000000ee01', 'investors', '2 new strong-fit investors', 'Since last week…', '/investor-agent', 'Open Investor Match', 'investors:a:w1'),
  ('00000000-0000-0000-0000-00000000ee02', 'call', 'A call fits', 'Fund X', '/opportunities', 'See the call', 'call:b:d1');
SELECT pg_temp.refused($$INSERT INTO public.gee_checks (user_id, kind, title, body, link, action_label, dedupe_key)
  VALUES ('00000000-0000-0000-0000-00000000ee01', 'call', 't', 'b', '/x', 'a', 'investors:a:w1')$$, 'a check is recorded once per dedupe key');
SELECT pg_temp.refused($$INSERT INTO public.gee_checks (user_id, kind, title, body, link, action_label, dedupe_key)
  VALUES ('00000000-0000-0000-0000-00000000ee01', 'call', 't', 'b', 'https://evil.example', 'a', 'k2')$$, 'check links stay inside the app');
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('00000000-0000-0000-0000-00000000ee01');
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.gee_checks), 'a founder sees only their own checks');
UPDATE public.gee_checks SET seen_at = now(), dismissed_at = now();
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.gee_checks WHERE dismissed_at IS NOT NULL), 'a founder can dismiss their check');
SELECT pg_temp.refused($$UPDATE public.gee_checks SET title = 'changed'$$, 'a founder cannot rewrite a check');
SELECT pg_temp.refused($$INSERT INTO public.gee_checks (user_id, kind, title, body, link, action_label, dedupe_key)
  VALUES ('00000000-0000-0000-0000-00000000ee01', 'call', 't', 'b', '/x', 'a', 'k3')$$, 'a founder cannot add a check');
SELECT pg_temp.refused($$SELECT * FROM public.investor_watch$$, 'the investor watch list is server only');
RESET ROLE;
SELECT pg_temp.check((SELECT dismissed_at IS NULL FROM public.gee_checks WHERE dedupe_key = 'call:b:d1'), 'another founder''s check is untouched');
ROLLBACK;
\echo 'MyGee tests passed'
