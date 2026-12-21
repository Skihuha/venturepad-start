-- Investor marks (saved, pipeline, not a fit: private to the investor) and signals since a
-- company's last round (programme picks, new funds of its investors).
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;
-- Looks a row up as the database owner: the tables behind the Market are closed to
-- signed-in users (20261231500000_data_access.sql), and tests still need ids.
CREATE FUNCTION pg_temp.lookup(_t text, _col text, _where text, _val text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER AS $lk$
DECLARE r text; BEGIN EXECUTE format('SELECT %I::text FROM public.%I WHERE %I = $1 LIMIT 1', _col, _t, _where) INTO r USING _val; RETURN r; END $lk$;
GRANT EXECUTE ON FUNCTION pg_temp.lookup(text, text, text, text) TO anon, authenticated;

CREATE FUNCTION pg_temp.as_user(_u text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', _u, 'role', 'authenticated')::text, true), set_config('request.jwt.claim.sub', _u, true) $$;

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000024e1', 'im-a@test.local'), ('00000000-0000-0000-0000-0000000024e2', 'im-b@test.local'),
  ('00000000-0000-0000-0000-0000000024e3', 'im-founder@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000024e1', 'investor'), ('00000000-0000-0000-0000-0000000024e2', 'investor'),
  ('00000000-0000-0000-0000-0000000024e3', 'founder') ON CONFLICT DO NOTHING;
INSERT INTO public.companies (slug, name, hq_country) VALUES ('im-co', 'IM Co', 'KE'), ('im-quiet', 'IM Quiet', 'KE');
INSERT INTO public.deals (company_id, stage, amount_usd, date_announced, status, source_url, scope)
SELECT id, 'Seed', 2000000, current_date - 500, 'published', 'https://im.test/' || slug, 'startup' FROM public.companies WHERE slug IN ('im-co', 'im-quiet');
INSERT INTO public.investors (slug, name, investor_type) VALUES ('im-fund', 'IM Fund', 'vc');
INSERT INTO public.deal_investors (deal_id, investor_id, role) SELECT d.id, i.id, 'lead' FROM public.deals d, public.investors i WHERE d.source_url = 'https://im.test/im-co' AND i.slug = 'im-fund';
INSERT INTO public.fund_news (investor_id, title, amount_usd, url, announced_on) SELECT id, 'IM Fund II', 40000000, 'https://im.test/fund2', current_date - 30 FROM public.investors WHERE slug = 'im-fund';
INSERT INTO public.fund_news (investor_id, title, amount_usd, url, announced_on) SELECT id, 'IM Fund I', 10000000, 'https://im.test/fund1', current_date - 900 FROM public.investors WHERE slug = 'im-fund';
SELECT public.cohort_ingest('https://im.test/cohort', 'im.test', jsonb_build_object('programme', 'IM Lab', 'kind', 'accelerator', 'date', (current_date - 20)::text,
  'companies', jsonb_build_array(jsonb_build_object('name', 'IM Co'))));

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000024e1');
SELECT pg_temp.check(public.company_mark_set('im-co', 'saved', ' first look ') = 'saved', 'save a company');
SELECT pg_temp.check(public.company_mark_set('im-co', 'pipeline') = 'pipeline', 'move it to the pipeline');
SELECT pg_temp.check((SELECT mark || '|' || note FROM public.investor_company_marks WHERE company_id = pg_temp.lookup('companies', 'id', 'slug', 'im-co')::uuid) = 'pipeline|first look', 'the note is kept');
SELECT public.company_mark_set('im-quiet', 'not_fit');
SELECT pg_temp.check((SELECT string_agg(x->>'slug' || ':' || (x->>'mark'), ',' ORDER BY x->>'slug') FROM jsonb_array_elements(public.my_company_marks()) x) = 'im-co:pipeline,im-quiet:not_fit', 'my marks');
SELECT pg_temp.check(public.my_company_marks()->0->'last_round'->>'stage' = 'Seed', 'marks carry the latest round');
DO $$ BEGIN PERFORM public.company_mark_set('im-co', 'love'); RAISE EXCEPTION 'FAILED: odd mark';
EXCEPTION WHEN invalid_parameter_value THEN RAISE NOTICE 'ok  marks are one of three'; END $$;
DO $$ BEGIN INSERT INTO public.investor_company_marks (user_id, company_id, mark) VALUES (auth.uid(), pg_temp.lookup('companies', 'id', 'slug', 'im-co')::uuid, 'saved'); RAISE EXCEPTION 'FAILED: direct write';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  marks are written through the function'; END $$;

SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000024e2');
SELECT pg_temp.check(jsonb_array_length(public.my_company_marks()) = 0 AND (SELECT count(*) FROM public.investor_company_marks) = 0, 'marks are private');
SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000024e1');
SELECT public.company_mark_set('im-quiet', 'none');
SELECT pg_temp.check(jsonb_array_length(public.my_company_marks()) = 1, 'remove a mark');

SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000024e3');
DO $$ BEGIN PERFORM public.company_mark_set('im-co', 'saved'); RAISE EXCEPTION 'FAILED: a founder marked';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  marks are for investors'; END $$;

SELECT pg_temp.as_user('00000000-0000-0000-0000-0000000024e1');
SELECT set_config('test.s', public.company_signals(ARRAY['im-co', 'im-quiet'])::text, true);
SELECT pg_temp.check((SELECT string_agg(x->>'kind', ',' ORDER BY x->>'date' DESC) FROM jsonb_array_elements(current_setting('test.s')::jsonb->'im-co') x) = 'programme,investor_fund',
  'signals since the last round: programme, then the backer''s new fund');
SELECT pg_temp.check(current_setting('test.s') NOT LIKE '%im.test/fund1%', 'a fund from before the round is not a signal');
SELECT pg_temp.check(current_setting('test.s')::jsonb->'im-quiet' = '[]'::jsonb, 'nothing since: empty');
RESET ROLE;
ROLLBACK;
