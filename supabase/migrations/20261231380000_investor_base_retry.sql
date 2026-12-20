-- ── Investor head office countries: ask again ────────────────────────────────
-- A country left blank is asked again after 30 days: the model's "sure" flag varies between
-- runs, and a blank after one run shouldn't be final. The run at 08:49 UTC on 20 Dec, the
-- first after 20261231370000, was sure of no country at all (British International Investment,
-- FMO and Algebra Ventures among them), so those investors are asked again now.
CREATE OR REPLACE FUNCTION public.investor_type_next(_n integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT coalesce(jsonb_agg(x), '[]'::jsonb) FROM (
    SELECT i.id, i.name, i.website, left(i.description, 300) AS description, i.entity_kind, i.hq_country,
           coalesce(i.investor_type, 'unknown') AS type_on_file,
           (SELECT string_agg(q, ' | ') FROM (SELECT left(di.quote, 200) AS q FROM public.deal_investors di
              WHERE di.investor_id = i.id AND di.quote IS NOT NULL ORDER BY di.deal_id LIMIT 3) z) AS words,
           (SELECT count(*) FROM public.deal_investors di JOIN public.deals d ON d.id = di.deal_id
             WHERE di.investor_id = i.id AND d.status = 'published') AS rounds,
           EXISTS (SELECT 1 FROM public.deal_investors di JOIN public.deals d ON d.id = di.deal_id
                    WHERE di.investor_id = i.id AND di.role = 'lead' AND d.status = 'published' AND d.scope = 'startup'
                      AND d.date_announced >= (now() AT TIME ZONE 'Africa/Nairobi')::date - 730) AS recent_lead
      FROM public.investors i
     WHERE ((coalesce(i.investor_type, 'unknown') = 'unknown' AND i.type_checked_at IS NULL)
            OR (i.hq_country IS NULL AND (i.hq_checked_at IS NULL OR i.hq_checked_at < now() - interval '30 days')))
       AND i.is_active IS DISTINCT FROM false
       AND EXISTS (SELECT 1 FROM public.deal_investors di JOIN public.deals d ON d.id = di.deal_id
                    WHERE di.investor_id = i.id AND d.status = 'published')
     ORDER BY recent_lead DESC, rounds DESC, i.name
     LIMIT least(greatest(_n, 1), 40)) x
$function$;

UPDATE public.investors SET hq_checked_at = NULL
 WHERE hq_country IS NULL AND hq_checked_at >= '2026-12-20 08:40:00+00' AND hq_checked_at < '2026-12-20 08:55:00+00';
