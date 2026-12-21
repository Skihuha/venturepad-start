-- Market Explorer: scope (exits labelled, out of scope rejected), duplicates merged, the
-- review queue, recall test, benchmarks counted under each definition, the explorer and
-- its filters, export limits while free, saved searches as alerts, questions for us.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;
-- Looks a row up as the database owner: the tables behind the Market are closed to
-- signed-in users (20261231500000_data_access.sql), and tests still need ids.
CREATE FUNCTION pg_temp.lookup(_t text, _col text, _where text, _val text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER AS $lk$
DECLARE r text; BEGIN EXECUTE format('SELECT %I::text FROM public.%I WHERE %I = $1 LIMIT 1', _col, _t, _where) INTO r USING _val; RETURN r; END $lk$;
GRANT EXECUTE ON FUNCTION pg_temp.lookup(text, text, text, text) TO anon, authenticated;


SELECT pg_temp.check(public.deal_scope_rule('Acquisition', NULL, 'KE') = 'exit' AND public.deal_scope_rule(NULL, 'IPO on the NSE', 'KE') = 'exit'
  AND public.deal_scope_rule('Seed', NULL, 'GB') = 'out_of_scope' AND public.deal_scope_rule('Seed', NULL, 'KE') IS NULL
  AND public.deal_scope_rule('Seed', NULL, NULL) IS NULL, 'scope rules: exits by stage, outside Africa out of scope, the rest unknown');

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000014a1', 'mx-founder@test.local'),
  ('00000000-0000-0000-0000-0000000014a2', 'mx-admin@test.local'), ('00000000-0000-0000-0000-0000000014a3', 'mx-norole@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000014a1', 'investor'), ('00000000-0000-0000-0000-0000000014a2', 'admin') ON CONFLICT DO NOTHING;
DELETE FROM public.user_roles WHERE user_id = '00000000-0000-0000-0000-0000000014a3';

-- Rounds in 2016 (the seed data starts later): two startup rounds, an exit, a refinery, a copy.
INSERT INTO public.companies (slug, name, hq_country, sectors) VALUES
  ('mx-pay', 'MX Pay', 'KE', ARRAY['Fintech']), ('mx-farm', 'MX Farm', 'NG', ARRAY['Agritech']),
  ('mx-sold', 'MX Sold', 'EG', ARRAY['Fintech']), ('mx-refinery', 'MX Refinery', 'NG', ARRAY['Energy']), ('mx-uk', 'MX London', 'GB', ARRAY['Fintech']);
INSERT INTO public.investors (slug, name) VALUES ('mx-lead', 'MX Lead Capital'), ('mx-angel', 'MX Angels');
INSERT INTO public.deals (company_id, stage, amount_usd, date_announced, status, source_url, instrument)
SELECT c.id, v.stage, v.amt, v.dt::date, 'published', 'https://mx.test/' || v.slug || v.n, v.instr
  FROM (VALUES ('mx-pay', 1, 'Seed', 2000000, '2016-03-01', 'Equity'), ('mx-pay', 2, 'Seed', 2050000, '2016-04-15', NULL),
               ('mx-farm', 1, 'Series A', 8000000, '2016-05-01', 'Equity'), ('mx-sold', 1, 'Acquisition', 50000000, '2016-06-01', 'Equity'),
               ('mx-refinery', 1, NULL, 400000000, '2016-07-01', NULL), ('mx-uk', 1, 'Seed', 1000000, '2016-08-01', NULL),
               ('mx-farm', 2, 'Grant', 50000, '2016-09-01', 'Grant')) v(slug, n, stage, amt, dt, instr)
  JOIN public.companies c ON c.slug = v.slug;
INSERT INTO public.deal_investors (deal_id, investor_id, role)
SELECT d.id, i.id, CASE WHEN i.slug = 'mx-lead' THEN 'lead' ELSE 'participant' END
  FROM public.deals d CROSS JOIN public.investors i WHERE d.source_url IN ('https://mx.test/mx-pay1', 'https://mx.test/mx-farm1') AND i.slug IN ('mx-lead', 'mx-angel');
INSERT INTO public.deal_investors (deal_id, investor_id, role)
SELECT d.id, i.id, 'participant' FROM public.deals d, public.investors i WHERE d.source_url = 'https://mx.test/mx-pay2' AND i.slug = 'mx-angel';
INSERT INTO public.deal_sources (deal_id, url, site) SELECT id, source_url, 'mx.test' FROM public.deals WHERE source_url LIKE 'https://mx.test/%';

-- The rules (as the migration ran them on old rows).
DO $$ DECLARE r record; s text; BEGIN
  FOR r IN SELECT d.id, d.stage, d.round_label, c.hq_country FROM public.deals d JOIN public.companies c ON c.id = d.company_id WHERE d.source_url LIKE 'https://mx.test/%' LOOP
    s := public.deal_scope_rule(r.stage, r.round_label, r.hq_country);
    IF s IS NOT NULL THEN PERFORM public.deal_set_scope(r.id, s, 'rule', 'test'); END IF;
  END LOOP; END $$;
SELECT pg_temp.check((SELECT scope = 'exit' AND status = 'published' FROM public.deals WHERE source_url = 'https://mx.test/mx-sold1'), 'an acquisition stays, as an exit');
SELECT pg_temp.check((SELECT scope = 'out_of_scope' AND status = 'rejected' AND rejection_reason LIKE 'Out of scope%' FROM public.deals WHERE source_url = 'https://mx.test/mx-uk1'),
  'a company outside Africa leaves every list');

-- The model's answers: a sure "out of scope" is applied, an unsure one waits for a person.
SELECT pg_temp.check(public.deal_scope_next(40) @> jsonb_build_array(jsonb_build_object('company', 'MX Refinery')), 'unchecked rounds go to the model, biggest first');
SELECT public.deal_scope_apply(jsonb_build_array(
  jsonb_build_object('id', pg_temp.lookup('deals', 'id', 'source_url', 'https://mx.test/mx-refinery1')::uuid, 'scope', 'out_of_scope', 'sure', false, 'reason', 'Refinery project finance'),
  jsonb_build_object('id', pg_temp.lookup('deals', 'id', 'source_url', 'https://mx.test/mx-farm1')::uuid, 'scope', 'startup', 'sure', true, 'reason', 'Agritech Series A'),
  jsonb_build_object('id', '00000000-0000-0000-0000-000000000000', 'scope', 'exit', 'sure', true)));
SELECT pg_temp.check((SELECT status = 'published' AND scope_checked_at IS NOT NULL FROM public.deals WHERE source_url = 'https://mx.test/mx-refinery1')
  AND EXISTS (SELECT 1 FROM public.deal_review r JOIN public.deals d ON d.id = r.deal_id WHERE d.source_url = 'https://mx.test/mx-refinery1' AND r.field = 'scope' AND r.status = 'open'),
  'an unsure answer goes to review, the round is untouched');

-- Duplicates: MX Pay's two seed rounds six weeks apart, 2.5% apart in amount.
SELECT public.deal_duplicates_scan();
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.deal_review r JOIN public.deals d ON d.id = r.deal_id
  WHERE r.field = 'duplicate' AND d.source_url = 'https://mx.test/mx-pay2' AND r.other_value = pg_temp.lookup('deals', 'id', 'source_url', 'https://mx.test/mx-pay1')),
  'the later copy is flagged against the first');
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.deal_review r JOIN public.deals d ON d.id = r.deal_id
  WHERE r.field = 'duplicate' AND d.source_url IN ('https://mx.test/mx-farm2', 'https://mx.test/mx-farm1')), 'different rounds of one company are not duplicates');

