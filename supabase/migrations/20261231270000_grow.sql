-- ── Grow (INVESTOR_DATA_PRODUCT_PLAN.md phase 5, and what phases 0–1 left) ──────
-- 1. Funds' own news pages: the websites of the most active funds join the history reader
--    (history_sites.kind = 'fund'), read the same way as news sites (WordPress, sitemap or
--    the Internet Archive), funding headlines only, within the same daily AI budget. A
--    round found there cites the fund's own page.
-- 2. Investor types from the name, where the name says it plainly ("… Bank", "… Ventures",
--    "… Foundation", a known development finance institution). Only for investors that
--    are in a published round or a portfolio, and marked investor_type_source = 'name'.
-- 3. "Add a round": a fund that has claimed its profile submits a round it was in, with a
--    public link. An admin approves it into the data (through deal_radar_ingest, citing
--    that link) or turns it down.
-- 4. Give to get: a fund's team that confirmed 5 rounds or had 2 rounds approved in the
--    last 90 days gets Market Pro free for 30 days, renewed while they keep contributing.
-- 5. Quarterly reports, next to the monthly ones.

-- ── 1. Fund websites in the history reader ───────────────────────────────────
ALTER TABLE public.history_sites ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'news' CHECK (kind IN ('news', 'fund'));
ALTER TABLE public.history_sites ADD COLUMN IF NOT EXISTS investor_id uuid REFERENCES public.investors(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.site_domain(_url text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT nullif(lower(regexp_replace(coalesce(_url, ''), '^\s*(https?://)?(www\.)?([^/:?#\s]+).*$', '\3')), '');
$$;

-- The 40 funds with the most published rounds since 2019 that have their own website.
-- Africa-based funds' posts are about Africa; others' headlines must mention Africa.
CREATE OR REPLACE FUNCTION public.history_add_fund_sites(_limit int DEFAULT 40)
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  WITH active AS (
    SELECT i.id, public.site_domain(i.website) AS domain, i.hq_country, count(DISTINCT d.id) AS rounds
      FROM public.investors i JOIN public.deal_investors di ON di.investor_id = i.id
      JOIN public.deals d ON d.id = di.deal_id AND d.status = 'published' AND d.date_announced >= '2019-01-01'
     WHERE public.site_domain(i.website) IS NOT NULL
       AND public.site_domain(i.website) !~ '(linkedin|crunchbase|facebook|twitter|x\.com|medium|instagram|youtube|google|wikipedia|angel\.co|wellfound|f6s|notion|wix|squarespace)'
     GROUP BY 1, 2, 3 HAVING count(DISTINCT d.id) >= 3
     ORDER BY count(DISTINCT d.id) DESC LIMIT _limit)
  INSERT INTO public.history_sites (domain, africa, kind, investor_id)
  SELECT DISTINCT ON (domain) domain, coalesce(hq_country IN (SELECT iso2 FROM public.ref_countries), false), 'fund', id
    FROM active ORDER BY domain, rounds DESC
  ON CONFLICT (domain) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.history_add_fund_sites(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.history_add_fund_sites(int) TO service_role;
SELECT public.history_add_fund_sites(40);

-- ── 2. Investor types from the name ──────────────────────────────────────────
ALTER TABLE public.investors ADD COLUMN IF NOT EXISTS investor_type_source text;

CREATE OR REPLACE FUNCTION public.investor_type_from_name(_name text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN n ~ '^(ifc|international finance corporation|proparco|fmo|british international investment|cdc group|norfund|deg|swedfund|finnfund|ifu|bio invest|kfw|afdb|african development bank|european investment bank|eib|u\.?s\.? international development finance|dfc|opic|afreximbank|shelter afrique|africa finance corporation)\M' THEN 'dfi'
    WHEN n ~ '\m(angel network|angels network|business angels|angel investors network|angel syndicate)\M' THEN 'angel_network'
    WHEN n ~ '\m(accelerator|incubator|techstars|y combinator|startupbootcamp|founder institute|seedstars)\M' THEN 'accelerator'
    WHEN n ~ '\mfamily office\M' THEN 'family_office'
    WHEN n ~ '\m(foundation|fondation|stiftung)\M' THEN 'foundation'
    WHEN n ~ '\m(venture debt|lighthouse canton)\M' THEN 'venture_debt'
    WHEN n ~ '\m(bank|banque|banco)\M' AND n !~ '\m(ventures?|capital)\M' THEN 'bank'
    WHEN n ~ '\m(ministry|government of|national treasury)\M' THEN 'government'
    WHEN n ~ '\m(ventures|venture capital|venture partners|vc)\M' THEN 'vc'
  END FROM (SELECT lower(coalesce(_name, '')) AS n) x;
$$;

UPDATE public.investors i SET investor_type = public.investor_type_from_name(i.name), investor_type_source = 'name'
 WHERE i.investor_type IN ('unknown') AND public.investor_type_from_name(i.name) IS NOT NULL
   AND (EXISTS (SELECT 1 FROM public.deal_investors di JOIN public.deals d ON d.id = di.deal_id AND d.status = 'published' WHERE di.investor_id = i.id)
        OR EXISTS (SELECT 1 FROM public.investor_portfolio p WHERE p.investor_id = i.id));

-- ── 3. Funds add their rounds ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.fund_round_submissions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  investor_id   uuid NOT NULL REFERENCES public.investors(id) ON DELETE CASCADE,
  company_name  text NOT NULL CHECK (length(company_name) BETWEEN 2 AND 120),
  company_country text CHECK (company_country IS NULL OR company_country ~ '^[A-Z]{2}$'),
  company_website text CHECK (company_website IS NULL OR (company_website ~* '^https?://' AND length(company_website) <= 300)),
  round_date    date NOT NULL CHECK (round_date BETWEEN '2000-01-01' AND '2100-01-01'),
  stage         text CHECK (stage IS NULL OR length(stage) <= 40),
  amount        numeric CHECK (amount IS NULL OR amount > 0),
  currency      text CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$'),
  role          text NOT NULL DEFAULT 'participant' CHECK (role IN ('lead', 'participant', 'follow_on', 'debt_provider', 'grant_maker')),
  source_url    text NOT NULL CHECK (source_url ~* '^https?://' AND length(source_url) <= 500),
  note          text CHECK (note IS NULL OR length(note) <= 1000),
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_by    uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at    timestamptz,
  decision_note text,
  deal_id       uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fund_round_submissions_status_idx ON public.fund_round_submissions (status, created_at);
ALTER TABLE public.fund_round_submissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fund_round_submissions FROM anon, authenticated;
GRANT SELECT ON public.fund_round_submissions TO authenticated;
GRANT ALL ON public.fund_round_submissions TO service_role;
DROP POLICY IF EXISTS "Own submissions" ON public.fund_round_submissions;
CREATE POLICY "Own submissions" ON public.fund_round_submissions FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.fund_submit_round(_investor uuid, _company text, _date date, _source text, _stage text DEFAULT NULL,
  _amount numeric DEFAULT NULL, _currency text DEFAULT NULL, _role text DEFAULT 'participant', _country text DEFAULT NULL,
  _website text DEFAULT NULL, _note text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE sid uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.investors WHERE id = _investor AND claimed_by = auth.uid()) THEN
    RAISE EXCEPTION 'Only the fund''s own team can add its rounds' USING ERRCODE = '42501';
  END IF;
  IF (SELECT count(*) FROM public.fund_round_submissions WHERE user_id = auth.uid() AND created_at > now() - interval '1 day') >= 30 THEN
    RAISE EXCEPTION 'You have added 30 rounds today; more tomorrow' USING ERRCODE = 'P0001';
  END IF;
  IF _date > (now() AT TIME ZONE 'Africa/Nairobi')::date THEN RAISE EXCEPTION 'The date can''t be in the future'; END IF;
  INSERT INTO public.fund_round_submissions (user_id, investor_id, company_name, company_country, company_website, round_date, stage, amount, currency, role, source_url, note)
  VALUES (auth.uid(), _investor, trim(_company), nullif(upper(trim(_country)), ''), nullif(trim(_website), ''), _date, nullif(trim(_stage), ''),
          _amount, nullif(upper(trim(_currency)), ''), coalesce(_role, 'participant'), trim(_source), nullif(trim(_note), ''))
  RETURNING id INTO sid;
  RETURN sid;
END $$;

CREATE OR REPLACE FUNCTION public.admin_fund_submissions(_status text DEFAULT 'pending')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(s) || jsonb_build_object('fund', i.name, 'fund_slug', i.slug) ORDER BY s.created_at)
    FROM (SELECT * FROM public.fund_round_submissions WHERE status = _status ORDER BY created_at LIMIT 200) s
    JOIN public.investors i ON i.id = s.investor_id), '[]'::jsonb);
END $$;

-- Approve: the round goes in through the same path as articles, citing the fund's link,
-- with the fund on it in the role it gave; its participation counts as confirmed.
CREATE OR REPLACE FUNCTION public.admin_fund_submission_decide(_id uuid, _approve boolean, _note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.fund_round_submissions; fund text; res jsonb; did uuid; usd numeric;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  SELECT * INTO s FROM public.fund_round_submissions WHERE id = _id AND status = 'pending' FOR UPDATE;
  IF s.id IS NULL THEN RAISE EXCEPTION 'No pending submission with that id'; END IF;
  IF NOT _approve THEN
    UPDATE public.fund_round_submissions SET status = 'rejected', decided_by = auth.uid(), decided_at = now(), decision_note = left(_note, 500) WHERE id = _id;
    RETURN jsonb_build_object('status', 'rejected');
  END IF;
  SELECT name INTO fund FROM public.investors WHERE id = s.investor_id;
  usd := public.fx_to_usd(s.amount, coalesce(s.currency, 'USD'), s.round_date);
  res := public.deal_radar_ingest(s.source_url, fund || ' (from the fund)', jsonb_build_object(
    'kind', 'deal', 'extractor', 'v2', 'date', s.round_date::text, 'stage', s.stage, 'round', s.stage,
    'amount_usd', usd, 'amount_original', s.amount, 'currency', s.currency,
    'company', jsonb_build_object('name', s.company_name, 'country', s.company_country, 'website', s.company_website),
    'investors', jsonb_build_array(jsonb_build_object('name', fund, 'role', s.role))));
  did := nullif(res->>'deal_id', '')::uuid;
  IF did IS NULL THEN SELECT deal_id INTO did FROM public.deal_sources WHERE url = s.source_url LIMIT 1; END IF;
  IF did IS NOT NULL THEN
    UPDATE public.deal_investors SET confirmed_by_fund = true, confirmed_at = now() WHERE deal_id = did AND investor_id = s.investor_id;
  END IF;
  UPDATE public.fund_round_submissions SET status = 'approved', decided_by = auth.uid(), decided_at = now(), decision_note = left(_note, 500), deal_id = did WHERE id = _id;
  RETURN jsonb_build_object('status', 'approved', 'deal_id', did);
END $$;

-- ── 4. Give to get ───────────────────────────────────────────────────────────
INSERT INTO public.billing_products (id, name, tagline, price_kes, hours, allowances, sort, public) VALUES
  ('data_contributor', 'Market Pro (contributing fund)', 'Free while your fund confirms and adds its rounds', 0, 720,
   '{"data":1,"data_export":500,"data_alerts":10,"data_seats":1}', 30, false)
ON CONFLICT (id) DO NOTHING;

-- Nightly: people whose fund contributed enough in the last 90 days get (or keep) 30 days
-- of Market Pro. A new pass is added only when the current one has under 7 days left.
CREATE OR REPLACE FUNCTION public.give_to_get_grant()
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int := 0; r record;
BEGIN
  FOR r IN
    SELECT i.claimed_by AS user_id,
           count(*) FILTER (WHERE di.confirmed_at > now() - interval '90 days') AS confirmed,
           (SELECT count(*) FROM public.fund_round_submissions s WHERE s.user_id = i.claimed_by AND s.status = 'approved' AND s.decided_at > now() - interval '90 days') AS added
      FROM public.investors i LEFT JOIN public.deal_investors di ON di.investor_id = i.id
     WHERE i.claimed_by IS NOT NULL GROUP BY i.claimed_by
  LOOP
    CONTINUE WHEN r.confirmed < 5 AND r.added < 2;
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.billing_passes WHERE user_id = r.user_id AND product_id = 'data_contributor' AND ends_at > now() + interval '7 days');
    INSERT INTO public.billing_passes (user_id, product_id, ends_at, allowances)
      SELECT r.user_id, id, now() + make_interval(hours => hours), allowances FROM public.billing_products WHERE id = 'data_contributor';
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.give_to_get_grant() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.give_to_get_grant() TO service_role;

-- The contributor plan is never sold, so it stays out of the admin price list.
CREATE OR REPLACE FUNCTION public.admin_products()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'price_kes', price_kes, 'hours', hours, 'allowances', allowances,
    'public', public, 'active', active) ORDER BY sort), '[]'::jsonb) FROM public.billing_products WHERE id NOT IN ('welcome', 'data_contributor'));
