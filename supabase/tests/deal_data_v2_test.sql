-- Deal data v2: one spelling per stage and instrument, junk names refused, roles with
-- their words, every article a source, each fact with its quote, disagreements queued
-- for a person, amounts converted at the announcement date's rate.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;

-- ── Vocabularies (the same cases as _shared/deal-vocab_test.ts) ──
SELECT pg_temp.check(bool_and(public.deal_stage_norm(raw) IS NOT DISTINCT FROM want), 'stages: every production spelling maps to one label')
  FROM (VALUES ('seed', 'Seed'), ('Seed', 'Seed'), ('Seed round', 'Seed'), ('Pre-Seed', 'Pre-Seed'), ('pre-seed', 'Pre-Seed'),
    ('series a', 'Series A'), ('Series A+', 'Series A'), ('series a extension', 'Series A'), ('series_c', 'Series C'),
    ('series b2', 'Series B'), ('Series D', 'Series D+'), ('series e', 'Series D+'), ('pre-series a', 'Pre-Series A'),
    ('Pre-Series C', 'Pre-Series C'), ('debt', 'Debt'), ('debt & equity', 'Debt'), ('Grant', 'Grant'), ('bridge', 'Bridge'),
    ('Growth', 'Growth'), ('Post-IPO', 'Growth'), ('pipe', 'Growth'), ('IPO', 'IPO'), ('Acquisition', 'Acquisition'),
    ('Undisclosed', NULL), ('Series', NULL), ('Series 1', NULL), ('Strategic', NULL), ('convertible note', NULL), (NULL, NULL)) t(raw, want);
SELECT pg_temp.check(bool_and(public.deal_instrument_norm(raw) IS NOT DISTINCT FROM want), 'instruments: one label each; links are not instruments')
  FROM (VALUES ('Priced Equity', 'Equity'), ('priced_equity', 'Equity'), ('safe', 'SAFE'), ('convertible_note', 'Convertible note'),
    ('Convertible Note', 'Convertible note'), ('Venture Debt', 'Venture debt'), ('grant', 'Grant'), ('Securitization', 'Securitisation'),
    ('CP', 'Commercial paper'), ('Corporate Bond', 'Bond'), ('All-Stock Deal', 'Acquisition'), ('Undisclosed', NULL),
    ('https://disrupt-africa.com/2023/08/marketforce/', NULL), (NULL, NULL)) t(raw, want);

INSERT INTO public.companies (slug, name) VALUES ('vocab-co', 'Vocab Co');
INSERT INTO public.deals (company_id, stage, instrument, date_announced, status)
  SELECT id, 'series_a', 'priced_equity', '2024-05-01', 'published' FROM public.companies WHERE slug = 'vocab-co';
INSERT INTO public.deals (company_id, stage, instrument, date_announced, status)
  SELECT id, 'debt', 'Undisclosed', '2024-06-01', 'published' FROM public.companies WHERE slug = 'vocab-co';
SELECT pg_temp.check((SELECT string_agg(stage || '/' || coalesce(instrument, '-'), ',' ORDER BY date_announced) FROM public.deals d
  JOIN public.companies c ON c.id = d.company_id WHERE c.slug = 'vocab-co') = 'Series A/Equity,Debt/Venture debt',
  'every write is stored with the labels, and debt implies venture debt');

-- ── Junk names ──
SELECT pg_temp.check(bool_and(public.graph_junk_name(n)), 'page furniture is junk')
  FROM unnest(ARRAY['Book a demo', 'Privacynotice', 'Ventures', 'angel investors', 'background-pattern', 'laserImg', 'shield-black',
    'colleagues-walking-office-steps', 'scidrones-hedno--2', 'footer building geometry', 'mock comp-tablet-cardio copy',
    'of Department of Defense', 'linkedidn', 'x']) n;
SELECT pg_temp.check(NOT bool_or(public.graph_junk_name(n)), 'real names stay, lower case included')
  FROM unnest(ARRAY['e& Capital', 'firstminute', 'responsAbility', 'Partech Africa', 'TLcom Capital', 'a16z crypto', 'Y Combinator',
    'Shield', 'Novastar Ventures', 'Founders Factory Africa', 'Kepple Africa Ventures', 'BY Venture Partners',
    'Background Capital', '株式会社Lang-8', 'In-Q-Tel']) n;
SELECT pg_temp.check(public.graph_upsert_node('investor', 'Book a demo') IS NULL, 'a junk name never becomes an investor');
SELECT pg_temp.check(public.graph_upsert_node('company', 'background-pattern') IS NULL, 'a junk name never becomes a company');

