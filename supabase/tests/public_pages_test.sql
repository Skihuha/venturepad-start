-- Public answer pages: only groups past the bar get one, a list we read from is never the
-- source, grants and untyped names don't count, at most 10 names, and visitors can read the
-- finished pages and nothing behind them.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;

CREATE FUNCTION pg_temp.seed(_cc text, _sector text, _rounds int, _per int, _tag text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE c uuid; d uuid; v uuid; r int; k int;
BEGIN
  FOR r IN 1.._rounds LOOP
    INSERT INTO public.companies (slug, name, hq_country, sectors) VALUES (_tag || '-co-' || r, initcap(_tag) || ' Startup ' || chr(64 + r), _cc, ARRAY[_sector]) RETURNING id INTO c;
    INSERT INTO public.deals (company_id, stage, amount_usd, date_announced, date_precision, source_url, status, scope, dedupe_key)
      VALUES (c, 'Seed', 1000000 * r, current_date - 20 * r, CASE WHEN r = 2 THEN 'year' ELSE 'day' END, 'https://news.test/' || _tag || r || '?utm_source=rss', 'published', 'startup', _tag || r) RETURNING id INTO d;
    FOR k IN 1.._per LOOP
      INSERT INTO public.investors (slug, name, investor_type, entity_kind) VALUES (_tag || '-inv-' || r || '-' || k, _tag || chr(64 + r) || chr(64 + k) || ' Backers', 'vc', 'organization') RETURNING id INTO v;
      INSERT INTO public.deal_investors (deal_id, investor_id, role) VALUES (d, v, 'participant');
    END LOOP;
  END LOOP;
END $$;
SELECT pg_temp.seed('ZM', 'Fintech', 10, 3, 'keft');
SELECT pg_temp.seed('MW', 'Fintech', 3, 3, 'ghft');

-- One busy fund, one untyped name, one grant maker, and a round only a list reports.
INSERT INTO public.investors (slug, name, investor_type, entity_kind) VALUES ('busy-fund-pp', 'Zebra Busy Fund', 'vc', 'organization'), ('untyped-pp', 'Untyped Name PP', 'unknown', 'organization'), ('grant-pp', 'Grant Maker PP', 'dfi', 'organization');
INSERT INTO public.deal_investors (deal_id, investor_id, role)
  SELECT d.id, i.id, CASE i.slug WHEN 'grant-pp' THEN 'grant_maker' ELSE 'participant' END FROM public.deals d, public.investors i
   WHERE d.dedupe_key IN ('keft1','keft2','keft3','keft4','keft5','keft6') AND i.slug IN ('busy-fund-pp', 'untyped-pp', 'grant-pp');
UPDATE public.deals SET source_url = 'https://www.sme-supportcentre.com/x' WHERE dedupe_key = 'keft10';
DELETE FROM public.deal_sources WHERE deal_id = (SELECT id FROM public.deals WHERE dedupe_key = 'keft10');

-- The same round again under a longer name.
WITH c AS (INSERT INTO public.companies (slug, name, hq_country, sectors) VALUES ('keft-twin', (SELECT name || ' Payments' FROM public.companies WHERE slug = 'keft-co-1'), 'ZM', ARRAY['Fintech']) RETURNING id),
     d AS (INSERT INTO public.deals (company_id, stage, amount_usd, date_announced, date_precision, source_url, status, scope, dedupe_key)
           SELECT id, 'Seed', 1000000, current_date - 22, 'day', 'https://news.test/twin', 'published', 'startup', 'kefttwin' FROM c RETURNING id)
INSERT INTO public.deal_investors (deal_id, investor_id, role) SELECT d.id, i.id, 'participant' FROM d, public.investors i WHERE i.slug = 'busy-fund-pp';

SELECT public.rebuild_public_pages();
SELECT pg_temp.check((SELECT count(*) FROM public.public_pages WHERE key = 'investors/zambia/fintech') = 1, 'a group past the bar gets a page');
SELECT pg_temp.check((SELECT count(*) FROM public.public_pages WHERE key LIKE 'investors/malawi/%') = 0, 'a thin group gets none');
SELECT pg_temp.check((SELECT jsonb_array_length(value->'top') FROM public.public_pages WHERE key = 'investors/zambia/fintech') = 10, 'at most 10 names');
SELECT pg_temp.check((SELECT value->'top'->0->>'name' FROM public.public_pages WHERE key = 'investors/zambia/fintech') = 'Zebra Busy Fund', 'the investor in most startups comes first');
SELECT pg_temp.check((SELECT value->'top'->0->>'page' FROM public.public_pages WHERE key = 'investors/zambia/fintech') = 'busy-fund-pp', 'and links to its own page');
SELECT pg_temp.check((SELECT value::text FROM public.public_pages WHERE key = 'investors/zambia/fintech') !~ 'sme-support|utm_|Untyped|Grant Maker', 'no list address, tracking tag, untyped name or grant maker');
SELECT pg_temp.check((SELECT (value->>'rounds')::int FROM public.public_pages WHERE key = 'investors/zambia/fintech') = 9, 'a round without an article of its own is left out');
SELECT pg_temp.check((SELECT value::text FROM public.public_pages WHERE key = 'investors/zambia/fintech') !~ 'twin', 'one round under two names counts once');
SELECT pg_temp.check((SELECT value->'latest'->1->>'date' FROM public.public_pages WHERE key = 'investors/zambia/fintech') ~ '^\d{4}$', 'a year-only date shows the year only');
SELECT pg_temp.check((SELECT value->'stages' FROM public.public_pages WHERE key = 'seed-round-size') IS NOT NULL, 'seed size page exists');
SELECT pg_temp.check((SELECT value->'countries' FROM public.public_pages WHERE key = 'seed-round-size')::text !~ 'Malawi', 'no median from under 10 rounds');

-- A page that is up survives a small dip, but not a collapse.
UPDATE public.deals SET status = 'rejected' WHERE dedupe_key IN ('keft7', 'keft8', 'keft9');
SELECT public.rebuild_public_pages();
SELECT pg_temp.check((SELECT count(*) FROM public.public_pages WHERE key = 'investors/zambia/fintech') = 1, 'a small dip keeps the page');
UPDATE public.deals SET status = 'rejected' WHERE dedupe_key IN ('keft5', 'keft6');
SELECT public.rebuild_public_pages();
SELECT pg_temp.check((SELECT count(*) FROM public.public_pages WHERE key = 'investors/zambia/fintech') = 0, 'a collapse takes it down');

SELECT pg_temp.check(NOT has_table_privilege('anon', 'public.public_pages', 'SELECT') AND NOT has_table_privilege('authenticated', 'public.public_pages', 'SELECT'), 'the table is closed');
SELECT pg_temp.check(NOT has_function_privilege('anon', 'public.rebuild_public_pages()', 'EXECUTE') AND NOT has_function_privilege('authenticated', 'public.rebuild_public_pages()', 'EXECUTE'), 'only the job rebuilds');
SELECT pg_temp.check(has_function_privilege('anon', 'public.public_page(text)', 'EXECUTE') AND has_function_privilege('anon', 'public.public_page_index()', 'EXECUTE'), 'visitors read finished pages');
SELECT pg_temp.check(NOT has_function_privilege('anon', 'public.admin_traffic_sources(timestamptz)', 'EXECUTE'), 'visitors cannot read traffic');
DO $$ BEGIN
  PERFORM public.admin_traffic_sources(now()); RAISE EXCEPTION 'FAILED: a non-admin read traffic';
EXCEPTION WHEN OTHERS THEN IF SQLERRM <> 'admins only' THEN RAISE; END IF; RAISE NOTICE 'ok  traffic is for admins'; END $$;
ROLLBACK;
