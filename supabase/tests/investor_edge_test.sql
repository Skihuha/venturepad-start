-- Investor edge: the deal radar writes deals, every investor with its role, people quoted
-- (with levels) and fund news; re-reading an article changes nothing; people who asked to be
-- left out are never re-added; founder outcomes pool only from 5 founders; founders can't
-- read the server-only tables.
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
  PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', 'aal1')::text, true);
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.check(boolean, text), pg_temp.refused(text, text), pg_temp.act_as(uuid) TO authenticated;

SELECT pg_temp.check(public.person_level('Investment Associate') = 'associate', 'levels: associate');
SELECT pg_temp.check(public.person_level('Associate Partner') = 'partner', 'levels: associate partner is a partner');
SELECT pg_temp.check(public.person_level('Managing Partner') = 'leader', 'levels: managing partner');
SELECT pg_temp.check(public.person_level('Investment Manager') = 'principal', 'levels: investment manager');
SELECT pg_temp.check(public.person_level(NULL) = 'other', 'levels: no title');

-- ── One article ──
SELECT public.deal_radar_ingest('https://news.test/payco', 'news.test', '{
  "kind":"deal","company":{"name":"PayCo Radar","country":"KE","sector":"Fintech","website":null},
  "round":"Seed","amount_usd":2000000,"date":"2026-11-24",
  "investors":[{"name":"Quiet Angels Radar","lead":true},{"name":"Acacia Radar Fund","lead":false}],
  "people":[{"name":"Amina Kariuki","title":"Associate","firm":"Quiet Angels Radar","quote":"We back informal-economy builders"},
            {"name":"Pat Stranger","title":"CEO","firm":"PayCo Radar","quote":null}],
  "new_fund":{"firm":"Acacia Radar Fund","name":"Fund II","amount_usd":40000000}}'::jsonb);

SELECT pg_temp.check((SELECT count(*) = 1 FROM public.deals d JOIN public.companies c ON c.id = d.company_id
  WHERE c.name = 'PayCo Radar' AND d.amount_usd = 2000000 AND d.date_announced = '2026-11-24' AND d.status = 'published' AND d.data_source = 'deal_radar'), 'radar: the deal is published');
SELECT pg_temp.check((SELECT hq_country = 'KE' AND sectors = '{Fintech}' FROM public.companies WHERE name = 'PayCo Radar'), 'radar: company country and sector');
SELECT pg_temp.check((SELECT string_agg(i.name || '=' || di.role, ',' ORDER BY i.name) FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id
  JOIN public.deals d ON d.id = di.deal_id WHERE d.source_url = 'https://news.test/payco') = 'Acacia Radar Fund=participant,Quiet Angels Radar=lead', 'radar: every investor, with who led');
SELECT pg_temp.check((SELECT count(*) = 2 FROM public.investor_portfolio p JOIN public.companies c ON c.id = p.company_id WHERE c.name = 'PayCo Radar'), 'radar: portfolio links');
SELECT pg_temp.check((SELECT level = 'associate' AND sectors = '{Fintech}' AND countries = '{KE}' AND evidence->0->>'kind' = 'deal_quote'
  AND evidence->0->>'quote' = 'We back informal-economy builders' AND evidence->0->>'company' = 'PayCo Radar'
  FROM public.investor_team t JOIN public.investors i ON i.id = t.investor_id WHERE i.name = 'Quiet Angels Radar' AND t.name = 'Amina Kariuki'), 'radar: the associate quoted, with level and evidence');
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.investor_team WHERE name = 'Pat Stranger'), 'radar: the startup''s own CEO is not an investor person');
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.fund_news f JOIN public.investors i ON i.id = f.investor_id WHERE i.name = 'Acacia Radar Fund' AND f.amount_usd = 40000000), 'radar: new fund recorded');