-- ── Ingest v2 ──
INSERT INTO public.fx_rates (day, currency, usd_per_unit, source) VALUES ('2023-03-01', 'NGN', 0.00217, 'test');
SELECT pg_temp.check(public.fx_to_usd(800000000, 'NGN', '2023-03-03') = 1736000, 'naira at the rate of the announcement date');
SELECT pg_temp.check(public.fx_to_usd(800000000, 'NGN', '2023-06-30') IS NULL, 'no rate within 45 days: no dollar figure');
SELECT pg_temp.check(public.fx_to_usd(5, 'usd', '2015-01-01') = 5, 'dollars are dollars');

SELECT public.deal_radar_ingest('https://news.test/kudi', 'news.test', '{
  "kind":"deal","extractor":"v2","company":{"name":"Kudi V2","country":"NG"},
  "round":"Debt","stage":"Debt","instrument":"Venture debt","amount_usd":null,"amount_original":800000000,"currency":"NGN","date":"2023-03-03",
  "evidence":{"amount":"₦800 million","date":"announced on 3 March 2023"},
  "investors":[{"name":"Lendable V2","role":"debt_provider","lead":false,"quote":"in debt financing from Lendable"},
               {"name":"Savanna V2","role":"co_lead","lead":true,"quote":"We co-led this round"},
               {"name":"Novastar V2","role":"follow_on","lead":false}],
  "people":[]}'::jsonb);
SELECT pg_temp.check((SELECT d.stage = 'Debt' AND d.instrument = 'Venture debt' AND d.amount_original = 800000000 AND d.currency = 'NGN'
  AND d.amount_usd = 1736000 FROM public.deals d JOIN public.companies c ON c.id = d.company_id WHERE c.name = 'Kudi V2'),
  'v2: stage, instrument, the amount as written and its dollar value');
SELECT pg_temp.check((SELECT string_agg(i.name || '=' || di.role || CASE WHEN di.shared_lead THEN '(co)' ELSE '' END, ',' ORDER BY i.name)
  FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id WHERE di.source_url = 'https://news.test/kudi')
  = 'Lendable V2=debt_provider,Novastar V2=follow_on,Savanna V2=lead(co)', 'v2: roles, co-lead kept as a shared lead');
SELECT pg_temp.check((SELECT quote = 'We co-led this round' FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id
  WHERE i.name = 'Savanna V2'), 'v2: the words behind a role');
SELECT pg_temp.check((SELECT extractor = 'v2' AND jsonb_array_length(roles) = 3 FROM public.deal_sources WHERE url = 'https://news.test/kudi'),
  'v2: the article is a source, with the roles it stated');
SELECT pg_temp.check((SELECT string_agg(field, ',' ORDER BY field) FROM public.deal_facts WHERE source_url = 'https://news.test/kudi')
  = 'amount_original,amount_usd,date,instrument,round', 'v2: each fact stored with its source');
SELECT pg_temp.check((SELECT quote = '₦800 million' FROM public.deal_facts WHERE source_url = 'https://news.test/kudi' AND field = 'amount_usd'),
  'v2: a fact keeps the words it came from');

-- A second article: different amount → review queue; a participant mention never demotes a lead.
SELECT public.deal_radar_ingest('https://other.test/kudi', 'other.test', '{
  "kind":"deal","extractor":"v2","company":{"name":"Kudi V2"},"round":"Debt","amount_usd":3000000,"date":"2023-03-05",
  "investors":[{"name":"Savanna V2","role":"participant","lead":false},{"name":"Lendable V2","role":"lead","lead":true}],"people":[]}'::jsonb);
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.deals d JOIN public.companies c ON c.id = d.company_id WHERE c.name = 'Kudi V2' AND d.stage = 'Debt'),
  'second article: still one round');
SELECT pg_temp.check((SELECT count(*) = 2 FROM public.deal_sources s JOIN public.deals d ON d.id = s.deal_id JOIN public.companies c ON c.id = d.company_id
  WHERE c.name = 'Kudi V2'), 'second article: two sources');
SELECT pg_temp.check((SELECT r.status = 'open' AND r.current_value = '1736000' AND r.other_value = '3000000' FROM public.deal_review r
  WHERE r.other_source = 'https://other.test/kudi'), 'articles that disagree on the amount go to review');
SELECT pg_temp.check((SELECT string_agg(i.name || '=' || di.role, ',' ORDER BY i.name) FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id
  WHERE i.name IN ('Savanna V2', 'Lendable V2')) = 'Lendable V2=lead,Savanna V2=lead', 'a stated lead wins; a lead is never demoted');

-- Re-reading: old articles come back once each, rounds with an unknown role first.
INSERT INTO public.companies (slug, name) VALUES ('reread-co', 'Reread Co'), ('reread-co2', 'Reread Co Two');
INSERT INTO public.deals (company_id, stage, date_announced, status, source_url)
  SELECT id, 'Seed', '2020-01-01', 'published', 'https://old.test/' || slug FROM public.companies WHERE slug IN ('reread-co', 'reread-co2');