-- Recall test rows (admin), matched against ours.
SELECT set_config('test.r_scope', (SELECT r.id::text FROM public.deal_review r JOIN public.deals d ON d.id = r.deal_id WHERE d.source_url = 'https://mx.test/mx-refinery1' AND r.field = 'scope'), true);
SELECT set_config('test.r_dup', (SELECT r.id::text FROM public.deal_review r JOIN public.deals d ON d.id = r.deal_id WHERE d.source_url = 'https://mx.test/mx-pay2' AND r.field = 'duplicate'), true);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000014a2","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000014a2', true);
-- The admin settles the queue: refinery out, the copy merged into the original.
SELECT public.admin_deal_review_decide(current_setting('test.r_scope')::uuid, 'replaced');
SELECT public.admin_deal_review_decide(current_setting('test.r_dup')::uuid, 'replaced');
SELECT pg_temp.check(public.admin_recall_add(jsonb_build_array(
  jsonb_build_object('tracker', 'Test Tracker', 'company', 'MX Pay', 'amount_usd', '2000000', 'stage', 'Seed', 'lead', 'MX Lead Capital', 'date', '2016-03-10'),
  jsonb_build_object('tracker', 'Test Tracker', 'company', 'MX Farm', 'amount_usd', '9500000', 'lead', 'Someone Else', 'date', '2016-05'),
  jsonb_build_object('tracker', 'Test Tracker', 'company', 'MX Missing', 'date', '2016-02-01', 'url', 'https://news.test/mx-missing'),
  jsonb_build_object('tracker', 'Test Tracker', 'company', 'X', 'date', 'bad'))) = '{"added":3,"skipped":1}'::jsonb, 'recall rows added, bad ones skipped');