END $$;
CREATE OR REPLACE FUNCTION public.admin_set_product(_id text, _price_kes integer, _public boolean, _active boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF _id IN ('welcome', 'data_contributor') AND _public THEN RAISE EXCEPTION 'That one is never for sale'; END IF;
  IF _price_kes IS NULL OR _price_kes < 1 OR _price_kes > 5000000 THEN RAISE EXCEPTION 'Price must be between KES 1 and 5,000,000'; END IF;
  UPDATE public.billing_products SET price_kes = _price_kes, public = _public, active = _active, updated_at = now() WHERE id = _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'No package %', _id; END IF;
END $$;

-- ── 5. Quarterly reports ─────────────────────────────────────────────────────
ALTER TABLE public.market_reports ADD COLUMN IF NOT EXISTS period text NOT NULL DEFAULT 'month' CHECK (period IN ('month', 'quarter'));
ALTER TABLE public.market_reports DROP CONSTRAINT IF EXISTS market_reports_pkey;
ALTER TABLE public.market_reports ADD PRIMARY KEY (month, period);

-- The report body for [_from, _to): totals, the period before, the same period a year
-- earlier, countries, sectors, rounds, largest, top leads, new funds.
CREATE OR REPLACE FUNCTION public.market_report_body(_from date, _to date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH d AS (
    SELECT d.id, d.amount_usd, public.deal_stage_norm(d.stage) AS stage, c.hq_country AS country, coalesce(c.sectors, '{}') AS sectors, c.name AS company, c.slug
      FROM public.deals d JOIN public.companies c ON c.id = d.company_id
     WHERE d.status = 'published' AND d.date_announced >= _from AND d.date_announced < _to),
  prev AS (SELECT count(*) n, sum(amount_usd) usd FROM public.deals WHERE status = 'published' AND date_announced >= _from - (_to - _from) AND date_announced < _from),
  ly AS (SELECT count(*) n, sum(amount_usd) usd FROM public.deals WHERE status = 'published'
          AND date_announced >= (_from - interval '1 year')::date AND date_announced < (_to - interval '1 year')::date)
  SELECT jsonb_build_object(
    'month', _from, 'to', _to,
    'rounds', (SELECT count(*) FROM d), 'sized', (SELECT count(amount_usd) FROM d), 'usd', (SELECT coalesce(sum(amount_usd), 0) FROM d),
    'previous_month', (SELECT jsonb_build_object('rounds', n, 'usd', coalesce(usd, 0)) FROM prev),
    'same_month_last_year', (SELECT jsonb_build_object('rounds', n, 'usd', coalesce(usd, 0)) FROM ly),
    'by_country', coalesce((SELECT jsonb_agg(jsonb_build_object('country', country, 'rounds', n, 'usd', usd) ORDER BY n DESC) FROM
                  (SELECT country, count(*) n, coalesce(sum(amount_usd), 0) usd FROM d WHERE country IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 8) x), '[]'::jsonb),
    'by_sector', coalesce((SELECT jsonb_agg(jsonb_build_object('sector', s, 'rounds', n, 'usd', usd) ORDER BY n DESC) FROM
                  (SELECT s, count(*) n, coalesce(sum(amount_usd), 0) usd FROM d, unnest(d.sectors) s GROUP BY 1 ORDER BY 2 DESC LIMIT 8) x), '[]'::jsonb),
    'by_stage', coalesce((SELECT jsonb_agg(jsonb_build_object('stage', stage, 'rounds', n) ORDER BY n DESC) FROM
                  (SELECT coalesce(stage, 'Not stated') stage, count(*) n FROM d GROUP BY 1) x), '[]'::jsonb),
    'largest', coalesce((SELECT jsonb_agg(jsonb_build_object('company', company, 'slug', slug, 'usd', amount_usd, 'stage', stage) ORDER BY amount_usd DESC) FROM
                  (SELECT * FROM d WHERE amount_usd IS NOT NULL ORDER BY amount_usd DESC LIMIT 5) x), '[]'::jsonb),
    'top_leads', coalesce((SELECT jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug, 'rounds', n) ORDER BY n DESC) FROM
                  (SELECT di.investor_id, count(*) n FROM public.deal_investors di JOIN d ON d.id = di.deal_id WHERE di.role = 'lead' GROUP BY 1 ORDER BY 2 DESC LIMIT 5) x
                  JOIN public.investors i ON i.id = x.investor_id), '[]'::jsonb),
    'new_funds', coalesce((SELECT jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug, 'fund', f.title, 'usd', f.amount_usd, 'url', f.url))
                  FROM public.fund_news f JOIN public.investors i ON i.id = f.investor_id WHERE f.announced_on >= _from AND f.announced_on < _to), '[]'::jsonb));
