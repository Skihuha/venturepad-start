-- ─────────────────────────────────────────────────────────────────────────────
-- Graph G0: turn the portfolio lists stored on investor_listings into edges.
--  • listing → investor node through an external id (system 'investor_listing'),
--    so listings already imported as investors are reused, not duplicated
--  • claims from non-AI listings → edges, evidence 'listing_claim', confidence 0.6
--  • AI-generated listings that were AI-verified → edges, confidence 0.35
--  • AI-generated, unverified → NOT edges; companies go to graph_frontier (review)
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.investor_portfolio DROP CONSTRAINT IF EXISTS investor_portfolio_evidence_check;
ALTER TABLE public.investor_portfolio ADD CONSTRAINT investor_portfolio_evidence_check
  CHECK (evidence IN ('confirmed_deal', 'investor_listed', 'listing_claim', 'open_data', 'press', 'company_listed'));

INSERT INTO public.entity_external_ids (entity_type, entity_id, system, external_id)
SELECT 'investor', i.id, 'investor_listing', i.source_ref
FROM public.investors i
WHERE i.source = 'investor_listings' AND i.source_ref IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO public.graph_runs (source, notes) VALUES ('investor_listings_portfolio', 'G0 seed from investor_listings.portfolio_companies');

SELECT public.graph_ingest(coalesce(jsonb_agg(jsonb_build_object(
  'investor', jsonb_build_object(
    'name', coalesce(nullif(trim(l.organization), ''), l.name), 'website', l.website,
    'system', 'investor_listing', 'external_id', l.id::text, 'depth', 0,
    'extra', jsonb_build_object('description', l.description, 'source_url', l.website)),
  'company', jsonb_build_object(
    'name', trim(e->>'name'), 'depth', 1,
    'extra', jsonb_build_object('sectors', CASE WHEN nullif(trim(e->>'sector'), '') IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(trim(e->>'sector')) END)),
  'edge', jsonb_build_object(
    'evidence', 'listing_claim', 'source_url', l.website,
    'source_name', 'VenturePrep investor listing',
    'confidence', CASE WHEN coalesce(l.is_ai_generated, false) THEN 0.35 ELSE 0.6 END)
)), '[]'::jsonb), 'investor_listings')
FROM public.investor_listings l
CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(l.portfolio_companies::jsonb) = 'array' THEN l.portfolio_companies::jsonb ELSE '[]'::jsonb END) e
WHERE nullif(trim(e->>'name'), '') IS NOT NULL
  AND (NOT coalesce(l.is_ai_generated, false) OR coalesce(l.ai_verified, false));

-- Unverified AI-generated claims: queue for review, don't assert them.
INSERT INTO public.graph_frontier (entity_type, name, depth, discovered_from_type, discovered_from_id, source_url, status, last_error)
SELECT DISTINCT ON (public.graph_norm(trim(e->>'name')))
  'company', trim(e->>'name'), 1, 'investor_listing', l.id, l.website, 'review',
  'Portfolio claim from an unverified AI-generated listing: confirm before linking'
FROM public.investor_listings l
CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(l.portfolio_companies::jsonb) = 'array' THEN l.portfolio_companies::jsonb ELSE '[]'::jsonb END) e
WHERE nullif(trim(e->>'name'), '') IS NOT NULL
  AND coalesce(l.is_ai_generated, false) AND NOT coalesce(l.ai_verified, false)
ON CONFLICT DO NOTHING;

UPDATE public.graph_runs SET finished_at = now() WHERE source = 'investor_listings_portfolio' AND finished_at IS NULL;
SELECT public.refresh_graph_edges();