SELECT set_config('test.recall', public.admin_recall_report()::text, true);
RESET ROLE;
SELECT pg_temp.check((SELECT status = 'rejected' FROM public.deals WHERE source_url = 'https://mx.test/mx-refinery1'), 'the admin puts the refinery out of scope');
SELECT pg_temp.check((SELECT status = 'rejected' AND rejection_reason LIKE 'Duplicate of%' FROM public.deals WHERE source_url = 'https://mx.test/mx-pay2')
  AND EXISTS (SELECT 1 FROM public.deal_sources s JOIN public.deals d ON d.id = s.deal_id WHERE d.source_url = 'https://mx.test/mx-pay1' AND s.url = 'https://mx.test/mx-pay2'),
  'merging keeps the copy''s article as a source of the original');
SELECT pg_temp.check((SELECT found AND amount_ok AND lead_ok FROM public.recall_checks WHERE company = 'MX Pay'), 'a round we have, with the right amount and lead');
SELECT pg_temp.check((SELECT found AND NOT amount_ok AND NOT lead_ok FROM public.recall_checks WHERE company = 'MX Farm'), 'found, but amount and lead disagree');
SELECT pg_temp.check((SELECT NOT found FROM public.recall_checks WHERE company = 'MX Missing')
  AND EXISTS (SELECT 1 FROM public.deal_read_queue WHERE url = 'https://news.test/mx-missing' AND reason = 'recall_miss'), 'a miss with an article is queued to be read');
SELECT pg_temp.check(current_setting('test.recall')::jsonb->'by_year' @> '[{"year":2016,"checks":3,"found":2}]'::jsonb, 'recall by year');

-- Benchmarks: ours counted under each definition.
INSERT INTO public.coverage_benchmarks (year, source, startups, deals, usd, url, definition, our_rule)
VALUES (2016, 'Test Startups', 10, NULL, NULL, 'https://t.test', 'Startups that raised in the year', 'startups_raised'),
       (2016, 'Test 100k', NULL, 10, NULL, 'https://t.test', 'Deals of 100K or more incl. exits', 'deals_100k'),
       (2016, 'Test EqDebt', NULL, 10, NULL, 'https://t.test', 'Equity and debt rounds', 'equity_debt');
SELECT set_config('test.bench', public.market_benchmarks(2016)::text, true);
-- In 2016 now: MX Pay seed, MX Farm A + grant (startup), MX Sold (exit) + the seed data's own 2016 rows, if any.
SELECT pg_temp.check((SELECT (x->'ours'->>'count')::int = (SELECT count(DISTINCT company_id) FROM public.deals WHERE status = 'published' AND scope = 'startup'
                        AND date_announced BETWEEN '2016-01-01' AND '2016-12-31')
  FROM jsonb_array_elements(current_setting('test.bench')::jsonb) x WHERE x->>'source' = 'Test Startups'), 'startups counted once each, exits left out');
SELECT pg_temp.check((SELECT (x->'ours'->>'count')::int = (SELECT count(*) FROM public.deals WHERE status = 'published' AND amount_usd >= 100000
                        AND date_announced BETWEEN '2016-01-01' AND '2016-12-31')
  FROM jsonb_array_elements(current_setting('test.bench')::jsonb) x WHERE x->>'source' = 'Test 100k'), '$100K+ deals include exits, not the grant');
SELECT pg_temp.check((SELECT (x->'ours'->>'count')::int = (SELECT count(*) FROM public.deals WHERE status = 'published' AND scope = 'startup'
                        AND coalesce(instrument, '') <> 'Grant' AND coalesce(stage, '') <> 'Grant' AND date_announced BETWEEN '2016-01-01' AND '2016-12-31')
  FROM jsonb_array_elements(current_setting('test.bench')::jsonb) x WHERE x->>'source' = 'Test EqDebt'), 'equity + debt leaves out grants and exits');

