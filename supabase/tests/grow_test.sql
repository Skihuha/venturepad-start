-- Grow: types from plain names only; funds add rounds that an admin approves into the data
-- (citing the fund's link, confirmed by the fund); give-to-get passes; quarterly reports;
-- active funds' websites join the history reader.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;

SELECT pg_temp.check(public.investor_type_from_name('Kenya Commercial Bank') = 'bank' AND public.investor_type_from_name('Novastar Ventures') = 'vc'
  AND public.investor_type_from_name('Bank of Industry Ventures') = 'vc' AND public.investor_type_from_name('IFC') = 'dfi'
  AND public.investor_type_from_name('Lagos Angel Network') = 'angel_network' AND public.investor_type_from_name('Mastercard Foundation') = 'foundation'
  AND public.investor_type_from_name('Partech Africa') IS NULL AND public.investor_type_from_name('Bankable Ideas') IS NULL,
  'types only where the name says it plainly');
SELECT pg_temp.check(public.site_domain('https://www.Novastarventures.com/portfolio') = 'novastarventures.com', 'site domain');

INSERT INTO auth.users (id, email) VALUES ('00000000-0000-0000-0000-0000000013a1', 'gr-fund@test.local'), ('00000000-0000-0000-0000-0000000013a2', 'gr-admin@test.local');
INSERT INTO public.user_roles (user_id, role) VALUES ('00000000-0000-0000-0000-0000000013a1', 'investor'), ('00000000-0000-0000-0000-0000000013a2', 'admin') ON CONFLICT DO NOTHING;
INSERT INTO public.investors (slug, name, website, hq_country, claimed_by) VALUES ('gr-fund', 'Grow Test Capital', 'https://grow-fund.test', 'KE', '00000000-0000-0000-0000-0000000013a1');
SELECT set_config('test.fund', (SELECT id::text FROM public.investors WHERE slug = 'gr-fund'), true);

-- Fund sites: three published rounds since 2019 put the fund's site in the reader.
INSERT INTO public.companies (slug, name) SELECT 'gr-co-' || g, 'Grow Co ' || g FROM generate_series(1, 3) g;
INSERT INTO public.deals (company_id, stage, date_announced, status, source_url)
  SELECT c.id, 'Seed', '2024-03-01', 'published', 'https://gr.test/' || c.slug FROM public.companies c WHERE c.slug LIKE 'gr-co-%';
INSERT INTO public.deal_investors (deal_id, investor_id, role) SELECT d.id, current_setting('test.fund')::uuid, 'participant' FROM public.deals d WHERE d.source_url LIKE 'https://gr.test/%';
SELECT public.history_add_fund_sites(1000);
SELECT pg_temp.check((SELECT kind = 'fund' AND africa FROM public.history_sites WHERE domain = 'grow-fund.test'), 'an active fund''s site joins the history reader');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000013a1","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000013a1', true);
SELECT set_config('test.sub', public.fund_submit_round(current_setting('test.fund')::uuid, 'Grow Submitted Co', '2025-06-01',
  'https://grow-fund.test/news/we-invested', 'Seed', 750000, 'USD', 'lead', 'KE')::text, true);
DO $$ BEGIN
  BEGIN PERFORM public.fund_submit_round(current_setting('test.fund')::uuid, 'Later Co', (now() + interval '10 days')::date, 'https://grow-fund.test/x'); RAISE EXCEPTION 'FAILED: a future round';
  EXCEPTION WHEN raise_exception THEN RAISE NOTICE 'ok  no rounds in the future'; END;
  BEGIN PERFORM public.admin_fund_submission_decide(current_setting('test.sub')::uuid, true); RAISE EXCEPTION 'FAILED: a fund approved its own round';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok  only admins approve'; END;
END $$;

SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000013a2","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000013a2', true);
SELECT pg_temp.check(jsonb_array_length(public.admin_fund_submissions('pending')) = 1, 'the admin sees the submission');
SELECT set_config('test.deal', public.admin_fund_submission_decide(current_setting('test.sub')::uuid, true, 'Checked the fund''s post')->>'deal_id', true);
RESET ROLE;
SELECT pg_temp.check((SELECT d.status = 'published' AND d.source_url = 'https://grow-fund.test/news/we-invested' AND d.amount_usd = 750000
  FROM public.deals d WHERE d.id = current_setting('test.deal')::uuid), 'an approved round is published, citing the fund''s page');
SELECT pg_temp.check((SELECT role = 'lead' AND confirmed_by_fund FROM public.deal_investors WHERE deal_id = current_setting('test.deal')::uuid
  AND investor_id = current_setting('test.fund')::uuid), 'the fund is on it as it said, confirmed');

-- Give to get: two approved rounds in 90 days.
INSERT INTO public.fund_round_submissions (user_id, investor_id, company_name, round_date, source_url, status, decided_at)
  VALUES ('00000000-0000-0000-0000-0000000013a1', current_setting('test.fund')::uuid, 'Grow Other Co', '2025-01-01', 'https://grow-fund.test/2', 'approved', now());
SELECT pg_temp.check(public.give_to_get_grant() >= 1, 'a contributing fund gets Market Pro');
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.billing_passes WHERE user_id = '00000000-0000-0000-0000-0000000013a1' AND product_id = 'data_contributor'), 'one pass');
SELECT public.give_to_get_grant();
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.billing_passes WHERE user_id = '00000000-0000-0000-0000-0000000013a1' AND product_id = 'data_contributor'),
  'not given twice while one is running');

-- Quarterly report.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000013a2","role":"authenticated"}', true);
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000013a2', true);
SELECT pg_temp.check((public.admin_draft_report('2024-02-10', 'quarter')->>'rounds')::int >= 3, 'a quarter''s report counts its three months');
SELECT public.admin_publish_report('2024-01-01', NULL, 'quarter');
SELECT pg_temp.check(public.market_report_list() @> '[{"month":"2024-01-01","period":"quarter","status":"published"}]'::jsonb, 'the quarter is published');
SELECT pg_temp.check((public.admin_draft_report('2024-01-01')->>'period') = 'month', 'a month report for the same start still works');
RESET ROLE;
ROLLBACK;
