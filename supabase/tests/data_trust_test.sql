-- Trust: anyone signed in reports an error (20 a day); admins resolve; a fixed report is
-- logged publicly on the profile; only the fund that claimed itself confirms its rounds,
-- and the browser can't set that flag.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;
-- Looks a row up as the database owner: the tables behind the Market are closed to
-- signed-in users (20261231500000_data_access.sql), and tests still need ids.
CREATE FUNCTION pg_temp.lookup(_t text, _col text, _where text, _val text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER AS $lk$
DECLARE r text; BEGIN EXECUTE format('SELECT %I::text FROM public.%I WHERE %I = $1 LIMIT 1', _col, _t, _where) INTO r USING _val; RETURN r; END $lk$;
GRANT EXECUTE ON FUNCTION pg_temp.lookup(text, text, text, text) TO anon, authenticated;


INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000010c1', 'tr-founder@test.local'),
  ('00000000-0000-0000-0000-0000000010c2', 'tr-admin@test.local'), ('00000000-0000-0000-0000-0000000010c3', 'tr-fund@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000010c1', 'founder'), ('00000000-0000-0000-0000-0000000010c2', 'admin'),
  ('00000000-0000-0000-0000-0000000010c3', 'investor') ON CONFLICT DO NOTHING;
INSERT INTO public.investors (slug, name, claimed_by) VALUES ('tr-fund', 'Trust Test Fund', '00000000-0000-0000-0000-0000000010c3'), ('tr-other', 'Trust Other Fund', NULL);
INSERT INTO public.companies (slug, name) VALUES ('tr-co', 'Trust Co');
INSERT INTO public.deals (company_id, stage, date_announced, status, source_url)
  VALUES (pg_temp.lookup('companies', 'id', 'slug', 'tr-co')::uuid, 'Seed', '2024-02-01', 'published', 'https://t.test/1');
INSERT INTO public.deal_investors (deal_id, investor_id, role)
SELECT d.id, i.id, 'participant' FROM public.deals d, public.investors i WHERE d.source_url = 'https://t.test/1' AND i.slug IN ('tr-fund', 'tr-other');
SELECT set_config('test.deal', pg_temp.lookup('deals', 'id', 'source_url', 'https://t.test/1'), true);
SELECT set_config('test.fund', pg_temp.lookup('investors', 'id', 'slug', 'tr-fund'), true);
SELECT set_config('test.other', pg_temp.lookup('investors', 'id', 'slug', 'tr-other'), true);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000010c1","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000010c1', true);
SELECT set_config('test.report', public.report_data_error('deal', current_setting('test.deal'), 'The amount was $2M, not $20M', 'amount', 'https://fund.test/news')::text, true);
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.data_error_reports), 'a founder reports an error and sees their own report');
DO $$ BEGIN
  BEGIN PERFORM public.report_data_error('deal', current_setting('test.deal'), 'bad link', NULL, 'javascript:alert(1)'); RAISE EXCEPTION 'FAILED: a non-web source was saved';
  EXCEPTION WHEN check_violation THEN RAISE NOTICE 'ok  sources must be web links'; END;
  BEGIN PERFORM public.admin_resolve_error(current_setting('test.report')::uuid, 'fixed', 'x'); RAISE EXCEPTION 'FAILED: a founder resolved a report';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  only admins resolve'; END;
  BEGIN UPDATE public.deal_investors SET confirmed_by_fund = true WHERE deal_id = current_setting('test.deal')::uuid;
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.fund_confirm_round(current_setting('test.deal')::uuid, current_setting('test.fund')::uuid, true); RAISE EXCEPTION 'FAILED: a founder confirmed a fund''s round';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  only the fund confirms'; END;
END $$;
SELECT pg_temp.check((SELECT count(*) FROM generate_series(1, 19) g, LATERAL public.report_data_error('company', 'tr-co', 'Report number ' || g)) = 19, 'twenty reports a day');
DO $$ BEGIN
  BEGIN PERFORM public.report_data_error('company', 'tr-co', 'one too many'); RAISE EXCEPTION 'FAILED: 21st report accepted';
  EXCEPTION WHEN raise_exception THEN RAISE NOTICE 'ok  the 21st is refused'; END;
END $$;

SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000010c2","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000010c2', true);
SELECT pg_temp.check(jsonb_array_length(public.admin_error_reports('open')) = 20
  AND public.admin_error_reports('open')->0->>'subject_name' LIKE 'Trust Co · Seed%', 'the admin queue names what each report is about');
SELECT public.admin_resolve_error(current_setting('test.report')::uuid, 'fixed', 'Amount corrected to $2M from the fund''s own announcement');

SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000010c1","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000010c1', true);
SELECT pg_temp.check(public.data_corrections_for('company', pg_temp.lookup('companies', 'id', 'slug', 'tr-co'))->0->>'note' LIKE 'Amount corrected%',
  'a fixed report is logged on the company''s page');

SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000010c3","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000010c3', true);
SELECT public.fund_confirm_round(current_setting('test.deal')::uuid, current_setting('test.fund')::uuid, true);
DO $$ BEGIN
  BEGIN PERFORM public.fund_confirm_round(current_setting('test.deal')::uuid, current_setting('test.other')::uuid, true); RAISE EXCEPTION 'FAILED: confirmed for another fund';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  a fund confirms only its own rounds'; END;
END $$;
RESET ROLE;
SELECT pg_temp.check((SELECT NOT confirmed_by_fund FROM public.deal_investors WHERE deal_id = current_setting('test.deal')::uuid AND investor_id = current_setting('test.other')::uuid),
  'the browser could not set the confirmation');
SELECT pg_temp.check((SELECT confirmed_by_fund AND confirmed_at IS NOT NULL FROM public.deal_investors WHERE deal_id = current_setting('test.deal')::uuid AND investor_id = current_setting('test.fund')::uuid),
  'the claimed fund confirmed its round');
ROLLBACK;
