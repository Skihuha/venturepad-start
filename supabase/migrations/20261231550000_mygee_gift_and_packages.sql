-- ── MyGee's gift, applications in packages, and a funnel without scripts ─────
-- 1. The welcome gift no longer runs out after 7 days: 2 deck reviews, 2 pitch
--    practices and 2 investor profiles that stay until they're used (paid packages
--    are still used first: billing_take takes from the pass that ends soonest).
--    Gifts already given get the same, so nobody lost one by not getting to it.
-- 2. Every package on sale includes applications written with MyGee (unit 'gee',
--    one use = one whole application). Before this, none did.
-- 3. admin_funnel leaves out scripted sign-ups (first screen passed in under 2
--    seconds and never finished) and counts people who paid more than once.
-- Roll back: UPDATE billing_products for 'welcome' to hours 168 and
-- {"deck":1,"meeting":1,"investor":2}; remove 'gee' from the five packages.

UPDATE public.billing_products
   SET name = 'MyGee''s gift', tagline = 'Yours until you use it', hours = 876000,   -- 100 years: no end date
       allowances = '{"deck":2,"meeting":2,"investor":2}'::jsonb
 WHERE id = 'welcome';

UPDATE public.billing_passes
   SET ends_at = now() + interval '876000 hours', allowances = '{"deck":2,"meeting":2,"investor":2}'::jsonb
 WHERE product_id = 'welcome';

UPDATE public.billing_products p
   SET allowances = p.allowances || jsonb_build_object('gee', v.n)
  FROM (VALUES ('day', 3), ('deal', 5), ('pitch', 10), ('week', 15), ('month', 40)) AS v(id, n)
 WHERE p.id = v.id;

CREATE OR REPLACE FUNCTION public.handle_new_user_extras()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE w record;
BEGIN
  INSERT INTO public.user_credits (user_id, balance) VALUES (NEW.id, 0) ON CONFLICT DO NOTHING;
  SELECT * INTO w FROM public.billing_products WHERE id = 'welcome' AND active;
  IF FOUND THEN
    INSERT INTO public.billing_passes (user_id, product_id, ends_at, allowances)
      VALUES (NEW.id, w.id, now() + make_interval(hours => w.hours), w.allowances);
  END IF;
  INSERT INTO public.notifications (user_id, type, title, message, link)
    VALUES (NEW.id, 'welcome', 'A gift from MyGee, your co-founder',
            '2 deck reviews, 2 pitch practices and 2 investor profiles, yours until you use them. Founder DNA is free too: start there.', '/agent0');
  RETURN NEW;
END; $$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user_extras() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_funnel(_since timestamptz DEFAULT now() - interval '30 days')
RETURNS TABLE (event text, people bigint, total bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'admins only'; END IF;
  RETURN QUERY
  WITH team AS (
    SELECT ur.user_id FROM public.user_roles ur WHERE ur.role = 'admin'
    UNION SELECT ae.user_id FROM public.analytics_excluded ae
  ), team_tokens AS (
    SELECT us.session_token FROM public.user_sessions us
     WHERE us.user_id IN (SELECT user_id FROM team)
        OR us.user_agent ~* '(headless|bot|crawl|spider|lighthouse|pagespeed|puppeteer|playwright|selenium)'
  ), scripted AS (
    SELECT s.session_token FROM public.funnel_events s
     WHERE s.event IN ('signup_step', 'signup_done') AND s.session_token IS NOT NULL
     GROUP BY s.session_token
    HAVING min(s.created_at) FILTER (WHERE s.props->>'step' = '1') - min(s.created_at) FILTER (WHERE s.props->>'step' = '0') < interval '2 seconds'
       AND NOT bool_or(s.event = 'signup_done')
  )
  SELECT f.event,
         count(DISTINCT coalesce(f.user_id::text, f.session_token, f.id::text)) AS people,
         count(*) AS total
    FROM public.funnel_events f
   WHERE f.created_at >= _since
     AND (f.user_id IS NULL OR f.user_id NOT IN (SELECT t.user_id FROM team t))
     AND (f.session_token IS NULL OR f.session_token NOT IN (SELECT tt.session_token FROM team_tokens tt WHERE tt.session_token IS NOT NULL))
     AND (f.session_token IS NULL OR f.session_token NOT IN (SELECT sc.session_token FROM scripted sc))
   GROUP BY f.event
  UNION ALL
  -- Bought again: a payment in the period by someone who had already paid before it.
  SELECT 'paid_again', count(DISTINCT b.user_id), count(*)
    FROM public.billing_payments b
   WHERE b.status = 'success' AND b.kind = 'package' AND b.paid_at >= _since
     AND b.user_id NOT IN (SELECT t.user_id FROM team t)
     AND EXISTS (SELECT 1 FROM public.billing_payments e WHERE e.user_id = b.user_id AND e.kind = 'package' AND e.status = 'success' AND e.paid_at < b.paid_at)
  HAVING count(*) > 0;
END $$;
REVOKE ALL ON FUNCTION public.admin_funnel(timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_funnel(timestamptz) TO authenticated;
