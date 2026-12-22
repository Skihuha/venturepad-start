-- Access rules (20261231540000): vault paths, advisor jobs, colleagues' links, web links,
-- error_logs and ending sessions.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;
CREATE FUNCTION pg_temp.refused(q text, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE q; EXCEPTION WHEN insufficient_privilege OR check_violation THEN RAISE NOTICE 'ok  %', name; RETURN; END;
  RAISE EXCEPTION 'FAILED (allowed): %', name;
END $$;
CREATE FUNCTION pg_temp.be(u text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN PERFORM set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', u, true); END $$;
GRANT EXECUTE ON FUNCTION pg_temp.check(boolean, text), pg_temp.refused(text, text), pg_temp.be(text) TO anon, authenticated;

\set a '00000000-0000-0000-0000-0000000ac001'
\set b '00000000-0000-0000-0000-0000000ac002'
\set v '00000000-0000-0000-0000-0000000ac003'
INSERT INTO auth.users (id, email) VALUES (:'a', 'ac-a@test.local'), (:'b', 'ac-b@test.local'), (:'v', 'ac-v@test.local');
DELETE FROM public.user_roles WHERE user_id IN (:'a', :'b', :'v');
INSERT INTO public.user_roles (user_id, role) VALUES (:'a', 'founder'), (:'b', 'founder'), (:'v', 'advisor');

-- ── Vault paths ──
SET LOCAL ROLE authenticated; SELECT pg_temp.be(:'a');
INSERT INTO public.vault_files (id, user_id, filename, storage_path) VALUES ('00000000-0000-0000-0000-0000000ac0f1', :'a', 'deck.pdf', :'a' || '/deck.pdf');
SELECT pg_temp.check(true, 'a file in the founder''s own folder is accepted');
SELECT pg_temp.refused(format('INSERT INTO public.vault_files (user_id, filename, storage_path) VALUES (%L, ''x.pdf'', %L)', :'a', :'b' || '/deck.pdf'), 'a new row cannot point at another founder''s file');
SELECT pg_temp.refused(format('INSERT INTO public.vault_files (user_id, filename, file_url) VALUES (%L, ''x.pdf'', %L)', :'a', :'b' || '/deck.pdf'), 'nor through the old file_url column');
SELECT pg_temp.refused(format('UPDATE public.vault_files SET storage_path = %L WHERE user_id = %L', :'b' || '/deck.pdf', :'a'), 'nor can an existing row be moved');
SELECT pg_temp.refused(format('UPDATE public.vault_files SET storage_path = %L WHERE user_id = %L', :'a' || '/../' || :'b' || '/deck.pdf', :'a'), 'nor with ..');
SELECT pg_temp.refused(format('INSERT INTO public.vault_file_pages (file_id, version, page_no, voice_path) VALUES (''00000000-0000-0000-0000-0000000ac0f1'', 1, 1, %L)', :'b' || '/voice/x'), 'a page recording stays in the founder''s folder');
SELECT pg_temp.refused($q$UPDATE public.vault_files SET external_url = 'java' || chr(9) || 'script:alert(1)' WHERE id = '00000000-0000-0000-0000-0000000ac0f1'$q$, 'a script is not a web link');
UPDATE public.vault_files SET external_url = 'https://example.org/x' WHERE id = '00000000-0000-0000-0000-0000000ac0f1';
SELECT pg_temp.check((SELECT external_url FROM public.vault_files WHERE id = '00000000-0000-0000-0000-0000000ac0f1') = 'https://example.org/x', 'a web link is kept');
SELECT pg_temp.refused(format('INSERT INTO public.error_logs (user_id, feature, message) VALUES (%L, ''x'', ''y'')', :'a'), 'browsers do not write error_logs');
SELECT pg_temp.refused(format('SELECT public.end_user_sessions(%L)', :'b'), 'nobody ends another person''s sessions');
RESET ROLE;

-- ── Advisor jobs ──
INSERT INTO public.advisor_profiles (id, user_id, full_name) VALUES ('00000000-0000-0000-0000-0000000ac0a1', :'v', 'AC Advisor')
  ON CONFLICT (user_id) DO UPDATE SET id = EXCLUDED.id;
INSERT INTO public.advisor_requests (id, user_id, advisor_id, service_type, status, payment_status)
  VALUES ('00000000-0000-0000-0000-0000000ac0b1', :'a', '00000000-0000-0000-0000-0000000ac0a1', 'deck_review', 'in_progress', 'held');
SET LOCAL ROLE authenticated; SELECT pg_temp.be(:'v');
SELECT pg_temp.refused($q$UPDATE public.advisor_requests SET payment_status = 'released' WHERE id = '00000000-0000-0000-0000-0000000ac0b1'$q$, 'an advisor cannot release their own payment');
INSERT INTO public.advisor_messages (request_id, sender_id, sender_role, content) VALUES ('00000000-0000-0000-0000-0000000ac0b1', :'v', 'founder', 'hello');
SELECT pg_temp.check((SELECT sender_role = 'advisor' AND sender_id = :'v' FROM public.advisor_messages WHERE request_id = '00000000-0000-0000-0000-0000000ac0b1'), 'a message carries its real sender');
INSERT INTO public.advisor_deliverables (id, request_id, title, status) VALUES ('00000000-0000-0000-0000-0000000ac0d1', '00000000-0000-0000-0000-0000000ac0b1', 'Deck', 'accepted');
SELECT pg_temp.check((SELECT status = 'submitted' FROM public.advisor_deliverables WHERE id = '00000000-0000-0000-0000-0000000ac0d1'), 'work arrives as submitted, never accepted');
SELECT pg_temp.refused($q$UPDATE public.advisor_deliverables SET status = 'accepted' WHERE id = '00000000-0000-0000-0000-0000000ac0d1'$q$, 'the advisor cannot accept their own work');
SELECT pg_temp.be(:'a');
SELECT pg_temp.refused($q$UPDATE public.advisor_requests SET payment_status = 'released' WHERE id = '00000000-0000-0000-0000-0000000ac0b1'$q$, 'a founder cannot set payment status by hand');
UPDATE public.advisor_deliverables SET status = 'accepted', title = 'Changed' WHERE id = '00000000-0000-0000-0000-0000000ac0d1';
SELECT pg_temp.check((SELECT status = 'accepted' AND title = 'Deck' FROM public.advisor_deliverables WHERE id = '00000000-0000-0000-0000-0000000ac0d1'), 'the founder accepts the work but cannot rewrite it');
RESET ROLE;

-- ── Colleagues' links ──
INSERT INTO public.dataroom_shares (id, user_id, file_id, token, password_hash) VALUES ('00000000-0000-0000-0000-0000000ac0c1', :'a', '00000000-0000-0000-0000-0000000ac0f1', 'ac-parent-token', 'first-pass');
INSERT INTO public.dataroom_shares (id, user_id, file_id, token, parent_share_id) VALUES ('00000000-0000-0000-0000-0000000ac0c2', :'a', '00000000-0000-0000-0000-0000000ac0f1', 'ac-child-token', '00000000-0000-0000-0000-0000000ac0c1');
CREATE FUNCTION pg_temp.same() RETURNS boolean LANGUAGE sql AS $$ SELECT c.password_hash = p.password_hash AND c.expires_at IS NOT DISTINCT FROM p.expires_at
  FROM public.dataroom_shares c JOIN public.dataroom_shares p ON p.id = c.parent_share_id WHERE c.token = 'ac-child-token' $$;
SELECT pg_temp.check(pg_temp.same(), 'a colleague''s link has the same password');
UPDATE public.dataroom_shares SET password_hash = 'second-pass', expires_at = now() + interval '1 day' WHERE token = 'ac-parent-token';
SELECT pg_temp.check(pg_temp.same() AND (SELECT password_hash = extensions.crypt('second-pass', password_hash) FROM public.dataroom_shares WHERE token = 'ac-child-token'),
  'a new password and end date reach colleagues'' links');
UPDATE public.dataroom_shares SET password_hash = NULL WHERE token = 'ac-parent-token';
SELECT pg_temp.check((SELECT password_hash IS NULL FROM public.dataroom_shares WHERE token = 'ac-child-token'), 'so does taking the password off');

-- ── Settings ──
SELECT pg_temp.check(NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'render-keepalive'), 'the closed Python API is no longer pinged');
ROLLBACK;