-- The explorer.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000014a1","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000014a1', true);
SELECT set_config('test.x', public.market_explore('{"q":"MX ","from":"2016-01-01","to":"2016-12-31"}'::jsonb)::text, true);
SELECT pg_temp.check((current_setting('test.x')::jsonb->>'total')::int = 4, 'four rows: two startup rounds, a grant and the exit (refinery, UK and copy gone)');
SELECT pg_temp.check((current_setting('test.x')::jsonb->'summary'->>'rounds')::int = 3 AND (current_setting('test.x')::jsonb->'summary'->>'exits')::int = 1
  AND (current_setting('test.x')::jsonb->'summary'->>'exits_usd')::numeric = 50000000, 'the summary counts startup rounds and labels the exit apart');
SELECT pg_temp.check((current_setting('test.x')::jsonb->'top_leads'->0->>'name') = 'MX Lead Capital', 'top leads of the slice');
SELECT pg_temp.check((public.market_explore('{"q":"MX ","from":"2016-01-01","to":"2016-12-31","exits":"exclude"}'::jsonb)->>'total')::int = 3, 'exits can be left out');
SELECT pg_temp.check((public.market_explore('{"q":"MX ","exits":"only"}'::jsonb)->>'total')::int = 1, 'or shown alone');
SELECT pg_temp.check((public.market_explore('{"q":"MX ","country":"EAST_AFRICA"}'::jsonb)->>'total')::int = 1, 'regions filter');
SELECT pg_temp.check((public.market_explore('{"q":"MX ","investor":"mx-lead","lead_only":true}'::jsonb)->>'total')::int = 2, 'rounds an investor led');
SELECT pg_temp.check((public.market_explore('{"q":"MX ","stage":["Seed","Series A"],"min_usd":"5000000"}'::jsonb)->>'total')::int = 1, 'stages and amount range');
SELECT pg_temp.check((public.market_explore('{"q":"MX ","from":"not a date","sector":"fintech"}'::jsonb)->>'total')::int = 2, 'bad filters are dropped, sector ignores case');
SELECT pg_temp.check((public.market_round(pg_temp.lookup('deals', 'id', 'source_url', 'https://mx.test/mx-pay1')::uuid)->'sources') @> '[{"url":"https://mx.test/mx-pay2"}]'::jsonb,
  'a round lists every article behind it');
SELECT pg_temp.check(jsonb_array_length(public.investor_shared_rounds(pg_temp.lookup('investors', 'id', 'slug', 'mx-lead')::uuid, pg_temp.lookup('investors', 'id', 'slug', 'mx-angel')::uuid)) = 2,
  'the rounds two investors shared');
DO $$ BEGIN
  BEGIN PERFORM public.market_round(pg_temp.lookup('deals', 'id', 'source_url', 'https://mx.test/mx-uk1')::uuid); RAISE EXCEPTION 'FAILED: an out-of-scope round is shown';
  EXCEPTION WHEN no_data_found THEN RAISE NOTICE 'ok  out-of-scope rounds are not shown'; END;
END $$;

-- Export: free rows a month while we test.
SELECT pg_temp.check((public.market_export('{"q":"MX "}'::jsonb)->>'count')::int = 4, 'export works without a plan');
SELECT pg_temp.check(public.market_export('{"q":"MX Sold"}'::jsonb)->'rows' @> '[{"type":"Exit"}]'::jsonb, 'exports say which rows are exits');

-- Saved searches: alerts with filters; same filters twice is one search.
SELECT public.market_search_save('{"sector":"Fintech","country":"KE"}'::jsonb, 'Kenyan fintech', 'weekly');
SELECT public.market_search_save('{"country":"KE","sector":"Fintech"}'::jsonb, 'Kenya fintech', 'daily');
SELECT pg_temp.check((public.market_my_alerts()->'rows') @> '[{"kind":"search","label":"Kenya fintech","frequency":"daily"}]'::jsonb
  AND jsonb_array_length(public.market_my_alerts()->'rows') = 1, 'the same filters saved twice update one search');
DO $$ BEGIN
  BEGIN PERFORM public.market_search_save('{}'::jsonb, 'Everything'); RAISE EXCEPTION 'FAILED: an empty search';
  EXCEPTION WHEN invalid_parameter_value THEN RAISE NOTICE 'ok  a search needs a filter'; END;
END $$;

-- A question for us.
SELECT set_config('test.q', public.market_question_ask('Who led Kenyan fintech seed rounds in 2025?', 'Picking co-investors', '{"country":"KE"}'::jsonb)::text, true);
RESET ROLE;