-- Same article again: nothing doubles.
SELECT public.deal_radar_ingest('https://news.test/payco', 'news.test', '{
  "kind":"deal","company":{"name":"PayCo Radar","country":"KE","sector":"Fintech"},"round":"Seed","amount_usd":2000000,"date":"2026-11-24",
  "investors":[{"name":"Quiet Angels Radar","lead":true},{"name":"Acacia Radar Fund"}],
  "people":[{"name":"Amina Kariuki","title":"Associate","firm":"Quiet Angels Radar","quote":"We back informal-economy builders"}],
  "new_fund":{"firm":"Acacia Radar Fund","name":"Fund II","amount_usd":40000000}}'::jsonb);
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.deals d JOIN public.companies c ON c.id = d.company_id WHERE c.name = 'PayCo Radar'), 'radar: re-read keeps one deal');
SELECT pg_temp.check((SELECT jsonb_array_length(evidence) = 1 FROM public.investor_team WHERE name = 'Amina Kariuki'), 'radar: re-read keeps one piece of evidence');
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.fund_news WHERE url = 'https://news.test/payco'), 'radar: re-read keeps one fund news');

-- A second source on the same round adds a corroborating link, not a second deal.
SELECT public.deal_radar_ingest('https://other.test/payco', 'other.test', '{
  "kind":"deal","company":{"name":"PayCo Radar"},"round":"Seed","amount_usd":null,"date":"2026-11-26",
  "investors":[{"name":"Quiet Angels Radar","lead":false}],"people":[]}'::jsonb);
SELECT pg_temp.check((SELECT count(*) = 1 AND bool_and(corroborating_url = 'https://other.test/payco') AND bool_and(amount_usd = 2000000)
  FROM public.deals d JOIN public.companies c ON c.id = d.company_id WHERE c.name = 'PayCo Radar'), 'radar: second source corroborates');
SELECT pg_temp.check((SELECT di.role = 'lead' FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id WHERE i.name = 'Quiet Angels Radar'), 'radar: a lead stays the lead');

-- ── Removal on request ──
INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-0000000002a0', 'admin-edge@test.local'),
  ('00000000-0000-0000-0000-0000000002a1', 'e1@test.local'), ('00000000-0000-0000-0000-0000000002a2', 'e2@test.local'),
  ('00000000-0000-0000-0000-0000000002a3', 'e3@test.local'), ('00000000-0000-0000-0000-0000000002a4', 'e4@test.local'),
  ('00000000-0000-0000-0000-0000000002a5', 'e5@test.local'), ('00000000-0000-0000-0000-0000000002a6', 'e6@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000002a0', 'admin') ON CONFLICT DO NOTHING;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000002a1');
SELECT pg_temp.refused($$SELECT count(*) FROM public.investor_team$$, 'founders cannot read the deal team table directly');
SELECT pg_temp.refused($$SELECT public.deal_radar_ingest('x', 'x', '{}'::jsonb)$$, 'founders cannot call the radar');
SELECT pg_temp.refused($$SELECT public.investor_outcome_stats('{}'::uuid[])$$, 'founders cannot call the pooled stats');
SELECT pg_temp.refused($$SELECT public.admin_remove_investor_person((SELECT gen_random_uuid()), 'x')$$, 'founders cannot remove people');
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000002a0');
RESET ROLE;
DO $$
DECLARE _id uuid;
BEGIN
  SELECT id INTO _id FROM public.investor_team WHERE name = 'Amina Kariuki';
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000002a0', true);
  PERFORM public.admin_remove_investor_person(_id, 'asked by email');
END $$;
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.investor_team WHERE name = 'Amina Kariuki'), 'removal: the person is gone');
SELECT public.deal_radar_ingest('https://news.test/payco-2', 'news.test', '{
  "kind":"deal","company":{"name":"PayCo Radar"},"round":"Series A","amount_usd":9000000,"date":"2026-12-01",
  "investors":[{"name":"Quiet Angels Radar","lead":true}],
  "people":[{"name":"Amina Kariuki","title":"Principal","firm":"Quiet Angels Radar","quote":"Again"}]}'::jsonb);
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.investor_team WHERE name = 'Amina Kariuki'), 'removal: never re-added by a later article');

