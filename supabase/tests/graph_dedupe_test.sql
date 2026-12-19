-- One node per investor: an ambiguous name never creates another copy; name-only
-- copies fold into the real node with their rounds, team and fund news.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;

-- Two real funds share a name (different websites), so the name alone is ambiguous.
INSERT INTO public.investors (slug, name, website, investor_type, profile_depth)
VALUES ('twin-fund-a', 'Twin Fund Test', 'https://twin-a.test', 'vc', 'full'),
       ('twin-fund-b', 'Twin Fund Test', 'https://twin-b.test', 'vc', 'thin');

-- The same round read three times (a feed, a backfill, the SME list).
SELECT public.deal_radar_ingest('https://news.test/twinco', 'news.test', '{
  "kind": "deal", "company": {"name": "TwinCo Test"}, "round": "Seed", "amount_usd": 500000, "date": "2026-12-01",
  "investors": [{"name": "Twin Fund Test", "lead": true}, {"name": "Partner Capital Test", "lead": false}],
  "people": [{"name": "Ada Lovelace Test", "title": "Partner", "org": "Twin Fund Test"}], "new_fund": null}'::jsonb)
FROM generate_series(1, 3);

SELECT pg_temp.check((SELECT count(*) = 2 FROM public.investors WHERE name_norm = public.graph_norm('Twin Fund Test')),
  'an ambiguous name does not make another node');
SELECT pg_temp.check((SELECT i.slug = 'twin-fund-a' FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id
  JOIN public.deals d ON d.id = di.deal_id WHERE d.source_url = 'https://news.test/twinco' AND di.role = 'lead'),
  'it goes to the best-known node');
SELECT pg_temp.check((SELECT count(*) = 2 FROM public.deal_investors di JOIN public.deals d ON d.id = di.deal_id
  WHERE d.source_url = 'https://news.test/twinco'), 'the round lists each investor once');

-- Copies made by the old resolver: name only, one with a round, a team member and fund news.
INSERT INTO public.investors (slug, name, profile_depth) VALUES ('twin-copy-1', 'Twin Fund Test', 'thin'), ('twin-copy-2', 'Twin Fund Test', 'thin');
INSERT INTO public.deal_investors (deal_id, investor_id, role)
SELECT d.id, i.id, 'participant' FROM public.deals d, public.investors i
WHERE d.source_url = 'https://news.test/twinco' AND i.slug IN ('twin-copy-1', 'twin-copy-2');
INSERT INTO public.investor_team (investor_id, name, name_key, title)
SELECT id, 'Grace Hopper Test', 'grace hopper test', 'Associate' FROM public.investors WHERE slug = 'twin-copy-1';
INSERT INTO public.fund_news (investor_id, title, url) SELECT id, 'Fund II', 'https://news.test/fund2' FROM public.investors WHERE slug = 'twin-copy-2';

SELECT pg_temp.check((SELECT (public.graph_fold_name_only()->>'investors_folded')::int >= 2), 'name-only copies fold');
SELECT pg_temp.check((SELECT count(*) = 2 FROM public.investors WHERE name_norm = public.graph_norm('Twin Fund Test')),
  'only the two real funds remain');
SELECT pg_temp.check((SELECT count(*) = 2 FROM public.deal_investors di JOIN public.deals d ON d.id = di.deal_id
  WHERE d.source_url = 'https://news.test/twinco'), 'the copies'' rounds join the kept node, once');
SELECT pg_temp.check((SELECT i.slug = 'twin-fund-a' FROM public.investor_team t JOIN public.investors i ON i.id = t.investor_id
  WHERE t.name_key = 'grace hopper test'), 'team members move with a merge');
SELECT pg_temp.check((SELECT i.slug = 'twin-fund-a' FROM public.fund_news f JOIN public.investors i ON i.id = f.investor_id
  WHERE f.url = 'https://news.test/fund2'), 'fund news moves with a merge');
SELECT pg_temp.check((SELECT (public.graph_fold_name_only()->>'investors_folded')::int = 0), 'nothing left to fold');

ROLLBACK;
