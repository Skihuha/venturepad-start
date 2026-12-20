-- ── Thesis sector words keep their digits (December 2026) ────────────────────
-- thesis_sector_key dropped digits, so the sign-up word "SaaS / B2B" became 'saasbb' and
-- never met deals tagged "Enterprise & SaaS" or "SaaS". Keep letters and digits.
CREATE OR REPLACE FUNCTION public.thesis_sector_key(_s text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE
    WHEN k IN ('hardwareiot', 'socialenterprise', 'other', '') THEN NULL
    WHEN k IN ('agtech', 'agritech', 'agriculture', 'agrifood') THEN 'agritech'
    WHEN k IN ('climatecleantech', 'climateenergy', 'climatetech', 'cleantech', 'energy', 'climate', 'renewableenergy') THEN 'climate'
    WHEN k IN ('saasb2b', 'enterprisesaas', 'saas', 'b2bsaas', 'enterprise') THEN 'saas'
    WHEN k IN ('ecommerce', 'ecommerceretail') THEN 'ecommerce'
    WHEN k IN ('aidata', 'ai', 'artificialintelligence') THEN 'ai'
    WHEN k IN ('edtech', 'education') THEN 'edtech'
    WHEN k IN ('healthtech', 'health', 'healthcare') THEN 'healthtech'
    WHEN k IN ('mediaentertainment', 'media', 'entertainment') THEN 'media'
    ELSE k END
  FROM (SELECT lower(regexp_replace(coalesce(_s, ''), '[^a-zA-Z0-9]', '', 'g')) AS k) x
$$;