-- ── Founder outcomes ──
DO $$
DECLARE _inv uuid; u uuid; k int := 0;
BEGIN
  SELECT id INTO _inv FROM public.investors WHERE name = 'Quiet Angels Radar';
  FOREACH u IN ARRAY ARRAY['00000000-0000-0000-0000-0000000002a1', '00000000-0000-0000-0000-0000000002a2', '00000000-0000-0000-0000-0000000002a3',
                           '00000000-0000-0000-0000-0000000002a4']::uuid[] LOOP
    k := k + 1;
    INSERT INTO public.investor_agent_notes (user_id, investor_id, status) VALUES (u, _inv, 'contacted');
    UPDATE public.investor_agent_notes SET contacted_at = now() - make_interval(days => 10 + k) WHERE user_id = u AND investor_id = _inv;
    IF k <= 2 THEN
      UPDATE public.investor_agent_notes SET status = 'replied' WHERE user_id = u AND investor_id = _inv;
      UPDATE public.investor_agent_notes SET replied_at = contacted_at + interval '6 days' WHERE user_id = u AND investor_id = _inv;
    END IF;
  END LOOP;
END $$;
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.investor_outcome_stats(ARRAY(SELECT id FROM public.investors WHERE name = 'Quiet Angels Radar'))), 'outcomes: hidden below 5 founders');
SELECT pg_temp.check((SELECT count(*) = 2 FROM public.reply_check_candidates() c JOIN public.investors i ON i.name = c.investor_name WHERE i.name = 'Quiet Angels Radar'), 'reply check: the two still waiting after 7 days');
INSERT INTO public.investor_agent_notes (user_id, investor_id, status)
  SELECT '00000000-0000-0000-0000-0000000002a5', id, 'meeting' FROM public.investors WHERE name = 'Quiet Angels Radar';
SELECT pg_temp.check((SELECT contacted_at IS NOT NULL AND replied_at IS NOT NULL FROM public.investor_agent_notes WHERE user_id = '00000000-0000-0000-0000-0000000002a5'), 'outcomes: a meeting sets both times');
SELECT pg_temp.check((SELECT founders = 5 AND replied = 3 AND meetings = 1 AND median_days = 6
  FROM public.investor_outcome_stats(ARRAY(SELECT id FROM public.investors WHERE name = 'Quiet Angels Radar'))), 'outcomes: pooled from 5 founders');

-- ── US loan funds are tagged out of African searches ──
INSERT INTO public.investors (slug, name, investor_type, source) VALUES ('cdfi-test', 'CDFI Test Fund', 'loan_fund', 'US Treasury CDFI Fund certified list (2021-04-14)');
UPDATE public.investors SET tags = array_append(coalesce(tags, '{}'), 'us-only')
 WHERE source LIKE 'US Treasury CDFI Fund%' AND NOT ('us-only' = ANY (coalesce(tags, '{}')));
SELECT pg_temp.check((SELECT 'us-only' = ANY (tags) FROM public.investors WHERE slug = 'cdfi-test'), 'US loan funds tagged us-only');

-- ── Unreadable articles keep how often and why ──
INSERT INTO public.deal_radar_seen (url, source, outcome) VALUES ('https://slow.test/a', 'slow.test', 'unreadable');
SELECT pg_temp.check((SELECT tries = 1 AND tried_at IS NOT NULL AND detail IS NULL FROM public.deal_radar_seen WHERE url = 'https://slow.test/a'), 'radar: a first try is counted');
UPDATE public.deal_radar_seen SET tries = 2, detail = 'HTTP 522; then no answer in 30s' WHERE url = 'https://slow.test/a';
SELECT pg_temp.check((SELECT tries = 2 AND detail LIKE 'HTTP 522%' FROM public.deal_radar_seen WHERE url = 'https://slow.test/a'), 'radar: tries and reason kept');

ROLLBACK;
\echo 'Investor edge tests passed'