$$;
REVOKE ALL ON FUNCTION public.market_report_body(date, date) FROM PUBLIC, anon, authenticated;

DROP FUNCTION IF EXISTS public.admin_draft_report(date);
CREATE OR REPLACE FUNCTION public.admin_draft_report(_month date, _period text DEFAULT 'month')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f date; t date; b jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF _period NOT IN ('month', 'quarter') THEN RAISE EXCEPTION 'Month or quarter'; END IF;
  f := date_trunc(_period, _month)::date;
  t := (f + CASE _period WHEN 'month' THEN interval '1 month' ELSE interval '3 months' END)::date;
  IF t > (now() AT TIME ZONE 'Africa/Nairobi')::date THEN RAISE EXCEPTION 'That % is not over yet', _period; END IF;
  IF EXISTS (SELECT 1 FROM public.market_reports WHERE month = f AND period = _period AND status = 'published') THEN RAISE EXCEPTION 'Already published'; END IF;
  b := public.market_report_body(f, t) || jsonb_build_object('period', _period);
  INSERT INTO public.market_reports (month, period, status, body) VALUES (f, _period, 'draft', b)
  ON CONFLICT (month, period) DO UPDATE SET body = excluded.body, created_at = now();
  RETURN b;
END $$;

DROP FUNCTION IF EXISTS public.admin_publish_report(date, text);
CREATE OR REPLACE FUNCTION public.admin_publish_report(_month date, _note text DEFAULT NULL, _period text DEFAULT 'month')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  UPDATE public.market_reports SET status = 'published', note = left(nullif(trim(_note), ''), 2000), approved_by = auth.uid(), approved_at = now()
   WHERE month = date_trunc(_period, _month)::date AND period = _period AND status = 'draft';
  IF NOT FOUND THEN RAISE EXCEPTION 'No draft for that %', _period; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.market_report_list()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _admin boolean := public.has_role(auth.uid(), 'admin');
