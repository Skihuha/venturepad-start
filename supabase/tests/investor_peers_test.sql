-- Investor Match peers: investors in a round count as backing that company's sector; an
-- untagged company is placed by its description ("deliver better care" is not logistics);
-- rounds older than the window don't count as recent; nearby sectors are kept apart; the
-- sector map lists recent rounds with every investor.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;

-- A logistics round in Kenya (2025), and an old one (2020), both from the news.
SELECT public.deal_radar_ingest('https://news.test/truckly', 'news.test', '{
  "kind":"deal","company":{"name":"Truckly Peer","country":"KE","sector":"Logistics","website":null},
  "round":"Seed","amount_usd":3000000,"date":"2025-04-21",
  "investors":[{"name":"Round Backer Peer","lead":true},{"name":"Second Backer Peer","lead":false}],
  "people":[],"new_fund":null}'::jsonb);
SELECT public.deal_radar_ingest('https://news.test/oldhaul', 'news.test', '{
  "kind":"deal","company":{"name":"Old Haul Peer","country":"EG","sector":"Logistics","website":null},
  "round":"Seed","amount_usd":1000000,"date":"2020-01-29",
  "investors":[{"name":"Old Backer Peer","lead":false}],
  "people":[],"new_fund":null}'::jsonb);

-- Untagged companies on portfolio pages: one real logistics company, one that only "delivers care",
-- and one in a sector next to logistics.
DO $$
DECLARE inv uuid; c1 uuid; c2 uuid; c3 uuid; c4 uuid;
BEGIN
  c1 := public.graph_upsert_node('company', 'Lastmile Desc Peer', NULL, NULL, NULL, 'test');
  UPDATE public.companies SET sectors = '{}', hq_country = NULL, description = 'Last-mile delivery for small shops in Nairobi.' WHERE id = c1;
  c2 := public.graph_upsert_node('company', 'Clinic Desc Peer', NULL, NULL, NULL, 'test');
  UPDATE public.companies SET sectors = '{}', hq_country = NULL, description = 'Helps primary care clinics in Nairobi deliver better care.' WHERE id = c2;
  c3 := public.graph_upsert_node('company', 'Boda Near Peer', NULL, NULL, NULL, 'test');
  UPDATE public.companies SET sectors = '{Mobility}', hq_country = 'KE' WHERE id = c3;
  c4 := public.graph_upsert_node('company', 'Berlin Freight Peer', NULL, NULL, NULL, 'test');
  UPDATE public.companies SET sectors = '{Logistics}', hq_country = 'DE', description = NULL WHERE id = c4;

  inv := public.graph_upsert_node('investor', 'Desc Backer Peer', NULL, NULL, NULL, 'test');
  INSERT INTO public.investor_portfolio (investor_id, company_id, evidence) VALUES (inv, c1, 'investor_listed');
  inv := public.graph_upsert_node('investor', 'Clinic Backer Peer', NULL, NULL, NULL, 'test');
  INSERT INTO public.investor_portfolio (investor_id, company_id, evidence) VALUES (inv, c2, 'investor_listed');
  UPDATE public.investors SET sectors_focus = '{Healthtech}', countries_focus = '{KE}' WHERE id = inv;
  inv := public.graph_upsert_node('investor', 'Near Backer Peer', NULL, NULL, NULL, 'test');
  INSERT INTO public.investor_portfolio (investor_id, company_id, evidence) VALUES (inv, c3, 'investor_listed');
  inv := public.graph_upsert_node('investor', 'Berlin Backer Peer', NULL, NULL, NULL, 'test');
  INSERT INTO public.investor_portfolio (investor_id, company_id, evidence) VALUES (inv, c4, 'investor_listed');
  UPDATE public.investors SET countries_focus = '{KE}' WHERE id = inv;
END $$;

CREATE TEMP TABLE c AS
SELECT * FROM public.investor_agent_candidates(
  ARRAY['%logistic%','%freight%'], ARRAY['%agnostic%'], ARRAY['%seed%'], 'KE',
  ARRAY['KE','EAST_AFRICA','UG','TZ','RW','AFRICA'], ARRAY['KE','EG','NG','UG','TZ','RW','ZA','GH'],
  ARRAY['vc','unknown','other','angel'], '{}'::uuid[],
  '\y(?:logistic|freight|truck|last[- ]mile|courier|deliver(?:y|ies)\y)', '\y(?:mobility|transport|e-?commerce)',
  '\y(?:kenya|nairobi|mombasa)', '\y(?:africa|kenya|nairobi|egypt|cairo)', '2023-12-13')
WHERE name LIKE '%Peer';

SELECT pg_temp.check((SELECT peer_n = 1 AND peer_recent = 1 AND peer_local = 1 AND peers->0->>'name' = 'Truckly Peer'
  AND peers->0->>'date' = '2025-04-21' AND (peers->0->>'lead')::boolean FROM c WHERE name = 'Round Backer Peer'), 'peers: lead investor in a recent Kenyan round');
SELECT pg_temp.check((SELECT peer_n = 1 AND peer_recent = 1 AND NOT (peers->0->>'lead')::boolean FROM c WHERE name = 'Second Backer Peer'), 'peers: co-investor counts too');
SELECT pg_temp.check((SELECT peer_n = 1 AND peer_recent = 0 AND peer_local = 0 FROM c WHERE name = 'Old Backer Peer'), 'peers: a 2020 round is not recent');
SELECT pg_temp.check((SELECT peer_recent_local = 1 FROM c WHERE name = 'Round Backer Peer'), 'peers: a recent round in Kenya');
SELECT pg_temp.check((SELECT peer_recent_local = 0 AND peer_local = 1 FROM c WHERE name = 'Desc Backer Peer'), 'peers: a portfolio page has no round date');
SELECT pg_temp.check((SELECT peer_n = 1 AND peer_local = 1 AND peers->0->>'date' IS NULL FROM c WHERE name = 'Desc Backer Peer'), 'peers: untagged company placed by its description');
SELECT pg_temp.check(NOT EXISTS (SELECT 1 FROM c WHERE name = 'Clinic Backer Peer'), 'peers: "deliver better care" is not logistics');
SELECT pg_temp.check((SELECT peer_n = 0 AND near_n = 1 AND (peers->0->>'near')::boolean FROM c WHERE name = 'Near Backer Peer'), 'peers: nearby sector kept apart');
SELECT pg_temp.check((SELECT peer_n = 0 AND port_sector = 1 FROM c WHERE name = 'Berlin Backer Peer'), 'peers: a logistics company outside Africa is not a peer');

CREATE TEMP TABLE m AS
SELECT * FROM public.investor_sector_map(
  '\y(?:logistic|freight|truck|last[- ]mile|courier|deliver(?:y|ies)\y)', '\y(?:mobility|transport|e-?commerce)', 'KE',
  '\y(?:kenya|nairobi|mombasa)', ARRAY['KE','EAST_AFRICA','UG','TZ','RW','AFRICA'], ARRAY['KE','EG','NG','UG','TZ','RW','ZA','GH'],
  '\y(?:africa|kenya|nairobi|egypt|cairo)', '2023-12-13')
WHERE company LIKE '%Peer';
SELECT pg_temp.check((SELECT local AND NOT near AND last_round = '2025-04-21' AND jsonb_array_length(investors) = 2 FROM m WHERE company = 'Truckly Peer'), 'map: recent round with both investors');
SELECT pg_temp.check(NOT EXISTS (SELECT 1 FROM m WHERE company = 'Old Haul Peer'), 'map: old rounds left out');

ROLLBACK;
