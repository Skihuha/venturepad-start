-- Investor analytics: fund vehicles roll up to the firm; who led and who followed; yearly
-- stats; each company's rounds in order with returning investors; the profile reads
-- (insights, round history) only for graph viewers.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;

SELECT pg_temp.check(public.vehicle_base_name('Novastar Ventures Fund II') = 'Novastar Ventures'
  AND public.vehicle_base_name('Partech Africa II') = 'Partech Africa' AND public.vehicle_base_name('Acme Fund 3 LP') = 'Acme'
  AND public.vehicle_base_name('Y Combinator') = 'Y Combinator' AND public.vehicle_base_name('Founders Fund') = 'Founders Fund'
  AND public.vehicle_base_name('Africa50') = 'Africa50', 'vehicle names: numbered funds only');

INSERT INTO public.investors (slug, name, hq_country) VALUES
  ('an-alpha', 'Alpha Analytic Ventures', 'KE'), ('an-alpha-2', 'Alpha Analytic Ventures Fund II', NULL),
  ('an-beta', 'Beta Analytic Capital', 'US'), ('an-gamma', 'Gamma Analytic Partners', 'NG');
INSERT INTO public.companies (slug, name, hq_country, sectors) VALUES
  ('an-x', 'X Analytic', 'KE', '{Fintech}'), ('an-y', 'Y Analytic', 'NG', '{Health}');
INSERT INTO public.deals (company_id, stage, amount_usd, date_announced, status, source_url) VALUES
  ((SELECT id FROM public.companies WHERE slug = 'an-x'), 'Seed', 1000000, '2021-01-10', 'published', 'https://a.test/x1'),
  ((SELECT id FROM public.companies WHERE slug = 'an-x'), 'Series A', 5000000, '2022-06-10', 'published', 'https://a.test/x2'),
  ((SELECT id FROM public.companies WHERE slug = 'an-y'), 'Seed', NULL, '2021-03-10', 'published', 'https://a.test/y1');
INSERT INTO public.deal_investors (deal_id, investor_id, role)
SELECT d.id, i.id, r FROM (VALUES
  ('https://a.test/x1', 'an-alpha', 'lead'), ('https://a.test/x1', 'an-beta', 'participant'),
  ('https://a.test/x2', 'an-gamma', 'lead'), ('https://a.test/x2', 'an-alpha', 'participant'),
  ('https://a.test/y1', 'an-beta', 'lead'), ('https://a.test/y1', 'an-alpha-2', 'participant')) v(u, slug, r)
JOIN public.deals d ON d.source_url = v.u JOIN public.investors i ON i.slug = v.slug;

SELECT public.rebuild_investor_analytics();
SELECT pg_temp.check((SELECT f.slug = 'an-alpha' FROM public.investor_vehicles v JOIN public.investors f ON f.id = v.investor_id
  JOIN public.investors x ON x.id = v.vehicle_id WHERE x.slug = 'an-alpha-2'), 'a numbered fund rolls up to its firm');
SELECT pg_temp.check((SELECT r.rounds = 2 AND r.led_other_joined = 1 AND r.other_led_joined = 1
  FROM public.investor_relationships r JOIN public.investors a ON a.id = r.investor_id JOIN public.investors b ON b.id = r.other_id
  WHERE a.slug = 'an-alpha' AND b.slug = 'an-beta'), 'co-investors: rounds together, each led once (the vehicle counts for the firm)');
SELECT pg_temp.check((SELECT s.rounds = 2 AND s.rounds_led = 1 AND s.local_rounds = 1 AND s.foreign_rounds = 1 AND s.sized_n = 1
  FROM public.investor_stats s JOIN public.investors i ON i.id = s.investor_id WHERE i.slug = 'an-alpha' AND s.year = 2021),
  'yearly stats: led vs joined, local vs foreign, n of sized rounds');
SELECT pg_temp.check((SELECT cr.round_no = 2 AND cr.step_up = 5 AND cr.months_since_prev BETWEEN 16 AND 18
  AND (SELECT id FROM public.investors WHERE slug = 'an-alpha') = ANY (cr.returning_ids)
  FROM public.company_rounds cr JOIN public.deals d ON d.id = cr.deal_id WHERE d.source_url = 'https://a.test/x2'),
  'company rounds: order, months between, step-up, who came back');

-- Reading: graph viewers only.
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000008a1', 'an-founder@test.local'), ('00000000-0000-0000-0000-0000000008a2', 'an-norole@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000008a1', 'founder') ON CONFLICT DO NOTHING;
DELETE FROM public.user_roles WHERE user_id = '00000000-0000-0000-0000-0000000008a2';
SELECT set_config('test.alpha', (SELECT id::text FROM public.investors WHERE slug = 'an-alpha'), true);
SELECT set_config('test.alpha2', (SELECT id::text FROM public.investors WHERE slug = 'an-alpha-2'), true);
SELECT set_config('test.x', (SELECT id::text FROM public.companies WHERE slug = 'an-x'), true);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000008a1","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000008a1', true);
SELECT pg_temp.check((SELECT (q->'follow_on'->>'n')::int = 2 AND (q->'follow_on'->>'raised')::int = 1
  AND jsonb_array_length(q->'follows') = 2 AND q->'follows' @> '[{"name":"Gamma Analytic Partners"}]'::jsonb
  AND q->'followed_by'->0->>'name' = 'Beta Analytic Capital' AND jsonb_array_length(q->'vehicles') = 1
  FROM public.investor_insights(current_setting('test.alpha')::uuid) q), 'insights: follow-on rate with n, who they follow and who follows them');
SELECT pg_temp.check((SELECT q->'is_vehicle_of'->>'name' = 'Alpha Analytic Ventures' FROM public.investor_insights(current_setting('test.alpha2')::uuid) q),
  'a vehicle''s page points to its firm');
SELECT pg_temp.check((SELECT jsonb_array_length(q->'rounds') = 2 AND q->'rounds'->1->'returning'->>0 = 'Alpha Analytic Ventures'
  AND (q->>'total_raised_usd')::numeric = 6000000 FROM public.company_round_history(current_setting('test.x')::uuid) q), 'round history in order');
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000008a2","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000008a2', true);
DO $$ BEGIN
  BEGIN PERFORM public.investor_insights(current_setting('test.alpha')::uuid); RAISE EXCEPTION 'FAILED: a user without a role read insights';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  insights need graph access'; END;
  BEGIN PERFORM 1 FROM public.investor_stats; RAISE EXCEPTION 'FAILED: stats table read directly';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  the tables are read through the checked functions'; END;
END $$;
RESET ROLE;
ROLLBACK;