-- Saved search alert fires for a new matching round.
UPDATE public.data_alerts SET created_at = now() - interval '1 minute' WHERE user_id = '00000000-0000-0000-0000-0000000014a1';
INSERT INTO public.companies (slug, name, hq_country, sectors) VALUES ('mx-new', 'MX New Pay', 'KE', ARRAY['fintech']);
INSERT INTO public.deals (company_id, stage, date_announced, status, source_url) SELECT id, 'Seed', current_date, 'published', 'https://mx.test/new' FROM public.companies WHERE slug = 'mx-new';
SELECT pg_temp.check(public.data_alerts_due() @> jsonb_build_array(jsonb_build_object('user_id', '00000000-0000-0000-0000-0000000014a1',
  'items', jsonb_build_array(jsonb_build_object('company', 'MX New Pay', 'kind', 'search')))), 'a saved search emails new matching rounds');

-- Admin answers; the asker rates it.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000014a2","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000014a2', true);
SELECT pg_temp.check((public.admin_market_questions('open')->'counts'->>'open')::int >= 1, 'the admin sees open questions');
SELECT public.admin_market_answer(current_setting('test.q')::uuid, 'Three funds led them: see the list.', '/market-intelligence?tab=deals&country=KE');
SELECT pg_temp.check((public.admin_market_validation()->'questions'->>'answered')::int >= 1, 'validation numbers count answers');
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000014a1","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000014a1', true);
SELECT public.market_question_feedback(current_setting('test.q')::uuid, true, 'maybe', 'Useful, would pay for more');
SELECT pg_temp.check((SELECT useful AND would_pay = 'maybe' FROM public.market_questions WHERE id = current_setting('test.q')::uuid), 'the asker says whether it helped');
DO $$ BEGIN
  BEGIN PERFORM public.admin_market_answer(current_setting('test.q')::uuid, 'Not an admin answering'); RAISE EXCEPTION 'FAILED: a member answered';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  only admins answer'; END;
  BEGIN PERFORM public.admin_recall_add('[]'::jsonb); RAISE EXCEPTION 'FAILED: a member added recall rows';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  only admins add recall rows'; END;
END $$;

-- Filter choices, investor search and the free limits, as a member with a role.
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000014a1","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000014a1', true);
SELECT pg_temp.check(jsonb_typeof(public.market_filter_options()->'stages') = 'array' AND jsonb_typeof(public.market_filter_options()->'years') = 'array', 'filter choices load');
SELECT pg_temp.check(public.market_investor_search('MX Lead') @> '[{"slug":"mx-lead"}]'::jsonb, 'investor search finds by name');
SELECT pg_temp.check(public.market_investor_search('M') = '[]'::jsonb, 'one letter searches nothing');
SELECT pg_temp.check((public.data_plan()->>'alerts_limit')::int >= 10 AND (public.data_plan()->>'export_limit')::int >= 1000, 'without a plan the panel shows the free limits');

-- No role: no explorer.
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000014a3","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000014a3', true);
DO $$ BEGIN
  BEGIN PERFORM public.market_explore('{}'::jsonb); RAISE EXCEPTION 'FAILED: explorer without a role';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  the explorer needs an account with a role'; END;
END $$;
RESET ROLE;
SELECT pg_temp.check(public.market_answers_due() @> jsonb_build_array(jsonb_build_object('id', current_setting('test.q'))) IS NOT NULL, 'answers due runs');

-- Public: benchmarks and headline for anyone.
SET LOCAL ROLE anon;
SELECT pg_temp.check(jsonb_array_length(public.market_benchmarks(2025)) >= 4, 'anyone sees the trackers'' numbers with definitions');
SELECT pg_temp.check((public.market_public_headline() ? 'rounds') AND (public.market_public_headline() ? 'exits') AND (public.market_public_headline() ? 'checked'), 'anyone sees the headline, exits apart, with how much is checked');
SELECT pg_temp.check(jsonb_typeof(public.market_public_reports()) = 'array', 'published reports are public');
RESET ROLE;

-- Analytics count startup rounds only.
SELECT public.rebuild_investor_analytics();
SELECT pg_temp.check(NOT EXISTS (SELECT 1 FROM public.company_rounds cr JOIN public.deals d ON d.id = cr.deal_id WHERE d.scope <> 'startup'), 'company rounds leave out exits');
ROLLBACK;