BEGIN
  IF NOT (public.can_view_graph() OR _admin) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('month', month, 'period', period, 'status', status, 'rounds', body->'rounds', 'usd', body->'usd',
           'note', note, 'approved_at', approved_at, 'body', body) ORDER BY month DESC, period)
    FROM public.market_reports WHERE status = 'published' OR _admin), '[]'::jsonb);
END $$;

REVOKE ALL ON FUNCTION public.fund_submit_round(uuid, text, date, text, text, numeric, text, text, text, text, text), public.admin_fund_submissions(text),
  public.admin_fund_submission_decide(uuid, boolean, text), public.admin_draft_report(date, text), public.admin_publish_report(date, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fund_submit_round(uuid, text, date, text, text, numeric, text, text, text, text, text), public.admin_fund_submissions(text),
  public.admin_fund_submission_decide(uuid, boolean, text), public.admin_draft_report(date, text), public.admin_publish_report(date, text, text) TO authenticated;

-- Nightly with the analytics rebuild: give-to-get passes.
DO $outer$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'investor-analytics-nightly') THEN PERFORM cron.unschedule('investor-analytics-nightly'); END IF;
  PERFORM cron.schedule('investor-analytics-nightly', '41 1 * * *',
    $job$SELECT public.rebuild_investor_analytics(); SELECT public.rebuild_market_patterns(); SELECT public.give_to_get_grant();$job$);
END
$outer$;