INSERT INTO public.deal_sources (deal_id, url, extractor) SELECT id, source_url, 'v1' FROM public.deals WHERE source_url LIKE 'https://old.test/%';
INSERT INTO public.investors (slug, name) VALUES ('reread-inv', 'Reread Investor');
INSERT INTO public.deal_investors (deal_id, investor_id, role)
  SELECT d.id, i.id, 'unknown' FROM public.deals d, public.investors i WHERE d.source_url = 'https://old.test/reread-co2' AND i.slug = 'reread-inv';
UPDATE public.deal_sources SET reread_at = now() WHERE url NOT LIKE 'https://old.test/%';
-- One at a time: the order of rows inside one answer isn't promised, which one is picked first is.
SELECT pg_temp.check((SELECT array_agg(url) = ARRAY['https://old.test/reread-co2'] FROM public.deal_v2_reread_next(1)), 're-read: unknown roles first');
SELECT pg_temp.check((SELECT array_agg(url) = ARRAY['https://old.test/reread-co'] FROM public.deal_v2_reread_next(5)), 're-read: then the rest');
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.deal_v2_reread_next(5)), 're-read: each article once');

UPDATE public.deals SET amount_original = 1000000000, currency = 'NGN', amount_usd = NULL, date_announced = '2023-03-02'
 WHERE source_url = 'https://old.test/reread-co';
DO $$ DECLARE n int := public.deals_fill_usd(); v numeric;
BEGIN
  SELECT amount_usd INTO v FROM public.deals WHERE source_url = 'https://old.test/reread-co';
  IF n < 1 OR v IS DISTINCT FROM 2170000 THEN RAISE EXCEPTION 'FAILED: naira round filled (n=%, usd=%)', n, v; END IF;
  RAISE NOTICE 'ok  a round in naira gets its dollar value once the rate is known';
END $$;

-- ── Who can see what ──
SELECT set_config('test.review_id', (SELECT id::text FROM public.deal_review WHERE other_source = 'https://other.test/kudi'), true);
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000007a1', 'v2-admin@test.local'), ('00000000-0000-0000-0000-0000000007a2', 'v2-founder@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000007a1', 'admin') ON CONFLICT DO NOTHING;
SET LOCAL ROLE anon;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM public.deal_sources; RAISE EXCEPTION 'FAILED: anon read deal sources';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  signed-out visitors see no sources (as with rounds)'; END;
  BEGIN PERFORM 1 FROM public.deal_review; RAISE EXCEPTION 'FAILED: anon read the review queue';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  the review queue is closed'; END;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000007a2","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000007a2', true);
DO $$ BEGIN
  BEGIN PERFORM public.admin_deal_review(0); RAISE EXCEPTION 'FAILED: a founder read the review queue';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  review is for admins'; END;
  BEGIN PERFORM public.admin_data_quality(); RAISE EXCEPTION 'FAILED: a founder read data quality';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  data quality is for admins'; END;
  BEGIN PERFORM public.admin_accuracy_mark(gen_random_uuid(), '{}'::jsonb); RAISE EXCEPTION 'FAILED: a founder marked accuracy';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  accuracy checks are for admins'; END;
  BEGIN INSERT INTO public.fx_rates (day, currency, usd_per_unit, source) VALUES ('2024-01-01', 'KES', 1, 'me');
    RAISE EXCEPTION 'FAILED: a founder wrote an exchange rate';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  exchange rates are the server''s'; END;
END $$;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000007a1","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000007a1', true);
SELECT pg_temp.check((SELECT (public.admin_deal_review(0)->>'open')::int >= 1), 'admins see the review queue');
SELECT pg_temp.check((SELECT (q->>'rounds')::int >= 3 AND jsonb_array_length(q->'per_year') >= 1
  AND (SELECT bool_or((y->>'year')::int = 2023 AND (y->>'benchmark')::int = 406) FROM jsonb_array_elements(q->'per_year') y)
  FROM public.admin_data_quality() q), 'data quality: coverage and rounds per year next to the published count');
SELECT pg_temp.check((SELECT public.admin_accuracy_mark((SELECT (x->>'id')::uuid FROM jsonb_array_elements(public.admin_accuracy_sample(1)) x LIMIT 1),
  '{"amount":true,"lead":false,"bogus":true}'::jsonb) = 2), 'accuracy: a person marks fields right or wrong');
SELECT pg_temp.check((SELECT (q->'accuracy'->'amount'->>'checked')::int = 1 AND (q->'accuracy'->'lead'->>'correct')::int = 0
  FROM public.admin_data_quality() q), 'accuracy shows per field');
SELECT public.admin_deal_review_decide(current_setting('test.review_id')::uuid, 'replaced');
RESET ROLE;
SELECT pg_temp.check((SELECT d.amount_usd = 3000000 FROM public.deals d JOIN public.companies c ON c.id = d.company_id WHERE c.name = 'Kudi V2'),
  'an admin can take the other article''s amount');

ROLLBACK;
