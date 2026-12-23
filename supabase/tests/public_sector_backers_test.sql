-- Homepage "See who funds startups like mine" (20261231560000).
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;
GRANT EXECUTE ON FUNCTION pg_temp.check(boolean, text) TO anon, authenticated;

-- the test database comes with investors of its own: count what this file adds
SELECT set_config('t.before', public.public_sector_backers('agri')->>'total', true);
INSERT INTO public.companies (slug, name, hq_country, sectors) SELECT 'sb-' || n, 'Zeb Farm ' || n, 'KE', ARRAY['Agritech'] FROM generate_series(1, 5) n;
INSERT INTO public.companies (slug, name, hq_country, sectors) VALUES ('sb-list', 'Qux Harvest', 'KE', ARRAY['Agritech']), ('sb-old', 'Old Grain', 'KE', ARRAY['Agritech']);
INSERT INTO public.investors (slug, name, investor_type, entity_kind, is_active)
SELECT 'sb-vc' || n, 'SB Fund ' || n, 'vc', 'organization', true FROM generate_series(1, 4) n;
INSERT INTO public.investors (slug, name, investor_type, entity_kind, is_active) VALUES ('sb-dfi', 'SB Development Bank', 'dfi', 'organization', true);
INSERT INTO public.deals (company_id, stage, date_announced, status, scope, source_url)
SELECT id, 'Seed', current_date - 20, 'published', 'startup', CASE slug WHEN 'sb-list' THEN 'https://www.sme-supportcentre.com/x' ELSE 'https://news.test/' || to_char(current_date - 20, 'YYYY/MM/') || slug END
  FROM public.companies WHERE slug LIKE 'sb-%';
UPDATE public.deals SET scope = 'startup' WHERE source_url LIKE 'https://news.test/%/sb-%' OR source_url LIKE '%sme-supportcentre.com/x';
-- fund 1 backed 5, fund 2 four, fund 3 three, fund 4 only the round we read from a list; the bank backed all
-- an old article filed under the day we read it: its address says 2019
UPDATE public.deals SET source_url = 'https://news.test/2019/05/old-grain' WHERE source_url LIKE '%/sb-old';
INSERT INTO public.investors (slug, name, investor_type, entity_kind, is_active) VALUES ('sb-stale', 'SB Stale Fund', 'vc', 'organization', true), ('sb-vc1ea', 'SB Fund 1 East Africa', 'vc', 'organization', true);
INSERT INTO public.deal_investors (deal_id, investor_id, role)
SELECT d.id, i.id, 'participant' FROM public.deals d JOIN public.companies c ON c.id = d.company_id, public.investors i
 WHERE (c.slug ~ '^sb-[1-5]$' AND i.slug IN ('sb-vc1', 'sb-vc2', 'sb-vc3') AND right(c.slug, 1)::int <= 6 - right(i.slug, 1)::int)
    OR (c.slug = 'sb-list' AND i.slug = 'sb-vc4') OR (c.slug ~ '^sb-[1-5]$' AND i.slug IN ('sb-dfi', 'sb-vc1ea')) OR (c.slug = 'sb-old' AND i.slug = 'sb-stale');
DELETE FROM public.public_sector_backers_cache;
DELETE FROM public.public_stats_cache;

SET LOCAL ROLE anon;
SELECT pg_temp.check(jsonb_array_length(public.public_sector_backers('agri')->'investors') = 3, 'a visitor sees three investors');
SELECT pg_temp.check(public.public_sector_backers('agri')->'investors'->0->>'name' = 'SB Fund 1', 'the one that backed most comes first');
SELECT pg_temp.check(public.public_sector_backers('agri')::text !~ 'Development Bank', 'development banks are not suggested to early founders');
SELECT pg_temp.check(public.public_sector_backers('agri')::text !~ 'sme-support|SB Fund 4', 'a list we read from is never shown');
SELECT pg_temp.check(public.public_sector_backers('agri')::text !~ 'Stale', 'a round whose date the article contradicts is left out');
SELECT pg_temp.check(public.public_sector_backers('agri')::text !~ 'East Africa', 'a fund family shows once');
SELECT pg_temp.check((public.public_sector_backers('agri')->>'total')::int = current_setting('t.before')::int + 7, 'the total counts every investor in the sector');
SELECT pg_temp.check(public.public_sector_backers('agri')->'investors'->0->'latest'->>'url' LIKE 'https://news.test/%', 'each comes with its article');
SELECT pg_temp.check(public.public_sector_backers('.*') IS NULL AND public.public_sector_backers(NULL) IS NULL, 'only the listed sectors work');
SELECT pg_temp.check((public.public_stats()->>'backers')::int >= 5 AND public.public_stats() ? 'rounds', 'the homepage counts investors with a round');
RESET ROLE;
SELECT pg_temp.check(NOT has_table_privilege('anon', 'public.public_sector_backers_cache', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.public_sector_backers_cache', 'SELECT'), 'the saved answers cannot be read directly');
SELECT pg_temp.check((SELECT count(*) FROM public.public_sector_backers_cache) = 1, 'the answer is kept, and unknown sectors are not');
ROLLBACK;
