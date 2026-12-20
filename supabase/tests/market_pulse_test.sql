-- Market › Pulse: the data fill (re-reads first for rounds missing stage or instrument,
-- investor types from the model, sure answers only) and the dashboard's numbers.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;

SELECT pg_temp.check(public.pulse_instrument_group('Equity') = 'Equity' AND public.pulse_instrument_group('SAFE') = 'SAFE or note'
  AND public.pulse_instrument_group('Venture debt') = 'Debt' AND public.pulse_instrument_group(NULL) = 'Not stated'
  AND public.pulse_instrument_group('Grant') = 'Grant', 'instruments group into equity, SAFE or note, debt, grant');
SELECT pg_temp.check(public.pulse_size_band(500000) = 'Under $1M' AND public.pulse_size_band(1000000) = '$1M–5M'
  AND public.pulse_size_band(25000000) = 'Over $20M' AND public.pulse_size_band(NULL) = 'Undisclosed', 'size bands');

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000015b1', 'pl-investor@test.local'), ('00000000-0000-0000-0000-0000000015b2', 'pl-norole@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000015b1', 'investor') ON CONFLICT DO NOTHING;
DELETE FROM public.user_roles WHERE user_id = '00000000-0000-0000-0000-0000000015b2';

-- Rounds in the last months (a filter on the test country keeps other rows out).
INSERT INTO public.companies (slug, name, hq_country, sectors) VALUES
  ('pl-pay', 'PL Pay', 'SC', ARRAY['Fintech']), ('pl-farm', 'PL Farm', 'SC', ARRAY['Agritech']), ('pl-sold', 'PL Sold', 'SC', ARRAY['Fintech']);
INSERT INTO public.investors (slug, name, hq_country, investor_type) VALUES ('pl-local', 'PL Local Capital', 'KE', 'vc'), ('pl-far', 'PL Far Ventures', 'US', 'unknown'),
  ('pl-who', 'PL Mystery Partners', NULL, 'unknown');
INSERT INTO public.deals (company_id, stage, amount_usd, date_announced, status, source_url, instrument, scope)
SELECT c.id, v.stage, v.amt, current_date - v.ago, 'published', 'https://pl.test/' || v.slug || v.n, v.instr, v.scope
  FROM (VALUES ('pl-pay', 1, 'Seed', 2000000, 400, 'Equity', 'startup'), ('pl-pay', 2, 'Series A', 9000000, 20, 'Equity', 'startup'),
               ('pl-farm', 1, NULL, 300000, 10, NULL, 'startup'), ('pl-farm', 2, 'Seed', NULL, 120, 'Venture debt', 'startup'),
               ('pl-sold', 1, 'Acquisition', 40000000, 30, NULL, 'exit')) v(slug, n, stage, amt, ago, instr, scope)
  JOIN public.companies c ON c.slug = v.slug;
INSERT INTO public.deal_investors (deal_id, investor_id, role, quote)
SELECT d.id, i.id, 'lead', 'PL Far Ventures, a Silicon Valley venture firm, led the round' FROM public.deals d, public.investors i WHERE d.source_url = 'https://pl.test/pl-pay2' AND i.slug = 'pl-far';
INSERT INTO public.deal_investors (deal_id, investor_id, role)
SELECT d.id, i.id, 'lead' FROM public.deals d, public.investors i WHERE d.source_url = 'https://pl.test/pl-farm1' AND i.slug = 'pl-local';
INSERT INTO public.deal_investors (deal_id, investor_id, role)
SELECT d.id, i.id, 'participant' FROM public.deals d, public.investors i WHERE d.source_url = 'https://pl.test/pl-farm1' AND i.slug = 'pl-who';
INSERT INTO public.deal_sources (deal_id, url, site, extractor) SELECT id, source_url, 'pl.test', CASE WHEN source_url LIKE '%pay2' THEN 'v2' ELSE 'v1' END
  FROM public.deals WHERE source_url LIKE 'https://pl.test/%';

-- Re-reads: the recent round with no stage comes before older complete ones.
SELECT pg_temp.check(EXISTS (SELECT 1 FROM public.deal_v2_reread_next(40) r WHERE r.url = 'https://pl.test/pl-farm1'), 'rounds missing stage or instrument are re-read first');
SELECT pg_temp.check((SELECT reread_at IS NOT NULL FROM public.deal_sources WHERE url = 'https://pl.test/pl-farm1'), 'each article is taken once');

-- Investor types: unknown investors go to the model; only sure answers are kept (others set aside here).
UPDATE public.investors SET type_checked_at = now() WHERE slug NOT LIKE 'pl-%';
SELECT pg_temp.check(public.investor_type_next(40) @> jsonb_build_array(jsonb_build_object('name', 'PL Far Ventures')), 'unknown investors in rounds go to the model');
SELECT pg_temp.check((SELECT x->>'words' FROM jsonb_array_elements(public.investor_type_next(40)) x WHERE x->>'name' = 'PL Far Ventures') LIKE '%venture firm%', 'with the article''s words about them');
SELECT pg_temp.check(public.investor_type_apply(jsonb_build_array(
    jsonb_build_object('id', (SELECT id FROM public.investors WHERE slug = 'pl-far'), 'type', 'vc', 'sure', true),
    jsonb_build_object('id', (SELECT id FROM public.investors WHERE slug = 'pl-who'), 'type', 'pe', 'sure', false),
    jsonb_build_object('id', (SELECT id FROM public.investors WHERE slug = 'pl-local'), 'type', 'bank', 'sure', true),
    jsonb_build_object('id', '00000000-0000-0000-0000-000000000000', 'type', 'vc', 'sure', true)),
  ARRAY[(SELECT id FROM public.investors WHERE slug = 'pl-far'), (SELECT id FROM public.investors WHERE slug = 'pl-who')]) = '{"typed":1,"based":0,"tried":2}'::jsonb,
  'a sure answer is applied; unsure, outside the batch or already typed are not');
SELECT pg_temp.check((SELECT investor_type = 'vc' AND investor_type_source = 'ai' FROM public.investors WHERE slug = 'pl-far')
  AND (SELECT investor_type = 'unknown' AND type_checked_at IS NOT NULL FROM public.investors WHERE slug = 'pl-who')
  AND (SELECT investor_type = 'vc' FROM public.investors WHERE slug = 'pl-local'), 'types stored with their source; an unsure one stays unknown and is not asked again');
SELECT pg_temp.check(NOT (public.investor_type_next(40) @> jsonb_build_array(jsonb_build_object('name', 'PL Mystery Partners'))), 'tried investors leave the list');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000015b1","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000015b1', true);
SELECT set_config('test.p', public.market_pulse('{"country":"SC","from":"2000-01-01","exits":"only","sort":"amount"}'::jsonb)::text, true);
SELECT pg_temp.check(NOT ((current_setting('test.p')::jsonb->'filters') ?| ARRAY['from', 'exits', 'sort']) AND current_setting('test.p')::jsonb->'filters'->>'country' = 'SC',
  'Pulse keeps the shared filters and ignores dates, exits and sort');
SELECT pg_temp.check(jsonb_array_length(current_setting('test.p')::jsonb->'months') = 24 AND jsonb_array_length(current_setting('test.p')::jsonb->'quarters') = 8, '24 months and 8 quarters');
SELECT pg_temp.check((SELECT sum((m->>'rounds')::int) = 4 AND sum((m->>'exits')::int) = 1 AND sum((m->>'usd')::numeric) = 11300000 FROM jsonb_array_elements(current_setting('test.p')::jsonb->'months') m),
  'months count startup rounds and dollars; exits on their own row');
SELECT pg_temp.check((current_setting('test.p')::jsonb#>>'{tiles,now,rounds}')::int = 2 AND (current_setting('test.p')::jsonb#>>'{tiles,before,rounds}')::int = 1
  AND (current_setting('test.p')::jsonb#>>'{tiles,now,first_time}')::int = 0, 'tiles: last 90 days against the 90 before; a second round is not a first-time raiser');
SELECT pg_temp.check((SELECT sum(coalesce((q->'stage'->>'Not stated')::int, 0)) = 1 AND sum(coalesce((q->'instrument'->>'Debt')::int, 0)) = 1
  AND sum((q->>'debt_usd')::numeric) = 0 AND sum((q->>'equity_usd')::numeric) = 11000000
  AND sum(coalesce((q->'lead'->>'Foreign lead')::int, 0)) = 1 AND sum(coalesce((q->'lead'->>'African lead')::int, 0)) = 1
  AND sum(coalesce((q->'size'->>'Undisclosed')::int, 0)) = 1 FROM jsonb_array_elements(current_setting('test.p')::jsonb->'quarters') q),
  'quarters split by stage (with Not stated), instrument, lead base, size; equity and debt dollars');
SELECT pg_temp.check(current_setting('test.p')::jsonb->'countries'->0->>'country' = 'SC' AND jsonb_array_length(current_setting('test.p')::jsonb->'countries'->0->'quarters') = 8,
  'countries with quarterly sparklines');
SELECT pg_temp.check(current_setting('test.p')::jsonb->'largest'->0->>'company' = 'PL Pay' AND jsonb_array_length(current_setting('test.p')::jsonb->'exits') = 1
  AND (current_setting('test.p')::jsonb#>>'{fill,rounds}')::int = 4 AND (current_setting('test.p')::jsonb#>>'{fill,read_v2}')::int = 1,
  'the month''s largest rounds, exits apart, and how complete the fields are');
SELECT pg_temp.check((SELECT count(*) = 2 FROM jsonb_array_elements(public.market_pulse('{"country":"SC","stage":"Seed"}'::jsonb)->'months') m, LATERAL (SELECT (m->>'rounds')::int n) x WHERE n > 0)
  OR (SELECT sum((m->>'rounds')::int) = 2 FROM jsonb_array_elements(public.market_pulse('{"country":"SC","stage":"Seed"}'::jsonb)->'months') m), 'a stage filter narrows the whole dashboard');
SELECT pg_temp.check(public.market_fill_status() ? 'investor_typed', 'fill status for the dashboard and admin');
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000015b2","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000015b2', true);
DO $$ BEGIN
  BEGIN PERFORM public.market_pulse('{}'::jsonb); RAISE EXCEPTION 'FAILED: pulse without a role';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  Pulse needs an account with a role'; END;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
  BEGIN PERFORM public.market_pulse('{}'::jsonb); RAISE EXCEPTION 'FAILED: anon pulse';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  anon can''t call Pulse'; END;
END $$;
RESET ROLE;
ROLLBACK;
