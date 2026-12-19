-- ── Market Explorer, step 1 and the smallest product (docs/MARKET_EXPLORER_PLAN.md) ──
--
--   1. Scope on every round: startup | exit | out_of_scope. Out of scope (project finance,
--      a non-African company, public markets) is rejected, so it leaves every list and
--      total; exits stay, always labelled, and the explorer can leave them out. Rules set
--      the obvious cases; deal-radar's "scope" run asks the model about the rest
--      (deal_scope_next / deal_scope_apply); unsure answers go to the review queue.
--   2. Duplicates (same company, similar amount, within 90 days) and missing countries go
--      to the review queue; an admin merges or fills them (admin_deal_review_decide).
--   3. Recall test: rounds the trackers name publicly, checked against ours each week
--      (recall_checks, admin_recall_*). Misses with an article go to deal_read_queue,
--      which deal-radar reads.
--   4. Benchmarks: every tracker with its definition, and our own number under each one
--      (market_benchmarks).
--   5. The explorer: market_explore (filters, summary, 20 a page), market_round (one round
--      with every source), market_export (free during validation, a monthly row limit),
--      saved searches as alerts (data_alerts kind 'search', daily or weekly),
--      investor_shared_rounds (co-investors with the rounds behind them).
--   6. Questions for us (concierge): market_questions; admins answer them.
--   7. Public monthly numbers: market_public_reports (anon), the benchmarks next to them.
--   Analytics, patterns and the monthly report count startup rounds; the report lists
--   exits on their own.

-- ── 1. Scope ─────────────────────────────────────────────────────────────────
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'startup';
ALTER TABLE public.deals DROP CONSTRAINT IF EXISTS deals_scope_check;
ALTER TABLE public.deals ADD CONSTRAINT deals_scope_check CHECK (scope IN ('startup', 'exit', 'out_of_scope'));
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS scope_source text CHECK (scope_source IS NULL OR scope_source IN ('rule', 'extractor', 'ai', 'admin'));
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS scope_reason text CHECK (scope_reason IS NULL OR length(scope_reason) <= 200);
ALTER TABLE public.deals ADD COLUMN IF NOT EXISTS scope_checked_at timestamptz;
CREATE INDEX IF NOT EXISTS deals_scope_unchecked_idx ON public.deals (amount_usd DESC NULLS LAST) WHERE scope_checked_at IS NULL AND status = 'published';
CREATE INDEX IF NOT EXISTS deals_published_date_idx ON public.deals (date_announced DESC) WHERE status = 'published';

-- African country codes (ref_countries has every code; Africa is the list the map uses).
CREATE OR REPLACE FUNCTION public.is_african_country(_iso2 text)
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT upper(coalesce(_iso2, '')) = ANY (ARRAY['DZ','AO','BJ','BW','BF','BI','CV','CM','CF','TD','KM','CG','CD','CI','DJ','EG','GQ','ER','SZ','ET',
    'GA','GM','GH','GN','GW','KE','LS','LR','LY','MG','MW','ML','MR','MU','MA','MZ','NA','NE','NG','RW','ST','SN','SC','SL','SO','ZA','SS','SD',
    'TZ','TG','TN','UG','ZM','ZW','EH','RE','YT','SH'])
$$;

-- A scope from what a round's own fields say; NULL = can't tell from the fields alone.
CREATE OR REPLACE FUNCTION public.deal_scope_rule(_stage text, _round_label text, _hq text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = public AS $$
  SELECT CASE
    WHEN public.deal_stage_norm(_stage) IN ('Acquisition', 'IPO')
      OR coalesce(_round_label, '') ~* '\m(acqui|ipo\M|listing|merger|buyout|takeover)' THEN 'exit'
    WHEN _hq IS NOT NULL AND _hq !~ '^[A-Z]{2}$' THEN NULL
    WHEN _hq IS NOT NULL AND NOT public.is_african_country(_hq) THEN 'out_of_scope'
  END
$$;

-- Sets a round's scope. Out of scope = rejected (it leaves every list); back in scope =
-- published again, but only when scope was what took it out.
CREATE OR REPLACE FUNCTION public.deal_set_scope(_deal uuid, _scope text, _source text, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _scope NOT IN ('startup', 'exit', 'out_of_scope') THEN RAISE EXCEPTION 'bad scope'; END IF;
  UPDATE public.deals SET
    scope = _scope, scope_source = _source, scope_reason = left(nullif(trim(_reason), ''), 200), scope_checked_at = now(),
    status = CASE WHEN _scope = 'out_of_scope' AND status = 'published' THEN 'rejected'
                  WHEN _scope <> 'out_of_scope' AND status = 'rejected' AND rejection_reason LIKE 'Out of scope%' THEN 'published'
                  ELSE status END,
    rejection_reason = CASE WHEN _scope = 'out_of_scope' AND status = 'published' THEN left('Out of scope: ' || coalesce(nullif(trim(_reason), ''), 'not a startup round'), 300)
                            WHEN _scope <> 'out_of_scope' AND status = 'rejected' AND rejection_reason LIKE 'Out of scope%' THEN NULL
                            ELSE rejection_reason END,
    updated_at = now()
   WHERE id = _deal;
END $$;
REVOKE ALL ON FUNCTION public.deal_set_scope(uuid, text, text, text) FROM PUBLIC, anon, authenticated;

-- The rules, once, on every round not yet checked.
DO $$
DECLARE r record; s text;
BEGIN
  FOR r IN SELECT d.id, d.stage, d.round_label, c.hq_country FROM public.deals d JOIN public.companies c ON c.id = d.company_id
            WHERE d.scope_checked_at IS NULL AND d.status = 'published' LOOP
    s := public.deal_scope_rule(r.stage, r.round_label, r.hq_country);
    IF s IS NOT NULL THEN
      PERFORM public.deal_set_scope(r.id, s, 'rule',
        CASE s WHEN 'exit' THEN 'Acquisition, listing or merger' ELSE 'Company based outside Africa (' || r.hq_country || ')' END);
    END IF;
  END LOOP;
END $$;

-- Rounds for the model to classify: unchecked, biggest first (they move totals most).
CREATE OR REPLACE FUNCTION public.deal_scope_next(_n int DEFAULT 15)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(x), '[]'::jsonb) FROM (
    SELECT d.id, c.name AS company, c.website, left(c.description, 300) AS description, c.sectors, c.hq_country AS country,
           d.round_label, public.deal_stage_norm(d.stage) AS stage, d.instrument, d.amount_usd, d.date_announced,
           (SELECT string_agg(i.name, '; ') FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id WHERE di.deal_id = d.id) AS investors,
           (SELECT string_agg(q, ' | ') FROM (SELECT left(f.quote, 200) AS q FROM public.deal_facts f WHERE f.deal_id = d.id AND f.quote IS NOT NULL LIMIT 3) z) AS words,
           d.source_url
      FROM public.deals d JOIN public.companies c ON c.id = d.company_id
     WHERE d.status = 'published' AND d.scope_checked_at IS NULL
     ORDER BY d.amount_usd DESC NULLS LAST, d.date_announced DESC NULLS LAST
     LIMIT least(greatest(_n, 1), 40)) x
$$;

-- The model's answers: [{id, scope, sure, reason, country}]. Sure answers are applied;
-- unsure "exit"/"out_of_scope" go to the review queue (the round stays as it is until a
-- person decides). A country is filled only when the company has none.
CREATE OR REPLACE FUNCTION public.deal_scope_apply(_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE x jsonb; d record; n_set int := 0; n_review int := 0; n_country int := 0; s text; why text;
BEGIN
  FOR x IN SELECT * FROM jsonb_array_elements(coalesce(_rows, '[]'::jsonb)) LOOP
    CONTINUE WHEN (x->>'id') !~ '^[0-9a-f-]{36}$';
    SELECT dd.id, dd.scope_checked_at, dd.company_id, c.hq_country INTO d
      FROM public.deals dd JOIN public.companies c ON c.id = dd.company_id WHERE dd.id = (x->>'id')::uuid;
    CONTINUE WHEN NOT FOUND OR d.scope_checked_at IS NOT NULL;
    s := x->>'scope'; why := left(nullif(trim(x->>'reason'), ''), 200);
    CONTINUE WHEN s IS NULL OR s NOT IN ('startup', 'exit', 'out_of_scope');
    IF s = 'startup' OR coalesce((x->>'sure')::boolean, false) THEN
      PERFORM public.deal_set_scope(d.id, s, 'ai', why);
      n_set := n_set + 1;
    ELSE
      INSERT INTO public.deal_review (deal_id, field, current_value, other_value, other_source, reason)
      VALUES (d.id, 'scope', 'startup', s, 'model', coalesce(why, 'The model thinks this is not a startup round'))
      ON CONFLICT (deal_id, field, other_source) DO NOTHING;
      UPDATE public.deals SET scope_checked_at = now(), scope_source = 'ai', scope_reason = why WHERE id = d.id;
      n_review := n_review + 1;
    END IF;
    IF d.hq_country IS NULL AND upper(coalesce(x->>'country', '')) ~ '^[A-Z]{2}$' AND EXISTS (SELECT 1 FROM public.ref_countries WHERE iso2 = upper(x->>'country')) THEN
      UPDATE public.companies SET hq_country = upper(x->>'country') WHERE id = d.company_id AND hq_country IS NULL;
      n_country := n_country + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('set', n_set, 'review', n_review, 'countries', n_country,
    'left', (SELECT count(*) FROM public.deals WHERE status = 'published' AND scope_checked_at IS NULL));
END $$;
REVOKE ALL ON FUNCTION public.deal_scope_next(int), public.deal_scope_apply(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deal_scope_next(int), public.deal_scope_apply(jsonb) TO service_role;

-- ── 2. Duplicates and missing countries ──────────────────────────────────────
-- Moves everything from one round to another, then rejects the copy.
CREATE OR REPLACE FUNCTION public.deal_merge(_keep uuid, _drop uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE k record;
BEGIN
  IF _keep = _drop THEN RAISE EXCEPTION 'Same round'; END IF;
  SELECT * INTO k FROM public.deals WHERE id = _keep;
  IF NOT FOUND THEN RAISE EXCEPTION 'Round to keep not found'; END IF;
  INSERT INTO public.deal_investors (deal_id, investor_id, role, amount_usd, shared_lead, quote, source_url)
  SELECT _keep, investor_id, role, amount_usd, shared_lead, quote, source_url FROM public.deal_investors WHERE deal_id = _drop
  ON CONFLICT (deal_id, investor_id) DO UPDATE SET
    role = CASE WHEN public.deal_role_rank(excluded.role) > public.deal_role_rank(deal_investors.role) THEN excluded.role ELSE deal_investors.role END,
    quote = coalesce(deal_investors.quote, excluded.quote), source_url = coalesce(deal_investors.source_url, excluded.source_url);
  DELETE FROM public.deal_investors WHERE deal_id = _drop;
  INSERT INTO public.deal_sources (deal_id, url, site, published_on, extractor, roles)
  SELECT _keep, url, site, published_on, extractor, roles FROM public.deal_sources WHERE deal_id = _drop
  ON CONFLICT (deal_id, url) DO NOTHING;
  INSERT INTO public.deal_facts (deal_id, field, value, quote, source_url, extractor, created_at)
  SELECT _keep, field, value, quote, source_url, extractor, created_at FROM public.deal_facts WHERE deal_id = _drop
  ON CONFLICT (deal_id, field, source_url) DO NOTHING;
  UPDATE public.deals SET
    amount_usd = coalesce(amount_usd, (SELECT amount_usd FROM public.deals WHERE id = _drop)),
    stage = coalesce(stage, (SELECT stage FROM public.deals WHERE id = _drop)),
    instrument = coalesce(instrument, (SELECT instrument FROM public.deals WHERE id = _drop)),
    corroborating_url = coalesce(corroborating_url, (SELECT source_url FROM public.deals WHERE id = _drop)),
    updated_at = now()
   WHERE id = _keep;
  UPDATE public.deals SET status = 'rejected', rejection_reason = 'Duplicate of ' || _keep::text, updated_at = now() WHERE id = _drop;
  UPDATE public.deal_review SET status = 'dismissed', resolved_at = now(), resolved_by = auth.uid()
   WHERE deal_id = _drop AND status = 'open';
END $$;
REVOKE ALL ON FUNCTION public.deal_merge(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Possible duplicates: the same company (or the same name), within 90 days, amounts
-- within 10% (or both unknown and the same stage). The later round is the one in review;
-- other_value is the round it seems to copy.
CREATE OR REPLACE FUNCTION public.deal_duplicates_scan()
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  WITH d AS (
    SELECT d.id, d.company_id, public.company_key(c.name) AS ckey, d.date_announced, d.amount_usd, public.deal_stage_norm(d.stage) AS stage, d.created_at
      FROM public.deals d JOIN public.companies c ON c.id = d.company_id
     WHERE d.status = 'published' AND d.date_announced IS NOT NULL),
  pairs AS (
    SELECT DISTINCT ON (b.id) b.id AS dup, a.id AS orig
      FROM d a JOIN d b ON (a.company_id = b.company_id OR a.ckey = b.ckey) AND a.id <> b.id
       AND (a.date_announced, a.created_at, a.id) < (b.date_announced, b.created_at, b.id)
       AND b.date_announced - a.date_announced <= 90
       AND ((a.amount_usd > 0 AND b.amount_usd > 0 AND abs(a.amount_usd - b.amount_usd) <= 0.1 * greatest(a.amount_usd, b.amount_usd))
            OR (a.amount_usd IS NULL AND b.amount_usd IS NULL AND a.stage IS NOT DISTINCT FROM b.stage))
     ORDER BY b.id, b.date_announced - a.date_announced)
  INSERT INTO public.deal_review (deal_id, field, current_value, other_value, other_source, reason)
  SELECT dup, 'duplicate', dup::text, orig::text, 'duplicate:' || orig::text, 'Same company, similar amount, within 90 days of another round'
    FROM pairs
  ON CONFLICT (deal_id, field, other_source) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.deal_duplicates_scan() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deal_duplicates_scan() TO service_role;

-- Companies with no country: from their own list of countries first; the rest to review.
UPDATE public.companies c SET hq_country = upper(c.countries[1])
 WHERE c.hq_country IS NULL AND cardinality(coalesce(c.countries, '{}')) = 1 AND upper(c.countries[1]) ~ '^[A-Z]{2}$'
   AND EXISTS (SELECT 1 FROM public.deals d WHERE d.company_id = c.id);

CREATE OR REPLACE FUNCTION public.deal_country_scan()
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  INSERT INTO public.deal_review (deal_id, field, current_value, other_value, other_source, reason)
  SELECT DISTINCT ON (c.id) d.id, 'country', NULL, NULL, 'country', 'The company has no country'
    FROM public.deals d JOIN public.companies c ON c.id = d.company_id
   WHERE d.status = 'published' AND c.hq_country IS NULL AND d.scope_checked_at IS NOT NULL
   ORDER BY c.id, d.date_announced DESC
  ON CONFLICT (deal_id, field, other_source) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.deal_country_scan() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deal_country_scan() TO service_role;

-- The review queue now has scope, duplicate and country rows. "replaced" = do what the
-- row suggests: set the scope, merge the copy into the original, or fill the country
-- (_value: the ISO code an admin typed).
DROP FUNCTION IF EXISTS public.admin_deal_review_decide(uuid, text);
CREATE OR REPLACE FUNCTION public.admin_deal_review_decide(_id uuid, _decision text, _value text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; v text := upper(trim(coalesce(_value, '')));
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF _decision NOT IN ('kept', 'replaced', 'dismissed') THEN RAISE EXCEPTION 'bad decision'; END IF;
  SELECT * INTO r FROM public.deal_review WHERE id = _id AND status = 'open' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Not open'; END IF;
  IF _decision = 'replaced' THEN
    IF r.field = 'amount_usd' THEN UPDATE public.deals SET amount_usd = r.other_value::numeric, updated_at = now() WHERE id = r.deal_id;
    ELSIF r.field = 'round' THEN UPDATE public.deals SET stage = r.other_value, updated_at = now() WHERE id = r.deal_id;
    ELSIF r.field = 'scope' THEN PERFORM public.deal_set_scope(r.deal_id, r.other_value, 'admin', r.reason);
    ELSIF r.field = 'duplicate' THEN PERFORM public.deal_merge(r.other_value::uuid, r.deal_id);
    ELSIF r.field = 'country' THEN
      IF v !~ '^[A-Z]{2}$' OR NOT EXISTS (SELECT 1 FROM public.ref_countries WHERE iso2 = v) THEN RAISE EXCEPTION 'Type a two-letter country code' USING ERRCODE = '22023'; END IF;
      UPDATE public.companies SET hq_country = v WHERE id = (SELECT company_id FROM public.deals WHERE id = r.deal_id);
    END IF;
  ELSIF _decision = 'kept' AND r.field = 'scope' THEN
    PERFORM public.deal_set_scope(r.deal_id, 'startup', 'admin', 'Checked by a person');
  END IF;
  UPDATE public.deal_review SET status = _decision, resolved_by = auth.uid(), resolved_at = now() WHERE id = _id;
END $$;
REVOKE ALL ON FUNCTION public.admin_deal_review_decide(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_deal_review_decide(uuid, text, text) TO authenticated;

-- Admin: set a round's scope directly (from the round sheet).
CREATE OR REPLACE FUNCTION public.admin_deal_scope(_deal uuid, _scope text, _reason text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  PERFORM public.deal_set_scope(_deal, _scope, 'admin', coalesce(_reason, 'Set by a person'));
  UPDATE public.deal_review SET status = 'dismissed', resolved_by = auth.uid(), resolved_at = now()
   WHERE deal_id = _deal AND field = 'scope' AND status = 'open';
END $$;
REVOKE ALL ON FUNCTION public.admin_deal_scope(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_deal_scope(uuid, text, text) TO authenticated;

-- ── 3. Articles to read (recall misses, admin's own links) ────────────────────
CREATE TABLE IF NOT EXISTS public.deal_read_queue (
  url        text PRIMARY KEY CHECK (url ~ '^https?://' AND length(url) <= 1000),
  source     text,
  reason     text NOT NULL DEFAULT 'admin' CHECK (reason IN ('admin', 'recall_miss', 'error_report')),
  added_by   uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  added_at   timestamptz NOT NULL DEFAULT now(),
  read_at    timestamptz,
  outcome    text
);
ALTER TABLE public.deal_read_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.deal_read_queue FROM anon, authenticated;
GRANT ALL ON public.deal_read_queue TO service_role;

CREATE OR REPLACE FUNCTION public.admin_read_article(_url text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF trim(coalesce(_url, '')) !~ '^https?://[^\s]+\.[^\s]+' THEN RAISE EXCEPTION 'Paste the article''s link' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.deal_read_queue (url, source, reason, added_by)
  VALUES (trim(_url), regexp_replace(trim(_url), '^https?://(www\.)?([^/]+).*$', '\2'), 'admin', auth.uid())
  ON CONFLICT (url) DO UPDATE SET read_at = NULL, outcome = NULL, added_at = now();
END $$;
REVOKE ALL ON FUNCTION public.admin_read_article(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_read_article(text) TO authenticated;

-- ── 4. Recall test ───────────────────────────────────────────────────────────
-- A round a tracker named publicly, entered by an admin, and what we found for it.
CREATE TABLE IF NOT EXISTS public.recall_checks (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tracker       text NOT NULL CHECK (length(tracker) BETWEEN 2 AND 80),
  company       text NOT NULL CHECK (length(company) BETWEEN 2 AND 120),
  amount_usd    numeric CHECK (amount_usd IS NULL OR amount_usd > 0),
  stage         text,
  lead          text CHECK (lead IS NULL OR length(lead) <= 200),
  announced_on  date NOT NULL,
  source_url    text CHECK (source_url IS NULL OR source_url ~ '^https?://'),
  added_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  added_at      timestamptz NOT NULL DEFAULT now(),
  deal_id       uuid REFERENCES public.deals(id) ON DELETE SET NULL,
  found         boolean,
  amount_ok     boolean,
  lead_ok       boolean,
  checked_at    timestamptz,
  UNIQUE (tracker, company, announced_on)
);
ALTER TABLE public.recall_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.recall_checks FROM anon, authenticated;
GRANT ALL ON public.recall_checks TO service_role;

-- Looks for each check's round: the same company (by name key), within 60 days (or the
-- same year for year-only dates), then whether the amount (±15%) and the lead agree.
CREATE OR REPLACE FUNCTION public.recall_match()
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; d record; n int := 0;
BEGIN
  FOR r IN SELECT * FROM public.recall_checks LOOP
    SELECT dd.id, dd.amount_usd INTO d
      FROM public.deals dd JOIN public.companies c ON c.id = dd.company_id
     WHERE dd.status = 'published' AND public.company_key(c.name) = public.company_key(r.company)
       AND (abs(dd.date_announced - r.announced_on) <= 60
            OR (dd.date_precision = 'year' AND extract(year FROM dd.date_announced) = extract(year FROM r.announced_on)))
     ORDER BY abs(dd.date_announced - r.announced_on) LIMIT 1;
    UPDATE public.recall_checks SET
      deal_id = d.id, found = d.id IS NOT NULL,
      amount_ok = CASE WHEN d.id IS NULL OR r.amount_usd IS NULL THEN NULL
                       WHEN d.amount_usd IS NULL THEN false
                       ELSE abs(d.amount_usd - r.amount_usd) <= 0.15 * r.amount_usd END,
      lead_ok = CASE WHEN d.id IS NULL OR r.lead IS NULL THEN NULL
                     ELSE EXISTS (SELECT 1 FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id
                                   WHERE di.deal_id = d.id AND di.role = 'lead'
                                     AND EXISTS (SELECT 1 FROM regexp_split_to_table(r.lead, '\s*[;,]\s*|\s+and\s+') l
                                                  WHERE length(trim(l)) > 1 AND (public.graph_norm(i.name) = public.graph_norm(l)
                                                    OR public.graph_norm(i.name) LIKE public.graph_norm(l) || ' %'
                                                    OR public.graph_norm(l) LIKE public.graph_norm(i.name) || ' %'))) END,
      checked_at = now()
     WHERE id = r.id;
    n := n + 1;
    -- A miss with an article: read it.
    IF d.id IS NULL AND r.source_url IS NOT NULL THEN
      INSERT INTO public.deal_read_queue (url, source, reason) VALUES (r.source_url, r.tracker, 'recall_miss')
      ON CONFLICT (url) DO NOTHING;
    END IF;
  END LOOP;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.recall_match() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recall_match() TO service_role;

-- _rows: [{tracker, company, amount_usd, stage, lead, date, url}]; returns how many were added.
CREATE OR REPLACE FUNCTION public.admin_recall_add(_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE x jsonb; n int := 0; bad int := 0; dt date; amt numeric;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF jsonb_array_length(coalesce(_rows, '[]'::jsonb)) > 200 THEN RAISE EXCEPTION 'At most 200 rows at a time' USING ERRCODE = '22023'; END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(coalesce(_rows, '[]'::jsonb)) LOOP
    dt := CASE WHEN (x->>'date') ~ '^\d{4}-\d{2}-\d{2}$' THEN (x->>'date')::date
               WHEN (x->>'date') ~ '^\d{4}-\d{2}$' THEN ((x->>'date') || '-15')::date END;
    amt := CASE WHEN (x->>'amount_usd') ~ '^\d+(\.\d+)?$' THEN (x->>'amount_usd')::numeric END;
    IF dt IS NULL OR length(trim(coalesce(x->>'company', ''))) < 2 OR length(trim(coalesce(x->>'tracker', ''))) < 2
       OR (nullif(trim(x->>'url'), '') IS NOT NULL AND trim(x->>'url') !~ '^https?://') THEN bad := bad + 1; CONTINUE; END IF;
    INSERT INTO public.recall_checks (tracker, company, amount_usd, stage, lead, announced_on, source_url, added_by)
    VALUES (left(trim(x->>'tracker'), 80), left(trim(x->>'company'), 120), amt, public.deal_stage_norm(x->>'stage'),
            left(nullif(trim(x->>'lead'), ''), 200), dt, nullif(trim(x->>'url'), ''), auth.uid())
    ON CONFLICT (tracker, company, announced_on) DO UPDATE SET amount_usd = excluded.amount_usd, stage = excluded.stage,
      lead = excluded.lead, source_url = coalesce(excluded.source_url, recall_checks.source_url);
    n := n + 1;
  END LOOP;
  PERFORM public.recall_match();
  RETURN jsonb_build_object('added', n, 'skipped', bad);
END $$;

CREATE OR REPLACE FUNCTION public.admin_recall_report()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  PERFORM public.recall_match();
  RETURN jsonb_build_object(
    'by_year', coalesce((SELECT jsonb_agg(x ORDER BY x->>'year' DESC) FROM (
       SELECT jsonb_build_object('year', extract(year FROM announced_on)::int, 'checks', count(*), 'found', count(*) FILTER (WHERE rc.found),
              'amount_checked', count(amount_ok), 'amount_ok', count(*) FILTER (WHERE amount_ok),
              'lead_checked', count(lead_ok), 'lead_ok', count(*) FILTER (WHERE lead_ok)) AS x
         FROM public.recall_checks rc GROUP BY extract(year FROM announced_on)) t), '[]'::jsonb),
    'by_tracker', coalesce((SELECT jsonb_agg(jsonb_build_object('tracker', tracker, 'checks', n, 'found', f) ORDER BY n DESC) FROM (
       SELECT tracker, count(*) n, count(*) FILTER (WHERE rc.found) f FROM public.recall_checks rc GROUP BY 1) t), '[]'::jsonb),
    'last_28_days', (SELECT jsonb_build_object('checks', count(*), 'found', count(*) FILTER (WHERE rc.found))
                       FROM public.recall_checks rc WHERE rc.added_at > now() - interval '28 days'),
    'misses', coalesce((SELECT jsonb_agg(x) FROM (
       SELECT jsonb_build_object('id', r.id, 'tracker', r.tracker, 'company', r.company, 'amount_usd', r.amount_usd, 'stage', r.stage,
              'lead', r.lead, 'date', r.announced_on, 'url', r.source_url, 'found', r.found, 'amount_ok', r.amount_ok, 'lead_ok', r.lead_ok,
              'deal_id', r.deal_id, 'queued', EXISTS (SELECT 1 FROM public.deal_read_queue q WHERE q.url = r.source_url),
              'read', (SELECT q.outcome FROM public.deal_read_queue q WHERE q.url = r.source_url)) AS x
         FROM public.recall_checks r WHERE NOT r.found OR r.amount_ok = false OR r.lead_ok = false
        ORDER BY r.announced_on DESC LIMIT 100) t), '[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION public.admin_recall_remove(_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  DELETE FROM public.recall_checks WHERE id = _id;
END $$;
REVOKE ALL ON FUNCTION public.admin_recall_add(jsonb), public.admin_recall_report(), public.admin_recall_remove(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_recall_add(jsonb), public.admin_recall_report(), public.admin_recall_remove(uuid) TO authenticated;

-- ── 5. Benchmarks, each with its definition ──────────────────────────────────
ALTER TABLE public.coverage_benchmarks ALTER COLUMN startups DROP NOT NULL;
ALTER TABLE public.coverage_benchmarks DROP CONSTRAINT IF EXISTS coverage_benchmarks_startups_check;
ALTER TABLE public.coverage_benchmarks ADD CONSTRAINT coverage_benchmarks_startups_check CHECK (startups IS NULL OR startups > 0);
ALTER TABLE public.coverage_benchmarks ADD COLUMN IF NOT EXISTS deals int CHECK (deals IS NULL OR deals > 0);
ALTER TABLE public.coverage_benchmarks ADD COLUMN IF NOT EXISTS usd numeric CHECK (usd IS NULL OR usd > 0);
ALTER TABLE public.coverage_benchmarks ADD COLUMN IF NOT EXISTS definition text;
-- Which of our counts is computed the same way: startups_raised (startups with a round,
-- no exits), deals_100k (rounds of $100K+ incl. debt, grants and exits), equity_debt (equity
-- and debt rounds, no grants or exits), disclosed (rounds with a disclosed amount, no exits).
ALTER TABLE public.coverage_benchmarks ADD COLUMN IF NOT EXISTS our_rule text CHECK (our_rule IS NULL OR our_rule IN ('startups_raised', 'deals_100k', 'equity_debt', 'disclosed'));
ALTER TABLE public.coverage_benchmarks ADD COLUMN IF NOT EXISTS note text;

UPDATE public.coverage_benchmarks SET our_rule = 'startups_raised',
  definition = 'African tech startups that raised funding in the year. A minimum, not a full count.'
 WHERE source = 'Disrupt Africa';
UPDATE public.coverage_benchmarks SET usd = 1640000000 WHERE source = 'Disrupt Africa' AND year = 2025;
UPDATE public.coverage_benchmarks SET usd = 1120000000 WHERE source = 'Disrupt Africa' AND year = 2024;

INSERT INTO public.coverage_benchmarks (year, source, startups, deals, usd, url, definition, our_rule, note) VALUES
  (2025, 'Partech Africa', NULL, 569, 4100000000,
   'https://partechpartners.com/news/2025-partech-africa-tech-vc-report-african-tech-funding-rebounds-to-us41b-driven-by-record-debt-activity-and-disciplined-equity-growth',
   'Tech equity rounds (462) and debt deals (107) in African tech companies.', 'equity_debt', '462 equity + 107 debt'),
  (2025, 'Briter', NULL, 635, 3600000000,
   'https://www.briter.co/insights/reports/africa-investment-report-2025',
   'Publicly disclosed deals into African startups. Briter adds about $200M of undisclosed rounds for a $3.8B total.', 'disclosed', 'Disclosed deals only; 365 more tracked but undisclosed'),
  (2025, 'Africa: The Big Deal', NULL, NULL, 3200000000,
   'https://thebigdeal.substack.com',
   'Deals of $100K or more announced by African startups: equity, debt and grants, exits listed separately.', 'deals_100k', 'Full-year deal count not published in the summary we read'),
  (2025, 'AVCA', NULL, 500, 3900000000,
   'https://www.avca.africa',
   'Venture capital deals in Africa tracked by the African Private Capital Association.', 'equity_debt', 'More than 500 deals')
ON CONFLICT (year, source) DO UPDATE SET deals = excluded.deals, usd = excluded.usd, url = excluded.url, definition = excluded.definition,
  our_rule = excluded.our_rule, note = excluded.note;

GRANT SELECT ON public.coverage_benchmarks TO anon, authenticated;
DROP POLICY IF EXISTS "Anyone reads benchmarks" ON public.coverage_benchmarks;
CREATE POLICY "Anyone reads benchmarks" ON public.coverage_benchmarks FOR SELECT TO anon, authenticated USING (true);

-- Our number under one rule for one year.
CREATE OR REPLACE FUNCTION public.market_count_rule(_year int, _rule text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH d AS (
    SELECT d.id, d.company_id, d.amount_usd, d.scope, d.instrument, public.deal_stage_norm(d.stage) AS stage
      FROM public.deals d
     WHERE d.status = 'published' AND d.date_announced >= make_date(_year, 1, 1) AND d.date_announced < make_date(_year + 1, 1, 1))
  SELECT CASE _rule
    WHEN 'startups_raised' THEN (SELECT jsonb_build_object('count', count(DISTINCT company_id), 'usd', coalesce(sum(amount_usd), 0), 'unit', 'startups') FROM d WHERE scope = 'startup')
    WHEN 'deals_100k' THEN (SELECT jsonb_build_object('count', count(*), 'usd', coalesce(sum(amount_usd), 0), 'unit', 'deals') FROM d WHERE amount_usd >= 100000)
    WHEN 'equity_debt' THEN (SELECT jsonb_build_object('count', count(*), 'usd', coalesce(sum(amount_usd), 0), 'unit', 'deals') FROM d
                               WHERE scope = 'startup' AND coalesce(instrument, '') <> 'Grant' AND coalesce(stage, '') <> 'Grant')
    WHEN 'disclosed' THEN (SELECT jsonb_build_object('count', count(*), 'usd', coalesce(sum(amount_usd), 0), 'unit', 'deals') FROM d
                             WHERE scope = 'startup' AND amount_usd IS NOT NULL)
  END
$$;
REVOKE ALL ON FUNCTION public.market_count_rule(int, text) FROM PUBLIC, anon, authenticated;

-- Every tracker's number with its definition, and ours counted the same way.
CREATE OR REPLACE FUNCTION public.market_benchmarks(_year int DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'year', b.year, 'source', b.source, 'url', b.url, 'definition', b.definition, 'note', b.note,
      'their_count', coalesce(CASE WHEN b.our_rule = 'startups_raised' THEN b.startups ELSE b.deals END, b.deals, b.startups),
      'their_unit', CASE WHEN b.our_rule = 'startups_raised' THEN 'startups' ELSE 'deals' END,
      'their_usd', b.usd,
      'ours', CASE WHEN b.our_rule IS NOT NULL THEN public.market_count_rule(b.year, b.our_rule) END)
    ORDER BY b.year DESC, b.source), '[]'::jsonb)
    FROM public.coverage_benchmarks b
   WHERE (_year IS NULL OR b.year = _year) AND b.year >= 2015
$$;
REVOKE ALL ON FUNCTION public.market_benchmarks(int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.market_benchmarks(int) TO anon, authenticated;

-- Admin: add or change a tracker's yearly number.
CREATE OR REPLACE FUNCTION public.admin_set_benchmark(_year int, _source text, _startups int, _deals int, _usd numeric, _url text,
  _definition text, _rule text, _note text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF _url !~ '^https?://' OR length(trim(coalesce(_source, ''))) < 2 OR length(trim(coalesce(_definition, ''))) < 10 THEN
    RAISE EXCEPTION 'A source, a link and its definition are needed' USING ERRCODE = '22023';
  END IF;
  IF _startups IS NULL AND _deals IS NULL AND _usd IS NULL THEN RAISE EXCEPTION 'Give at least one number' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.coverage_benchmarks (year, source, startups, deals, usd, url, definition, our_rule, note)
  VALUES (_year, trim(_source), _startups, _deals, _usd, trim(_url), trim(_definition), _rule, nullif(trim(_note), ''))
  ON CONFLICT (year, source) DO UPDATE SET startups = excluded.startups, deals = excluded.deals, usd = excluded.usd, url = excluded.url,
    definition = excluded.definition, our_rule = excluded.our_rule, note = excluded.note;
END $$;
REVOKE ALL ON FUNCTION public.admin_set_benchmark(int, text, int, int, numeric, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_benchmark(int, text, int, int, numeric, text, text, text, text) TO authenticated;

-- ── 6. The explorer ──────────────────────────────────────────────────────────
-- Free while we find out whether this is worth paying for: settings an admin can change.
--   market_free_export_rows: CSV rows a person may export a month without a plan (default 1000)
--   market_free_alerts: alerts and saved searches without a plan (default 10)
CREATE OR REPLACE FUNCTION public.market_setting_int(_key text, _default int)
RETURNS int LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT CASE WHEN jsonb_typeof(value) = 'number' THEN (value)::text::int END FROM public.app_settings WHERE key = _key), _default)
$$;
REVOKE ALL ON FUNCTION public.market_setting_int(text, int) FROM PUBLIC, anon, authenticated;

-- Regions the filters accept besides a country code.
CREATE OR REPLACE FUNCTION public.market_region_has(_region text, _iso2 text)
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE upper(_region)
    WHEN 'EAST_AFRICA' THEN upper(_iso2) = ANY (ARRAY['KE','UG','TZ','RW','BI','ET','SO','DJ','ER','SS','SD'])
    WHEN 'WEST_AFRICA' THEN upper(_iso2) = ANY (ARRAY['NG','GH','SN','CI','BJ','TG','BF','ML','NE','GM','GN','GW','LR','SL','CV','MR'])
    WHEN 'NORTH_AFRICA' THEN upper(_iso2) = ANY (ARRAY['EG','MA','TN','DZ','LY','EH'])
    WHEN 'SOUTHERN_AFRICA' THEN upper(_iso2) = ANY (ARRAY['ZA','BW','NA','ZM','ZW','MZ','MW','LS','SZ','AO','MG','MU','SC','KM','RE','YT'])
    WHEN 'CENTRAL_AFRICA' THEN upper(_iso2) = ANY (ARRAY['CM','CF','TD','CG','CD','GA','GQ','ST'])
    ELSE false END
$$;

-- Does one round match a set of filters? Keys (all optional):
--   q company name; country (ISO2 or a region); sector; stage (one or a list); instrument;
--   min_usd, max_usd; from, to (dates); investor (id or slug); lead_only; exits: include
--   (default) | exclude | only.
CREATE OR REPLACE FUNCTION public.market_deal_match(_d public.deals, _c public.companies, _f jsonb)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _d.status = 'published'
    AND (coalesce(_f->>'exits', 'include') = 'include'
         OR (_f->>'exits' = 'exclude' AND _d.scope = 'startup')
         OR (_f->>'exits' = 'only' AND _d.scope = 'exit'))
    AND (nullif(_f->>'q', '') IS NULL OR _c.name ILIKE '%' || replace(replace(_f->>'q', '%', ''), '_', '') || '%')
    AND (nullif(_f->>'country', '') IS NULL
         OR _c.hq_country = upper(_f->>'country') OR upper(_f->>'country') = ANY (coalesce(_c.countries, '{}'))
         OR public.market_region_has(_f->>'country', _c.hq_country))
    AND (nullif(_f->>'sector', '') IS NULL OR EXISTS (SELECT 1 FROM unnest(coalesce(_c.sectors, '{}')) x WHERE lower(x) = lower(_f->>'sector')))
    AND (_f->'stage' IS NULL OR jsonb_typeof(_f->'stage') = 'null'
         OR (jsonb_typeof(_f->'stage') = 'string' AND (nullif(_f->>'stage', '') IS NULL OR public.deal_stage_norm(_d.stage) = public.deal_stage_norm(_f->>'stage')))
         OR (jsonb_typeof(_f->'stage') = 'array' AND (jsonb_array_length(_f->'stage') = 0
             OR public.deal_stage_norm(_d.stage) IN (SELECT public.deal_stage_norm(s) FROM jsonb_array_elements_text(_f->'stage') s))))
    AND (nullif(_f->>'instrument', '') IS NULL OR _d.instrument = public.deal_instrument_norm(_f->>'instrument'))
    AND (nullif(_f->>'min_usd', '') IS NULL OR _d.amount_usd >= (_f->>'min_usd')::numeric)
    AND (nullif(_f->>'max_usd', '') IS NULL OR _d.amount_usd <= (_f->>'max_usd')::numeric)
    AND (nullif(_f->>'from', '') IS NULL OR _d.date_announced >= (_f->>'from')::date)
    AND (nullif(_f->>'to', '') IS NULL OR _d.date_announced <= (_f->>'to')::date)
    AND (nullif(_f->>'investor', '') IS NULL OR EXISTS (
          SELECT 1 FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id
           LEFT JOIN public.investor_vehicles vh ON vh.vehicle_id = di.investor_id
           WHERE di.deal_id = _d.id AND (i.id::text = _f->>'investor' OR i.slug = _f->>'investor' OR vh.investor_id::text = _f->>'investor'
                  OR vh.investor_id = (SELECT id FROM public.investors WHERE slug = _f->>'investor' LIMIT 1))
             AND (coalesce((_f->>'lead_only')::boolean, false) = false OR di.role = 'lead')))
    AND (nullif(_f->>'investor', '') IS NOT NULL OR coalesce((_f->>'lead_only')::boolean, false) = false
         OR EXISTS (SELECT 1 FROM public.deal_investors di WHERE di.deal_id = _d.id AND di.role = 'lead'))
$$;
REVOKE ALL ON FUNCTION public.market_deal_match(public.deals, public.companies, jsonb) FROM PUBLIC, anon, authenticated;

-- Filters a person sends: only known keys, sane values (bad dates or amounts are dropped).
CREATE OR REPLACE FUNCTION public.market_clean_filters(_f jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE o jsonb := '{}'::jsonb; k text;
BEGIN
  IF _f IS NULL OR jsonb_typeof(_f) <> 'object' THEN RETURN o; END IF;
  FOREACH k IN ARRAY ARRAY['q', 'country', 'sector', 'instrument', 'investor'] LOOP
    IF jsonb_typeof(_f->k) = 'string' AND length(trim(_f->>k)) BETWEEN 1 AND 100 THEN o := o || jsonb_build_object(k, trim(_f->>k)); END IF;
  END LOOP;
  IF jsonb_typeof(_f->'stage') = 'string' AND length(_f->>'stage') BETWEEN 1 AND 40 THEN o := o || jsonb_build_object('stage', _f->>'stage');
  ELSIF jsonb_typeof(_f->'stage') = 'array' AND jsonb_array_length(_f->'stage') BETWEEN 1 AND 12 THEN o := o || jsonb_build_object('stage', _f->'stage'); END IF;
  FOREACH k IN ARRAY ARRAY['min_usd', 'max_usd'] LOOP
    IF (_f->>k) ~ '^\d{1,13}(\.\d+)?$' THEN o := o || jsonb_build_object(k, (_f->>k)::numeric); END IF;
  END LOOP;
  FOREACH k IN ARRAY ARRAY['from', 'to'] LOOP
    IF (_f->>k) ~ '^(19|20)\d{2}-\d{2}-\d{2}$' THEN
      BEGIN o := o || jsonb_build_object(k, ((_f->>k)::date)::text); EXCEPTION WHEN others THEN NULL; END;
    END IF;
  END LOOP;
  IF (_f->>'lead_only') IN ('true', 'false') THEN o := o || jsonb_build_object('lead_only', (_f->>'lead_only')::boolean); END IF;
  IF _f->>'exits' IN ('include', 'exclude', 'only') THEN o := o || jsonb_build_object('exits', _f->>'exits'); END IF;
  IF _f->>'sort' IN ('date', 'amount') THEN o := o || jsonb_build_object('sort', _f->>'sort'); END IF;
  RETURN o;
END $$;

-- One page of rounds (20) plus a summary of everything that matches.
CREATE OR REPLACE FUNCTION public.market_explore(_filters jsonb DEFAULT '{}'::jsonb, _offset int DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f jsonb := public.market_clean_filters(_filters); r jsonb;
BEGIN
  IF NOT (public.can_view_graph() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Sign in to explore rounds' USING ERRCODE = '42501'; END IF;
  CREATE TEMP TABLE IF NOT EXISTS _mx (id uuid, company_id uuid, amount_usd numeric, date_announced date, scope text, stage text) ON COMMIT DROP;
  TRUNCATE _mx;
  INSERT INTO _mx
  SELECT d.id, d.company_id, d.amount_usd, d.date_announced, d.scope, public.deal_stage_norm(d.stage)
    FROM public.deals d JOIN public.companies c ON c.id = d.company_id
   WHERE d.status = 'published' AND public.market_deal_match(d, c, f);
  SELECT jsonb_build_object(
    'filters', f,
    'summary', (SELECT jsonb_build_object(
        'rounds', count(*) FILTER (WHERE scope = 'startup'), 'usd', coalesce(sum(amount_usd) FILTER (WHERE scope = 'startup'), 0),
        'sized', count(amount_usd) FILTER (WHERE scope = 'startup'),
        'median_usd', percentile_cont(0.5) WITHIN GROUP (ORDER BY amount_usd) FILTER (WHERE scope = 'startup' AND amount_usd IS NOT NULL),
        'companies', count(DISTINCT company_id) FILTER (WHERE scope = 'startup'),
        'exits', count(*) FILTER (WHERE scope = 'exit'), 'exits_usd', coalesce(sum(amount_usd) FILTER (WHERE scope = 'exit'), 0),
        'first', min(date_announced), 'last', max(date_announced)) FROM _mx),
    'top_leads', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'slug', i.slug, 'name', i.name, 'rounds', n) ORDER BY n DESC, i.name) FROM (
        SELECT coalesce(vh.investor_id, di.investor_id) AS inv, count(DISTINCT di.deal_id) n
          FROM _mx m JOIN public.deal_investors di ON di.deal_id = m.id AND di.role = 'lead'
          LEFT JOIN public.investor_vehicles vh ON vh.vehicle_id = di.investor_id
         WHERE m.scope = 'startup' GROUP BY 1 ORDER BY 2 DESC LIMIT 5) x JOIN public.investors i ON i.id = x.inv), '[]'::jsonb),
    'by_stage', coalesce((SELECT jsonb_agg(jsonb_build_object('stage', s, 'rounds', n) ORDER BY n DESC) FROM (
        SELECT coalesce(stage, 'Not stated') s, count(*) n FROM _mx WHERE scope = 'startup' GROUP BY 1) x), '[]'::jsonb),
    'by_year', coalesce((SELECT jsonb_agg(jsonb_build_object('year', y, 'rounds', n, 'usd', usd) ORDER BY y) FROM (
        SELECT extract(year FROM date_announced)::int y, count(*) n, coalesce(sum(amount_usd), 0) usd FROM _mx
         WHERE scope = 'startup' AND date_announced IS NOT NULL GROUP BY 1) x), '[]'::jsonb),
    'total', (SELECT count(*) FROM _mx),
    'rows', coalesce((SELECT jsonb_agg(row_to_json(x)::jsonb) FROM (
        SELECT d.id, c.name AS company, c.slug AS company_slug, c.hq_country AS country, coalesce(c.sectors, '{}') AS sectors,
               public.deal_stage_norm(d.stage) AS stage, d.round_label, d.instrument, d.amount_usd, d.amount_original, d.currency,
               d.date_announced, d.date_precision, d.scope,
               (SELECT coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug, 'role', di.role, 'co_lead', di.shared_lead)
                         ORDER BY (di.role = 'lead') DESC, i.name), '[]'::jsonb)
                  FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id WHERE di.deal_id = d.id) AS investors,
               (SELECT count(*) FROM public.deal_sources s WHERE s.deal_id = d.id) AS sources,
               EXISTS (SELECT 1 FROM public.deal_investors di WHERE di.deal_id = d.id AND di.confirmed_by_fund) AS confirmed
          FROM _mx m JOIN public.deals d ON d.id = m.id JOIN public.companies c ON c.id = d.company_id
         ORDER BY CASE WHEN f->>'sort' = 'amount' THEN d.amount_usd END DESC NULLS LAST, d.date_announced DESC NULLS LAST, d.id
        OFFSET greatest(coalesce(_offset, 0), 0) LIMIT 20) x), '[]'::jsonb)
  ) INTO r;
  RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.market_explore(jsonb, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.market_explore(jsonb, int) TO authenticated;

-- Filter choices with how many startup rounds each has (sectors as people spell them most).
CREATE OR REPLACE FUNCTION public.market_filter_options()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.can_view_graph() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'sectors', coalesce((SELECT jsonb_agg(jsonb_build_object('value', label, 'rounds', n) ORDER BY n DESC) FROM (
        SELECT (array_agg(s ORDER BY cnt DESC))[1] AS label, sum(cnt)::int AS n FROM (
          SELECT s, lower(s) AS k, count(*) cnt FROM public.deals d JOIN public.companies c ON c.id = d.company_id, unnest(coalesce(c.sectors, '{}')) s
           WHERE d.status = 'published' AND length(s) BETWEEN 2 AND 40 GROUP BY 1, 2) x GROUP BY k HAVING sum(cnt) >= 2 ORDER BY 2 DESC LIMIT 40) t), '[]'::jsonb),
    'countries', coalesce((SELECT jsonb_agg(jsonb_build_object('value', c.hq_country, 'name', coalesce(rc.name, c.hq_country), 'rounds', n) ORDER BY n DESC) FROM (
        SELECT c.hq_country, count(*) n FROM public.deals d JOIN public.companies c ON c.id = d.company_id
         WHERE d.status = 'published' AND c.hq_country IS NOT NULL GROUP BY 1) c LEFT JOIN public.ref_countries rc ON rc.iso2 = c.hq_country), '[]'::jsonb),
    'stages', coalesce((SELECT jsonb_agg(jsonb_build_object('value', st, 'rounds', n) ORDER BY n DESC) FROM (
        SELECT public.deal_stage_norm(stage) st, count(*) n FROM public.deals WHERE status = 'published' AND public.deal_stage_norm(stage) IS NOT NULL GROUP BY 1) t), '[]'::jsonb),
    'instruments', coalesce((SELECT jsonb_agg(jsonb_build_object('value', instrument, 'rounds', n) ORDER BY n DESC) FROM (
        SELECT instrument, count(*) n FROM public.deals WHERE status = 'published' AND instrument IS NOT NULL GROUP BY 1) t), '[]'::jsonb),
    'years', coalesce((SELECT jsonb_agg(y ORDER BY y DESC) FROM (SELECT DISTINCT extract(year FROM date_announced)::int y FROM public.deals
        WHERE status = 'published' AND date_announced IS NOT NULL) t), '[]'::jsonb));
END $$;

-- Investors by name, most active first (for the investor filter).
CREATE OR REPLACE FUNCTION public.market_investor_search(_q text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.can_view_graph() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  IF length(trim(coalesce(_q, ''))) < 2 THEN RETURN '[]'::jsonb; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'slug', slug, 'name', name, 'rounds', n) ORDER BY n DESC, name) FROM (
    SELECT i.id, i.slug, i.name, (SELECT count(*) FROM public.deal_investors di JOIN public.deals d ON d.id = di.deal_id
                                    WHERE di.investor_id = i.id AND d.status = 'published') n
      FROM public.investors i WHERE i.name ILIKE '%' || replace(replace(trim(_q), '%', ''), '_', '') || '%'
     ORDER BY 4 DESC, i.name LIMIT 8) t), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.market_filter_options(), public.market_investor_search(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.market_filter_options(), public.market_investor_search(text) TO authenticated;

-- One round with everything behind it.
CREATE OR REPLACE FUNCTION public.market_round(_deal uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb;
BEGIN
  IF NOT (public.can_view_graph() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Sign in to see rounds' USING ERRCODE = '42501'; END IF;
  SELECT jsonb_build_object(
    'id', d.id, 'company', c.name, 'company_slug', c.slug, 'website', c.website, 'country', c.hq_country, 'sectors', coalesce(c.sectors, '{}'),
    'stage', public.deal_stage_norm(d.stage), 'round_label', d.round_label, 'instrument', d.instrument,
    'amount_usd', d.amount_usd, 'amount_original', d.amount_original, 'currency', d.currency,
    'date', d.date_announced, 'date_precision', d.date_precision, 'scope', d.scope, 'scope_reason', d.scope_reason,
    'investors', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug, 'role', di.role, 'co_lead', di.shared_lead,
                    'quote', di.quote, 'source_url', di.source_url, 'confirmed', di.confirmed_by_fund) ORDER BY (di.role = 'lead') DESC, i.name), '[]'::jsonb)
                    FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id WHERE di.deal_id = d.id),
    'facts', (SELECT coalesce(jsonb_agg(jsonb_build_object('field', f.field, 'value', f.value, 'quote', f.quote, 'source_url', f.source_url)
                    ORDER BY f.field, f.created_at), '[]'::jsonb) FROM public.deal_facts f WHERE f.deal_id = d.id),
    'sources', (SELECT coalesce(jsonb_agg(jsonb_build_object('url', s.url, 'site', s.site, 'date', s.published_on) ORDER BY s.published_on NULLS LAST), '[]'::jsonb)
                  FROM public.deal_sources s WHERE s.deal_id = d.id),
    'disagreements', (SELECT coalesce(jsonb_agg(jsonb_build_object('field', v.field, 'ours', v.current_value, 'other', v.other_value, 'source', v.other_source, 'reason', v.reason)), '[]'::jsonb)
                        FROM public.deal_review v WHERE v.deal_id = d.id AND v.status = 'open' AND v.field IN ('amount_usd', 'round')),
    'corrections', (SELECT coalesce(jsonb_agg(jsonb_build_object('note', x.note, 'date', x.corrected_on, 'source_url', x.source_url) ORDER BY x.corrected_on DESC), '[]'::jsonb)
                      FROM public.data_corrections x WHERE x.subject_kind = 'deal' AND x.subject_id = d.id::text),
    'company_rounds', (SELECT count(*) FROM public.deals o WHERE o.company_id = d.company_id AND o.status = 'published'))
  INTO r
  FROM public.deals d JOIN public.companies c ON c.id = d.company_id
  WHERE d.id = _deal AND (d.status = 'published' OR public.has_role(auth.uid(), 'admin'));
  IF r IS NULL THEN RAISE EXCEPTION 'Round not found' USING ERRCODE = 'P0002'; END IF;
  RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.market_round(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.market_round(uuid) TO authenticated;

-- CSV rows for the filters. A plan's export allowance when there is one; otherwise the
-- free monthly rows (market_free_export_rows) while we test the product.
CREATE OR REPLACE FUNCTION public.market_export(_filters jsonb DEFAULT '{}'::jsonb, _max int DEFAULT 1000)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); f jsonb := public.market_clean_filters(_filters); p record; owner uuid; used int; lim int; take int; out jsonb; n int;
BEGIN
  IF uid IS NULL OR NOT (public.can_view_graph() OR public.has_role(uid, 'admin')) THEN RAISE EXCEPTION 'Sign in to export' USING ERRCODE = '42501'; END IF;
  SELECT * INTO p FROM public.data_plan_pass(uid);
  IF p.pass_id IS NOT NULL AND coalesce((p.allowances->>'data_export')::int, 0) > 0 THEN
    owner := p.owner_id; lim := greatest((p.allowances->>'data_export')::int, public.market_setting_int('market_free_export_rows', 1000));
  ELSE
    owner := uid; lim := public.market_setting_int('market_free_export_rows', 1000);
  END IF;
  SELECT coalesce(sum(rows), 0) INTO used FROM public.data_exports WHERE owner_id = owner AND created_at >= public.nairobi_month_start();
  take := least(greatest(lim - used, 0), greatest(coalesce(_max, 1000), 1), 5000);
  IF take = 0 THEN RAISE EXCEPTION 'This month''s % export rows are used; more on the 1st', lim USING ERRCODE = 'P0001'; END IF;
  WITH d AS (
    SELECT d.* FROM public.deals d JOIN public.companies c ON c.id = d.company_id
     WHERE d.status = 'published' AND public.market_deal_match(d, c, f)
     ORDER BY d.date_announced DESC NULLS LAST, d.id LIMIT take)
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'date', d.date_announced, 'company', c.name, 'country', c.hq_country, 'sectors', array_to_string(coalesce(c.sectors, '{}'), '; '),
      'type', CASE d.scope WHEN 'exit' THEN 'Exit' ELSE 'Startup round' END,
      'stage', public.deal_stage_norm(d.stage), 'instrument', d.instrument, 'amount_usd', d.amount_usd,
      'amount_original', d.amount_original, 'currency', d.currency,
      'leads', (SELECT string_agg(i.name, '; ' ORDER BY i.name) FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id WHERE di.deal_id = d.id AND di.role = 'lead'),
      'investors', (SELECT string_agg(i.name, '; ' ORDER BY i.name) FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id WHERE di.deal_id = d.id AND di.role <> 'lead'),
      'sources', coalesce((SELECT string_agg(s.url, ' ' ORDER BY s.url) FROM public.deal_sources s WHERE s.deal_id = d.id), d.source_url)
    ) ORDER BY d.date_announced DESC NULLS LAST), '[]'::jsonb), count(*) INTO out, n
    FROM d JOIN public.companies c ON c.id = d.company_id;
  INSERT INTO public.data_exports (user_id, owner_id, rows, filters) VALUES (uid, owner, n, f);
  RETURN jsonb_build_object('rows', out, 'count', n, 'left', lim - used - n, 'limit', lim);
END $$;
REVOKE ALL ON FUNCTION public.market_export(jsonb, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.market_export(jsonb, int) TO authenticated;

-- The rounds two investors were both in (co-investors with the evidence).
CREATE OR REPLACE FUNCTION public.investor_shared_rounds(_a uuid, _b uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.can_view_graph() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  RETURN coalesce((SELECT jsonb_agg(x ORDER BY x->>'date' DESC) FROM (
    SELECT jsonb_build_object('id', d.id, 'company', c.name, 'company_slug', c.slug, 'date', d.date_announced,
           'stage', public.deal_stage_norm(d.stage), 'amount_usd', d.amount_usd,
           'a_role', (SELECT di.role FROM public.deal_investors di LEFT JOIN public.investor_vehicles vh ON vh.vehicle_id = di.investor_id
                       WHERE di.deal_id = d.id AND coalesce(vh.investor_id, di.investor_id) = _a ORDER BY (di.role = 'lead') DESC LIMIT 1),
           'b_role', (SELECT di.role FROM public.deal_investors di LEFT JOIN public.investor_vehicles vh ON vh.vehicle_id = di.investor_id
                       WHERE di.deal_id = d.id AND coalesce(vh.investor_id, di.investor_id) = _b ORDER BY (di.role = 'lead') DESC LIMIT 1)) AS x
      FROM public.deals d JOIN public.companies c ON c.id = d.company_id
     WHERE d.status = 'published'
       AND EXISTS (SELECT 1 FROM public.deal_investors di LEFT JOIN public.investor_vehicles vh ON vh.vehicle_id = di.investor_id
                    WHERE di.deal_id = d.id AND coalesce(vh.investor_id, di.investor_id) = _a)
       AND EXISTS (SELECT 1 FROM public.deal_investors di LEFT JOIN public.investor_vehicles vh ON vh.vehicle_id = di.investor_id
                    WHERE di.deal_id = d.id AND coalesce(vh.investor_id, di.investor_id) = _b)
     ORDER BY d.date_announced DESC LIMIT 50) t), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.investor_shared_rounds(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.investor_shared_rounds(uuid, uuid) TO authenticated;

-- ── Saved searches: alerts of kind 'search' with their filters, daily or weekly ──
ALTER TABLE public.data_alerts DROP CONSTRAINT IF EXISTS data_alerts_kind_check;
ALTER TABLE public.data_alerts ADD CONSTRAINT data_alerts_kind_check CHECK (kind IN ('sector', 'country', 'investor', 'company', 'search'));
ALTER TABLE public.data_alerts ADD COLUMN IF NOT EXISTS filters jsonb;
ALTER TABLE public.data_alerts ADD COLUMN IF NOT EXISTS frequency text NOT NULL DEFAULT 'daily';
ALTER TABLE public.data_alerts DROP CONSTRAINT IF EXISTS data_alerts_frequency_check;
ALTER TABLE public.data_alerts ADD CONSTRAINT data_alerts_frequency_check CHECK (frequency IN ('daily', 'weekly'));
ALTER TABLE public.data_alerts DROP CONSTRAINT IF EXISTS data_alerts_value_check;
ALTER TABLE public.data_alerts ADD CONSTRAINT data_alerts_value_check CHECK (length(value) BETWEEN 1 AND 200);

-- How many alerts a person may have: their plan's, at least the free number.
CREATE OR REPLACE FUNCTION public.market_alert_limit(_uid uuid)
RETURNS int LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT greatest(public.market_setting_int('market_free_alerts', 10),
                  coalesce((SELECT (p.allowances->>'data_alerts')::int FROM public.data_plan_pass(_uid) p WHERE p.pass_id IS NOT NULL), 0))
$$;
REVOKE ALL ON FUNCTION public.market_alert_limit(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.market_search_save(_filters jsonb, _label text, _frequency text DEFAULT 'weekly')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); f jsonb := public.market_clean_filters(_filters) - 'sort'; lim int; key text; aid uuid;
BEGIN
  IF uid IS NULL OR NOT (public.can_view_graph() OR public.has_role(uid, 'admin')) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  IF f = '{}'::jsonb THEN RAISE EXCEPTION 'Pick at least one filter to save' USING ERRCODE = '22023'; END IF;
  IF _frequency NOT IN ('daily', 'weekly') THEN RAISE EXCEPTION 'Daily or weekly' USING ERRCODE = '22023'; END IF;
  IF length(trim(coalesce(_label, ''))) NOT BETWEEN 2 AND 200 THEN RAISE EXCEPTION 'Give the search a name' USING ERRCODE = '22023'; END IF;
  key := md5(f::text);
  lim := public.market_alert_limit(uid);
  IF NOT EXISTS (SELECT 1 FROM public.data_alerts WHERE user_id = uid AND kind = 'search' AND value = key)
     AND (SELECT count(*) FROM public.data_alerts WHERE user_id = uid) >= lim THEN
    RAISE EXCEPTION 'You have % alerts and saved searches, the most for now', lim USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.data_alerts (user_id, kind, value, label, filters, frequency)
  VALUES (uid, 'search', key, left(trim(_label), 200), f, _frequency)
  ON CONFLICT (user_id, kind, value) DO UPDATE SET label = excluded.label, frequency = excluded.frequency
  RETURNING id INTO aid;
  RETURN aid;
END $$;
REVOKE ALL ON FUNCTION public.market_search_save(jsonb, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.market_search_save(jsonb, text, text) TO authenticated;

-- Follows (data_alert_add) get the same, larger limit while the product is free.
CREATE OR REPLACE FUNCTION public.data_alert_add(_kind text, _value text, _lead_only boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); lim int; lbl text; v text := trim(_value); aid uuid;
BEGIN
  IF uid IS NULL OR NOT (public.can_view_graph() OR public.has_role(uid, 'admin')) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  IF _kind NOT IN ('sector', 'country', 'investor', 'company') THEN RAISE EXCEPTION 'Nothing found to follow'; END IF;
  lim := public.market_alert_limit(uid);
  IF (SELECT count(*) FROM public.data_alerts WHERE user_id = uid) >= lim THEN
    RAISE EXCEPTION 'You have % alerts, the most for now', lim USING ERRCODE = 'P0001';
  END IF;
  lbl := CASE _kind
    WHEN 'investor' THEN (SELECT name FROM public.investors WHERE id::text = v OR slug = v LIMIT 1)
    WHEN 'company' THEN (SELECT name FROM public.companies WHERE id::text = v OR slug = v LIMIT 1)
    WHEN 'country' THEN (SELECT name FROM public.ref_countries WHERE iso2 = upper(v))
    WHEN 'sector' THEN CASE WHEN length(v) BETWEEN 2 AND 60 THEN v END END;
  IF lbl IS NULL THEN RAISE EXCEPTION 'Nothing found to follow'; END IF;
  IF _kind = 'investor' THEN v := (SELECT id::text FROM public.investors WHERE id::text = v OR slug = v LIMIT 1);
  ELSIF _kind = 'company' THEN v := (SELECT id::text FROM public.companies WHERE id::text = v OR slug = v LIMIT 1);
  ELSIF _kind = 'country' THEN v := upper(v); END IF;
  INSERT INTO public.data_alerts (user_id, kind, value, label, lead_only) VALUES (uid, _kind, v, lbl, coalesce(_lead_only, false))
  ON CONFLICT (user_id, kind, value) DO UPDATE SET lead_only = excluded.lead_only RETURNING id INTO aid;
  RETURN aid;
END $$;

-- What is due: daily alerts look back to their last run (at most 3 days); weekly ones run
-- when a week has passed and look back 8 days. Saved searches match with the explorer's
-- own filter test. Only alerts that ran are marked.
CREATE OR REPLACE FUNCTION public.data_alerts_due()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE out jsonb;
BEGIN
  DROP TABLE IF EXISTS _due;
  CREATE TEMP TABLE _due ON COMMIT DROP AS
  SELECT a.*, CASE WHEN a.frequency = 'weekly' THEN greatest(coalesce(a.last_sent_at, a.created_at - interval '7 days'), now() - interval '8 days')
                   ELSE greatest(coalesce(a.last_sent_at, a.created_at), now() - interval '3 days') END AS since
    FROM public.data_alerts a
   WHERE a.frequency = 'daily' OR a.last_sent_at IS NULL OR a.last_sent_at < now() - interval '6 days 12 hours';
  WITH hits AS (
    SELECT a.user_id, a.id AS alert_id, a.label, a.kind, d.id AS deal_id, c.name AS company, c.slug AS company_slug,
           public.deal_stage_norm(d.stage) AS stage, d.amount_usd, d.date_announced, d.source_url, d.scope,
           (SELECT string_agg(i.name, ', ') FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id WHERE di.deal_id = d.id AND di.role = 'lead') AS leads
      FROM _due a JOIN public.deals d ON d.status = 'published' AND d.created_at > a.since
      JOIN public.companies c ON c.id = d.company_id
     WHERE (a.kind = 'sector' AND EXISTS (SELECT 1 FROM unnest(coalesce(c.sectors, '{}')) x WHERE lower(x) = lower(a.value)))
        OR (a.kind = 'country' AND (c.hq_country = a.value OR a.value = ANY (coalesce(c.countries, '{}'))))
        OR (a.kind = 'company' AND c.id::text = a.value)
        OR (a.kind = 'investor' AND EXISTS (SELECT 1 FROM public.deal_investors di WHERE di.deal_id = d.id AND di.investor_id::text = a.value
              AND (NOT a.lead_only OR di.role = 'lead')))
        OR (a.kind = 'search' AND a.filters IS NOT NULL AND public.market_deal_match(d, c, a.filters)))
  SELECT coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'items', items)), '[]'::jsonb) INTO out
    FROM (SELECT user_id, jsonb_agg(jsonb_build_object('alert', label, 'kind', kind, 'company', company, 'company_slug', company_slug, 'stage', stage,
            'amount_usd', amount_usd, 'date', date_announced, 'leads', leads, 'source_url', source_url, 'exit', scope = 'exit')
            ORDER BY date_announced DESC NULLS LAST) AS items
            FROM (SELECT DISTINCT ON (user_id, deal_id) * FROM hits ORDER BY user_id, deal_id, alert_id) h GROUP BY user_id) u;
  UPDATE public.data_alerts SET last_sent_at = now() WHERE id IN (SELECT id FROM _due);
  RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.data_alerts_due() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.data_alerts_due() TO service_role;

-- A person's own alerts and searches (the panel lists them).
CREATE OR REPLACE FUNCTION public.market_my_alerts()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('limit', public.market_alert_limit(auth.uid()),
    'rows', coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'value', value, 'label', label, 'filters', filters,
              'frequency', frequency, 'lead_only', lead_only, 'last_sent_at', last_sent_at) ORDER BY created_at DESC)
            FROM public.data_alerts WHERE user_id = auth.uid()), '[]'::jsonb))
$$;
REVOKE ALL ON FUNCTION public.market_my_alerts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.market_my_alerts() TO authenticated;

-- ── 7. Questions for us (concierge) ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.market_questions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  question     text NOT NULL CHECK (length(question) BETWEEN 10 AND 2000),
  why          text CHECK (why IS NULL OR length(why) <= 1000),          -- what decision it is for
  filters      jsonb,                                                   -- the explorer view they were on
  status       text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'answered', 'closed')),
  answer       text CHECK (answer IS NULL OR length(answer) <= 8000),
  answer_link  text CHECK (answer_link IS NULL OR answer_link ~ '^https?://|^/'),
  answered_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  answered_at  timestamptz,
  emailed_at   timestamptz,
  useful       boolean,                                                 -- the asker's verdict
  would_pay    text CHECK (would_pay IS NULL OR would_pay IN ('no', 'maybe', 'yes')),
  feedback     text CHECK (feedback IS NULL OR length(feedback) <= 1000),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS market_questions_user_idx ON public.market_questions (user_id, created_at DESC);
ALTER TABLE public.market_questions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.market_questions FROM anon, authenticated;
GRANT SELECT ON public.market_questions TO authenticated;
GRANT ALL ON public.market_questions TO service_role;
DROP POLICY IF EXISTS "Read own questions" ON public.market_questions;
CREATE POLICY "Read own questions" ON public.market_questions FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.market_question_ask(_question text, _why text DEFAULT NULL, _filters jsonb DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); qid uuid;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in to ask' USING ERRCODE = '42501'; END IF;
  IF length(trim(coalesce(_question, ''))) < 10 THEN RAISE EXCEPTION 'Say a little more about what you want to know' USING ERRCODE = '22023'; END IF;
  IF (SELECT count(*) FROM public.market_questions WHERE user_id = uid AND created_at > now() - interval '1 day') >= 5 THEN
    RAISE EXCEPTION 'Five questions a day; we answer each one by hand' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.market_questions (user_id, question, why, filters)
  VALUES (uid, left(trim(_question), 2000), left(nullif(trim(_why), ''), 1000), CASE WHEN _filters IS NULL THEN NULL ELSE public.market_clean_filters(_filters) END)
  RETURNING id INTO qid;
  RETURN qid;
END $$;

CREATE OR REPLACE FUNCTION public.market_question_feedback(_id uuid, _useful boolean, _would_pay text, _feedback text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _would_pay IS NOT NULL AND _would_pay NOT IN ('no', 'maybe', 'yes') THEN RAISE EXCEPTION 'No, maybe or yes' USING ERRCODE = '22023'; END IF;
  UPDATE public.market_questions SET useful = _useful, would_pay = _would_pay, feedback = left(nullif(trim(_feedback), ''), 1000)
   WHERE id = _id AND user_id = auth.uid() AND status = 'answered';
  IF NOT FOUND THEN RAISE EXCEPTION 'Not found' USING ERRCODE = 'P0002'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.market_question_ask(text, text, jsonb), public.market_question_feedback(uuid, boolean, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.market_question_ask(text, text, jsonb), public.market_question_feedback(uuid, boolean, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_market_questions(_status text DEFAULT 'open', _offset int DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'counts', (SELECT jsonb_build_object('open', count(*) FILTER (WHERE status = 'open'), 'answered', count(*) FILTER (WHERE status = 'answered'),
                 'useful', count(*) FILTER (WHERE useful), 'would_pay_yes', count(*) FILTER (WHERE would_pay = 'yes'),
                 'would_pay_maybe', count(*) FILTER (WHERE would_pay = 'maybe')) FROM public.market_questions),
    'rows', coalesce((SELECT jsonb_agg(x) FROM (
       SELECT q.id, q.question, q.why, q.filters, q.status, q.answer, q.answer_link, q.answered_at, q.useful, q.would_pay, q.feedback, q.created_at,
              coalesce(p.full_name, '') AS name, coalesce((SELECT string_agg(role::text, ', ') FROM public.user_roles r WHERE r.user_id = q.user_id), '') AS roles
         FROM public.market_questions q LEFT JOIN public.profiles p ON p.id = q.user_id
        WHERE coalesce(_status, 'all') = 'all' OR q.status = _status
        ORDER BY q.created_at DESC OFFSET greatest(_offset, 0) LIMIT 20) x), '[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION public.admin_market_answer(_id uuid, _answer text, _link text DEFAULT NULL, _close boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF _close THEN
    UPDATE public.market_questions SET status = 'closed' WHERE id = _id;
    RETURN;
  END IF;
  IF length(trim(coalesce(_answer, ''))) < 10 THEN RAISE EXCEPTION 'Write the answer' USING ERRCODE = '22023'; END IF;
  IF nullif(trim(_link), '') IS NOT NULL AND trim(_link) !~ '^https?://|^/' THEN RAISE EXCEPTION 'A link starts with https:// or /' USING ERRCODE = '22023'; END IF;
  UPDATE public.market_questions SET answer = left(trim(_answer), 8000), answer_link = nullif(trim(_link), ''), status = 'answered',
    answered_by = auth.uid(), answered_at = now(), emailed_at = NULL
   WHERE id = _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Not found' USING ERRCODE = 'P0002'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.admin_market_questions(text, int), public.admin_market_answer(uuid, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_market_questions(text, int), public.admin_market_answer(uuid, text, text, boolean) TO authenticated;

-- Answers not yet emailed (market-alerts sends them and marks them).
CREATE OR REPLACE FUNCTION public.market_answers_due()
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH due AS (
    UPDATE public.market_questions SET emailed_at = now()
     WHERE status = 'answered' AND emailed_at IS NULL AND answered_at < now() - interval '2 minutes'
    RETURNING id, user_id, question, answer, answer_link)
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'user_id', user_id, 'question', question, 'answer', answer, 'link', answer_link)), '[]'::jsonb) FROM due
$$;
REVOKE ALL ON FUNCTION public.market_answers_due() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.market_answers_due() TO service_role;

-- ── Validation numbers (admin): are people using it, coming back, asking, paying ──
CREATE OR REPLACE FUNCTION public.admin_market_validation()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'searches', (SELECT count(*) FROM public.data_alerts WHERE kind = 'search'),
    'searchers', (SELECT count(DISTINCT user_id) FROM public.data_alerts WHERE kind = 'search'),
    'follows', (SELECT count(*) FROM public.data_alerts WHERE kind <> 'search'),
    'exporters_28d', (SELECT count(DISTINCT user_id) FROM public.data_exports WHERE created_at > now() - interval '28 days'),
    'export_rows_28d', (SELECT coalesce(sum(rows), 0) FROM public.data_exports WHERE created_at > now() - interval '28 days'),
    'explorers_7d', (SELECT count(DISTINCT coalesce(user_id::text, session_token)) FROM public.funnel_events
                      WHERE event LIKE 'market_%' AND created_at > now() - interval '7 days'),
    'explorers_28d', (SELECT count(DISTINCT coalesce(user_id::text, session_token)) FROM public.funnel_events
                      WHERE event LIKE 'market_%' AND created_at > now() - interval '28 days'),
    -- came back: used Market in two different weeks of the last 28 days
    'returning_28d', (SELECT count(*) FROM (SELECT user_id FROM public.funnel_events
                       WHERE event LIKE 'market_%' AND user_id IS NOT NULL AND created_at > now() - interval '28 days'
                       GROUP BY user_id HAVING count(DISTINCT date_trunc('week', created_at)) >= 2) x),
    'by_role_28d', coalesce((SELECT jsonb_object_agg(role, n) FROM (
                       SELECT r.role::text AS role, count(DISTINCT f.user_id) n FROM public.funnel_events f JOIN public.user_roles r ON r.user_id = f.user_id
                        WHERE f.event LIKE 'market_%' AND f.created_at > now() - interval '28 days' GROUP BY 1) x), '{}'::jsonb),
    'events_28d', coalesce((SELECT jsonb_object_agg(event, n) FROM (
                       SELECT event, count(*) n FROM public.funnel_events WHERE event LIKE 'market_%' AND created_at > now() - interval '28 days' GROUP BY 1) x), '{}'::jsonb),
    'questions', (SELECT jsonb_build_object('asked', count(*), 'answered', count(*) FILTER (WHERE status = 'answered'),
                    'useful', count(*) FILTER (WHERE useful), 'would_pay_yes', count(*) FILTER (WHERE would_pay = 'yes'),
                    'would_pay_maybe', count(*) FILTER (WHERE would_pay = 'maybe')) FROM public.market_questions),
    'funds_contributing', (SELECT count(DISTINCT investor_id) FROM public.fund_round_submissions),
    'funds_confirming', (SELECT count(DISTINCT di.investor_id) FROM public.deal_investors di WHERE di.confirmed_by_fund),
    'scope', (SELECT jsonb_build_object('startup', count(*) FILTER (WHERE scope = 'startup' AND status = 'published'),
                'exit', count(*) FILTER (WHERE scope = 'exit' AND status = 'published'),
                'out_of_scope', count(*) FILTER (WHERE scope = 'out_of_scope'),
                'unchecked', count(*) FILTER (WHERE scope_checked_at IS NULL AND status = 'published')) FROM public.deals));
END $$;
REVOKE ALL ON FUNCTION public.admin_market_validation() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_market_validation() TO authenticated;

-- ── 8. Public monthly numbers ────────────────────────────────────────────────
-- Published monthly and quarterly reports for anyone, with a link into the explorer.
CREATE OR REPLACE FUNCTION public.market_public_reports(_limit int DEFAULT 12)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('month', month, 'period', period, 'body', body, 'note', note, 'approved_at', approved_at)
           ORDER BY month DESC, period), '[]'::jsonb)
    FROM (SELECT * FROM public.market_reports WHERE status = 'published' ORDER BY month DESC, period LIMIT least(greatest(_limit, 1), 36)) r
$$;
REVOKE ALL ON FUNCTION public.market_public_reports(int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.market_public_reports(int) TO anon, authenticated;

-- Headline numbers for the signed-out page: the last 12 full months, startup rounds and
-- exits apart, and how complete we think we are (recall over the last 90 days of checks).
CREATE OR REPLACE FUNCTION public.market_public_headline()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH b AS (SELECT (date_trunc('month', (now() AT TIME ZONE 'Africa/Nairobi')) - interval '12 months')::date AS f,
                    date_trunc('month', (now() AT TIME ZONE 'Africa/Nairobi'))::date AS t),
  d AS (SELECT d.* FROM public.deals d, b WHERE d.status = 'published' AND d.date_announced >= b.f AND d.date_announced < b.t)
  SELECT jsonb_build_object(
    'from', (SELECT f FROM b), 'to', (SELECT t FROM b),
    'rounds', (SELECT count(*) FROM d WHERE scope = 'startup'),
    'usd', (SELECT coalesce(sum(amount_usd), 0) FROM d WHERE scope = 'startup'),
    'sized', (SELECT count(amount_usd) FROM d WHERE scope = 'startup'),
    'median_seed', (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY amount_usd) FROM d WHERE scope = 'startup' AND public.deal_stage_norm(stage) = 'Seed' AND amount_usd IS NOT NULL),
    'median_series_a', (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY amount_usd) FROM d WHERE scope = 'startup' AND public.deal_stage_norm(stage) = 'Series A' AND amount_usd IS NOT NULL),
    'exits', (SELECT count(*) FROM d WHERE scope = 'exit'),
    'exits_usd', (SELECT coalesce(sum(amount_usd), 0) FROM d WHERE scope = 'exit'),
    'investors', (SELECT count(DISTINCT di.investor_id) FROM d JOIN public.deal_investors di ON di.deal_id = d.id WHERE d.scope = 'startup'),
    'recall', (SELECT jsonb_build_object('checks', count(*), 'found', count(*) FILTER (WHERE found))
                 FROM public.recall_checks WHERE announced_on >= (SELECT f FROM b) - interval '12 months'))
$$;
REVOKE ALL ON FUNCTION public.market_public_headline() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.market_public_headline() TO anon, authenticated;

-- ── Settings an admin can change: the free limits while we test the product ──
CREATE OR REPLACE FUNCTION public.admin_set_setting(_key text, _value jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF _key = 'admin_mfa_required' THEN
    IF jsonb_typeof(_value) <> 'boolean' THEN RAISE EXCEPTION 'On or off' USING ERRCODE = '22023'; END IF;
    IF _value = 'true'::jsonb AND public.current_aal() <> 'aal2' THEN
      RAISE EXCEPTION 'Set up two-step sign-in and sign in with your code first, so you are not locked out' USING ERRCODE = '42501';
    END IF;
  ELSIF _key = 'kes_per_usd' THEN
    IF jsonb_typeof(_value) <> 'number' OR (_value)::text::numeric NOT BETWEEN 50 AND 500 THEN
      RAISE EXCEPTION 'Exchange rate must be between 50 and 500 KES per USD' USING ERRCODE = '22023';
    END IF;
  ELSIF _key = 'gee_free_uses' THEN
    IF jsonb_typeof(_value) <> 'number' OR (_value)::text !~ '^\d+$' OR (_value)::text::int NOT BETWEEN 0 AND 100 THEN
      RAISE EXCEPTION 'Free Gee uses must be a whole number from 0 to 100' USING ERRCODE = '22023';
    END IF;
  ELSIF _key = 'invoice_issuer' THEN
    IF jsonb_typeof(_value) <> 'object' OR jsonb_typeof(_value->'name') <> 'string' OR length(_value->>'name') NOT BETWEEN 2 AND 200
       OR (_value ? 'lines' AND (jsonb_typeof(_value->'lines') <> 'array' OR jsonb_array_length(_value->'lines') > 6)) THEN
      RAISE EXCEPTION 'Issuer needs a name and up to 6 lines' USING ERRCODE = '22023';
    END IF;
  ELSIF _key = 'dna_v4_share' THEN
    IF jsonb_typeof(_value) <> 'number' OR (_value)::text !~ '^\d+$' OR (_value)::text::int NOT BETWEEN 0 AND 100 THEN
      RAISE EXCEPTION 'The Founder DNA v4 share must be a whole number from 0 to 100' USING ERRCODE = '22023';
    END IF;
  ELSIF _key = 'market_free_export_rows' THEN
    IF jsonb_typeof(_value) <> 'number' OR (_value)::text !~ '^\d+$' OR (_value)::text::int > 20000 THEN
      RAISE EXCEPTION 'Free export rows must be a whole number up to 20,000' USING ERRCODE = '22023';
    END IF;
  ELSIF _key = 'market_free_alerts' THEN
    IF jsonb_typeof(_value) <> 'number' OR (_value)::text !~ '^\d+$' OR (_value)::text::int > 100 THEN
      RAISE EXCEPTION 'Free alerts must be a whole number up to 100' USING ERRCODE = '22023';
    END IF;
  ELSE
    RAISE EXCEPTION 'Unknown setting %', _key USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.app_settings (key, value, updated_at, updated_by) VALUES (_key, _value, now(), auth.uid())
  ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now(), updated_by = auth.uid();
  RETURN _value;
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_set_setting(text, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_setting(text, jsonb) TO authenticated;

-- ── 9. Counting startup rounds: analytics, patterns, the report (exits listed apart) ──
CREATE OR REPLACE FUNCTION public.rebuild_investor_analytics()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _v int; _r int; _s int; _c int;
BEGIN
  -- Fund vehicles: a name that is another investor's name plus a fund suffix.
  DELETE FROM public.investor_vehicles;
  INSERT INTO public.investor_vehicles (vehicle_id, investor_id, label)
  SELECT DISTINCT ON (v.id) v.id, f.id, v.name
    FROM public.investors v
    JOIN public.investors f ON f.name_norm = public.graph_norm(public.vehicle_base_name(v.name)) AND f.id <> v.id
   WHERE public.vehicle_base_name(v.name) IS NOT NULL AND public.vehicle_base_name(v.name) <> v.name
     AND length(public.vehicle_base_name(v.name)) >= 3
   ORDER BY v.id, f.created_at;
  GET DIAGNOSTICS _v = ROW_COUNT;

  -- Rounds as the firm sees them (a vehicle counts for its firm).
  CREATE TEMP TABLE _ri ON COMMIT DROP AS
  SELECT DISTINCT ON (d.id, coalesce(vh.investor_id, di.investor_id))
         d.id AS deal_id, d.company_id, d.date_announced, extract(year FROM d.date_announced)::int AS yr,
         public.deal_stage_norm(d.stage) AS stage, d.amount_usd,
         coalesce(vh.investor_id, di.investor_id) AS investor_id, di.role = 'lead' AS led,
         c.sectors, c.hq_country AS company_country, i.hq_country AS investor_country
    FROM public.deals d
    JOIN public.deal_investors di ON di.deal_id = d.id
    JOIN public.companies c ON c.id = d.company_id
    LEFT JOIN public.investor_vehicles vh ON vh.vehicle_id = di.investor_id
    JOIN public.investors i ON i.id = coalesce(vh.investor_id, di.investor_id)
   WHERE d.status = 'published' AND d.scope = 'startup' AND d.date_announced IS NOT NULL
   ORDER BY d.id, coalesce(vh.investor_id, di.investor_id), (di.role = 'lead') DESC;

  DELETE FROM public.investor_relationships;
  INSERT INTO public.investor_relationships (investor_id, other_id, rounds, led_other_joined, other_led_joined, first_on, last_on, sectors, countries, deal_ids)
  WITH pairs AS (
    SELECT a.investor_id AS ai, b.investor_id AS bi, a.deal_id, a.date_announced, a.led AS al, b.led AS bl, a.sectors, a.company_country
      FROM _ri a JOIN _ri b ON b.deal_id = a.deal_id AND b.investor_id <> a.investor_id
  ), sec AS (
    SELECT ai, bi, array_agg(DISTINCT x) AS secs FROM pairs, unnest(pairs.sectors) x GROUP BY ai, bi
  )
  SELECT p.ai, p.bi, count(*), count(*) FILTER (WHERE p.al AND NOT p.bl), count(*) FILTER (WHERE p.bl AND NOT p.al),
         min(p.date_announced), max(p.date_announced), coalesce(sec.secs, '{}'),
         coalesce(array_agg(DISTINCT p.company_country) FILTER (WHERE p.company_country IS NOT NULL), '{}'),
         (array_agg(p.deal_id ORDER BY p.date_announced DESC))[1:10]
    FROM pairs p LEFT JOIN sec ON sec.ai = p.ai AND sec.bi = p.bi
   GROUP BY p.ai, p.bi, sec.secs;
  GET DIAGNOSTICS _r = ROW_COUNT;

  DELETE FROM public.investor_stats;
  INSERT INTO public.investor_stats (investor_id, year, rounds, rounds_led, sized_n, round_median_usd, round_min_usd, round_max_usd,
                                     stages, sectors, countries, local_rounds, foreign_rounds)
  SELECT r.investor_id, r.yr, count(*), count(*) FILTER (WHERE r.led),
         count(r.amount_usd), percentile_cont(0.5) WITHIN GROUP (ORDER BY r.amount_usd), min(r.amount_usd), max(r.amount_usd),
         coalesce((SELECT jsonb_object_agg(k, n) FROM (SELECT x.stage AS k, count(*) n FROM _ri x
                   WHERE x.investor_id = r.investor_id AND x.yr = r.yr AND x.stage IS NOT NULL GROUP BY 1) t), '{}'),
         coalesce((SELECT jsonb_object_agg(k, n) FROM (SELECT s AS k, count(*) n FROM _ri x, unnest(x.sectors) s
                   WHERE x.investor_id = r.investor_id AND x.yr = r.yr GROUP BY 1) t), '{}'),
         coalesce((SELECT jsonb_object_agg(k, n) FROM (SELECT x.company_country AS k, count(*) n FROM _ri x
                   WHERE x.investor_id = r.investor_id AND x.yr = r.yr AND x.company_country IS NOT NULL GROUP BY 1) t), '{}'),
         count(*) FILTER (WHERE r.company_country IS NOT NULL AND r.company_country = r.investor_country),
         count(*) FILTER (WHERE r.company_country IS NOT NULL AND r.investor_country IS NOT NULL AND r.company_country <> r.investor_country)
    FROM _ri r GROUP BY r.investor_id, r.yr;
  GET DIAGNOSTICS _s = ROW_COUNT;

  DELETE FROM public.company_rounds;
  INSERT INTO public.company_rounds (company_id, deal_id, round_no, date_announced, stage, amount_usd, months_since_prev, step_up,
                                     lead_ids, investor_ids, returning_ids)
  WITH r AS (
    SELECT d.company_id, d.id AS deal_id, d.date_announced, public.deal_stage_norm(d.stage) AS stage, d.amount_usd,
           coalesce((SELECT array_agg(DISTINCT x.investor_id) FROM _ri x WHERE x.deal_id = d.id AND x.led), '{}') AS lead_ids,
           coalesce((SELECT array_agg(DISTINCT x.investor_id) FROM _ri x WHERE x.deal_id = d.id), '{}') AS investor_ids,
           row_number() OVER (PARTITION BY d.company_id ORDER BY d.date_announced, d.created_at) AS n
      FROM public.deals d WHERE d.status = 'published' AND d.scope = 'startup' AND d.date_announced IS NOT NULL
  )
  SELECT r.company_id, r.deal_id, r.n, r.date_announced, r.stage, r.amount_usd,
         round((r.date_announced - p.date_announced) / 30.44, 1),
         CASE WHEN r.amount_usd > 0 AND p.amount_usd > 0 THEN round(r.amount_usd / p.amount_usd, 2) END,
         r.lead_ids, r.investor_ids,
         coalesce((SELECT array_agg(DISTINCT i) FROM unnest(r.investor_ids) i
                    WHERE EXISTS (SELECT 1 FROM r e WHERE e.company_id = r.company_id AND e.n < r.n AND i = ANY (e.investor_ids))), '{}')
    FROM r LEFT JOIN r p ON p.company_id = r.company_id AND p.n = r.n - 1;
  GET DIAGNOSTICS _c = ROW_COUNT;

  RETURN jsonb_build_object('vehicles', _v, 'relationships', _r, 'stats', _s, 'company_rounds', _c);
END $$;
CREATE OR REPLACE FUNCTION public.rebuild_market_patterns()
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _n int := 0;
BEGIN
  -- One row per investor per published round (vehicles counted for their firm).
  CREATE TEMP TABLE _r ON COMMIT DROP AS
  SELECT DISTINCT ON (d.id, coalesce(vh.investor_id, di.investor_id))
         d.id AS deal_id, d.company_id, d.date_announced, extract(year FROM d.date_announced)::int AS yr,
         public.deal_stage_norm(d.stage) AS stage, d.instrument, d.amount_usd,
         coalesce(vh.investor_id, di.investor_id) AS investor_id, di.role = 'lead' AS led,
         coalesce(c.sectors, '{}') AS sectors, c.hq_country AS company_country, i.hq_country AS investor_country
    FROM public.deals d
    JOIN public.deal_investors di ON di.deal_id = d.id
    JOIN public.companies c ON c.id = d.company_id
    LEFT JOIN public.investor_vehicles vh ON vh.vehicle_id = di.investor_id
    JOIN public.investors i ON i.id = coalesce(vh.investor_id, di.investor_id)
   WHERE d.status = 'published' AND d.scope = 'startup' AND d.date_announced IS NOT NULL
   ORDER BY d.id, coalesce(vh.investor_id, di.investor_id), (di.role = 'lead') DESC;
  -- One row per published round.
  CREATE TEMP TABLE _d ON COMMIT DROP AS
  SELECT d.id AS deal_id, d.company_id, d.date_announced, extract(year FROM d.date_announced)::int AS yr,
         public.deal_stage_norm(d.stage) AS stage, d.instrument, d.amount_usd, coalesce(c.sectors, '{}') AS sectors, c.hq_country AS country
    FROM public.deals d JOIN public.companies c ON c.id = d.company_id
   WHERE d.status = 'published' AND d.scope = 'startup' AND d.date_announced IS NOT NULL;

  DELETE FROM public.market_patterns;

  INSERT INTO public.market_patterns (key, result)
  SELECT 'lead_follower', jsonb_build_object('rows', coalesce(jsonb_agg(x ORDER BY (x->>'times')::int DESC, x->>'lead'), '[]'::jsonb))
    FROM (SELECT jsonb_build_object('lead', a.name, 'lead_slug', a.slug, 'follower', b.name, 'follower_slug', b.slug,
                 'times', r.led_other_joined, 'last_on', r.last_on) AS x
            FROM public.investor_relationships r JOIN public.investors a ON a.id = r.investor_id JOIN public.investors b ON b.id = r.other_id
           WHERE r.led_other_joined >= 2 ORDER BY r.led_other_joined DESC, r.last_on DESC LIMIT 60) t;

  INSERT INTO public.market_patterns (key, result)
  WITH x AS (SELECT DISTINCT deal_id, investor_id, date_announced FROM _r),
  t AS (
    SELECT a.investor_id AS a, b.investor_id AS b, c.investor_id AS c, count(*) AS n, max(a.date_announced) AS last_on
      FROM x a JOIN x b ON b.deal_id = a.deal_id AND b.investor_id > a.investor_id
               JOIN x c ON c.deal_id = a.deal_id AND c.investor_id > b.investor_id
     GROUP BY 1, 2, 3 HAVING count(*) >= 2 ORDER BY count(*) DESC, max(a.date_announced) DESC LIMIT 30)
  SELECT 'syndicates', jsonb_build_object('rows', coalesce(jsonb_agg(jsonb_build_object(
           'members', (SELECT jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug) ORDER BY i.name) FROM public.investors i WHERE i.id IN (t.a, t.b, t.c)),
           'rounds', t.n, 'last_on', t.last_on) ORDER BY t.n DESC, t.last_on DESC), '[]'::jsonb))
    FROM t;

  INSERT INTO public.market_patterns (key, result)
  WITH first_seed AS (
    SELECT DISTINCT ON (cr.company_id) cr.company_id, cr.date_announced, c.hq_country AS country
      FROM public.company_rounds cr JOIN public.companies c ON c.id = cr.company_id
     WHERE cr.stage IN ('Pre-Seed', 'Seed') ORDER BY cr.company_id, cr.round_no),
  grad AS (
    SELECT f.company_id, f.country, f.date_announced,
           (SELECT min(cr.date_announced) FROM public.company_rounds cr
             WHERE cr.company_id = f.company_id AND cr.date_announced > f.date_announced
               AND cr.stage IN ('Series A', 'Series B', 'Series C', 'Series D+', 'Growth')) AS a_on
      FROM first_seed f WHERE f.date_announced >= '2015-01-01' AND f.date_announced <= current_date - 730)
  SELECT 'graduation', jsonb_build_object(
    'all', (SELECT jsonb_build_object('n', count(*), 'graduated', count(a_on),
              'median_months', round((percentile_cont(0.5) WITHIN GROUP (ORDER BY (a_on - date_announced) / 30.44))::numeric, 1)) FROM grad),
    'rows', coalesce((SELECT jsonb_agg(jsonb_build_object('country', country, 'n', n, 'graduated', g, 'median_months', m) ORDER BY n DESC)
      FROM (SELECT country, count(*) n, count(a_on) g,
                   round((percentile_cont(0.5) WITHIN GROUP (ORDER BY (a_on - date_announced) / 30.44))::numeric, 1) m
              FROM grad WHERE country IS NOT NULL GROUP BY country) y), '[]'::jsonb));

  INSERT INTO public.market_patterns (key, result)
  WITH l AS (
    SELECT r.company_country AS country, s AS sector, r.stage, r.investor_id, count(*) AS n
      FROM _r r, unnest(r.sectors) s
     WHERE r.led AND r.stage IN ('Seed', 'Series A') AND r.company_country IS NOT NULL AND r.date_announced >= current_date - 1826
     GROUP BY 1, 2, 3, 4),
  cell AS (
    SELECT r.company_country AS country, s AS sector, r.stage, count(DISTINCT r.deal_id) AS rounds
      FROM _r r, unnest(r.sectors) s
     WHERE r.led AND r.stage IN ('Seed', 'Series A') AND r.company_country IS NOT NULL AND r.date_announced >= current_date - 1826
     GROUP BY 1, 2, 3 HAVING count(DISTINCT r.deal_id) >= 3)
  SELECT 'lead_market', jsonb_build_object('since', current_date - 1826, 'rows', coalesce(jsonb_agg(jsonb_build_object(
           'country', cell.country, 'sector', cell.sector, 'stage', cell.stage, 'rounds', cell.rounds,
           'leads', (SELECT jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug, 'rounds', l.n) ORDER BY l.n DESC, i.name)
                       FROM (SELECT * FROM l WHERE l.country = cell.country AND l.sector = cell.sector AND l.stage = cell.stage ORDER BY l.n DESC LIMIT 5) l
                       JOIN public.investors i ON i.id = l.investor_id))
           ORDER BY cell.rounds DESC), '[]'::jsonb))
    FROM cell;

  INSERT INTO public.market_patterns (key, result)
  WITH x AS (
    SELECT DISTINCT ON (deal_id) deal_id, company_country AS country, yr,
           bool_or(company_country = investor_country) OVER (PARTITION BY deal_id) AS local_lead
      FROM _r WHERE led AND company_country IS NOT NULL AND investor_country IS NOT NULL)
  SELECT 'local_foreign', jsonb_build_object('rows', coalesce(jsonb_agg(jsonb_build_object('country', country, 'year', yr, 'local', lo, 'foreign', fo) ORDER BY country, yr), '[]'::jsonb))
    FROM (SELECT country, yr, count(*) FILTER (WHERE local_lead) lo, count(*) FILTER (WHERE NOT local_lead) fo FROM x GROUP BY 1, 2) y;

  INSERT INTO public.market_patterns (key, result)
  WITH a AS (
    SELECT investor_id,
           count(DISTINCT deal_id) FILTER (WHERE date_announced > current_date - 90) AS r90,
           count(DISTINCT deal_id) FILTER (WHERE date_announced <= current_date - 90 AND date_announced > current_date - 455) AS r_prev,
           min(date_announced) AS first_on
      FROM _r GROUP BY investor_id)
  SELECT 'momentum', jsonb_build_object(
    'speeding_up', coalesce((SELECT jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug, 'r90', a.r90, 'quarterly_before', round(a.r_prev / 4.0, 1)) ORDER BY a.r90 DESC)
       FROM a JOIN public.investors i ON i.id = a.investor_id WHERE a.r90 >= 2 AND a.r90 > 1.5 * (a.r_prev / 4.0) AND a.first_on <= current_date - 90 LIMIT 20), '[]'::jsonb),
    'going_quiet', coalesce((SELECT jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug, 'quarterly_before', round(a.r_prev / 4.0, 1)) ORDER BY a.r_prev DESC)
       FROM a JOIN public.investors i ON i.id = a.investor_id WHERE a.r90 = 0 AND a.r_prev >= 4 LIMIT 20), '[]'::jsonb),
    'new_names', coalesce((SELECT jsonb_agg(jsonb_build_object('name', i.name, 'slug', i.slug, 'r90', a.r90, 'first_on', a.first_on) ORDER BY a.first_on DESC)
       FROM a JOIN public.investors i ON i.id = a.investor_id WHERE a.first_on > current_date - 90 LIMIT 30), '[]'::jsonb));

  INSERT INTO public.market_patterns (key, result)
  SELECT 'fund_cycle', jsonb_build_object('rows', coalesce(jsonb_agg(x ORDER BY x->>'announced_on' DESC), '[]'::jsonb))
    FROM (SELECT jsonb_build_object('name', i.name, 'slug', i.slug, 'fund', f.title, 'amount_usd', f.amount_usd, 'announced_on', f.announced_on, 'url', f.url,
                 'rounds_since', (SELECT count(DISTINCT r.deal_id) FROM _r r WHERE r.investor_id = coalesce(vh.investor_id, f.investor_id) AND r.date_announced >= f.announced_on)) AS x
            FROM public.fund_news f JOIN public.investors i ON i.id = f.investor_id
            LEFT JOIN public.investor_vehicles vh ON vh.vehicle_id = f.investor_id
           WHERE f.announced_on >= current_date - 1095 ORDER BY f.announced_on DESC LIMIT 60) t;

  INSERT INTO public.market_patterns (key, result)
  SELECT 'round_sizes', jsonb_build_object('rows', coalesce(jsonb_agg(jsonb_build_object('stage', stage, 'year', yr, 'rounds', n, 'sized', s,
           'p25', p25, 'median', med, 'p75', p75) ORDER BY stage, yr), '[]'::jsonb))
    FROM (SELECT stage, yr, count(*) n, count(amount_usd) s,
                 percentile_cont(0.25) WITHIN GROUP (ORDER BY amount_usd) p25, percentile_cont(0.5) WITHIN GROUP (ORDER BY amount_usd) med,
                 percentile_cont(0.75) WITHIN GROUP (ORDER BY amount_usd) p75
            FROM _d WHERE stage IS NOT NULL GROUP BY 1, 2) y;

  INSERT INTO public.market_patterns (key, result)
  WITH pairs AS (
    SELECT cr.company_id, cr.months_since_prev AS m, c.hq_country AS country, coalesce(c.sectors, '{}') AS sectors
      FROM public.company_rounds cr JOIN public.company_rounds p ON p.company_id = cr.company_id AND p.round_no = cr.round_no - 1
      JOIN public.companies c ON c.id = cr.company_id
     WHERE cr.stage = 'Series A' AND p.stage IN ('Pre-Seed', 'Seed') AND cr.months_since_prev IS NOT NULL)
  SELECT 'time_between', jsonb_build_object(
    'all', (SELECT jsonb_build_object('n', count(*), 'median_months', round((percentile_cont(0.5) WITHIN GROUP (ORDER BY m))::numeric, 1)) FROM pairs),
    'by_sector', coalesce((SELECT jsonb_agg(jsonb_build_object('sector', s, 'n', n, 'median_months', med) ORDER BY n DESC)
       FROM (SELECT s, count(*) n, round((percentile_cont(0.5) WITHIN GROUP (ORDER BY m))::numeric, 1) med FROM pairs, unnest(sectors) s GROUP BY s) y), '[]'::jsonb),
    'by_country', coalesce((SELECT jsonb_agg(jsonb_build_object('country', country, 'n', n, 'median_months', med) ORDER BY n DESC)
       FROM (SELECT country, count(*) n, round((percentile_cont(0.5) WITHIN GROUP (ORDER BY m))::numeric, 1) med FROM pairs WHERE country IS NOT NULL GROUP BY country) y), '[]'::jsonb));

  INSERT INTO public.market_patterns (key, result)
  SELECT 'instruments', jsonb_build_object('rows', coalesce(jsonb_agg(jsonb_build_object('year', yr, 'rounds', n, 'debt', debt, 'grant', grant_n, 'equity', eq, 'unknown', unk) ORDER BY yr), '[]'::jsonb))
    FROM (SELECT yr, count(*) n, count(*) FILTER (WHERE instrument IN ('Venture debt', 'Bond', 'Securitisation', 'Commercial paper')) debt,
                 count(*) FILTER (WHERE instrument = 'Grant') grant_n, count(*) FILTER (WHERE instrument IN ('Equity', 'SAFE', 'Convertible note')) eq,
                 count(*) FILTER (WHERE instrument IS NULL) unk
            FROM _d GROUP BY yr) y;

  -- Our founders raising (anonymous totals; a sector shows only with ≥ 5 founders) next to
  -- investors who joined a round in that sector in the last 12 months.
  INSERT INTO public.market_patterns (key, result)
  WITH demand AS (
    SELECT lower(trim(fp.sector)) AS sector, min(trim(fp.sector)) AS label, count(*) AS founders
      FROM public.founder_profiles fp WHERE nullif(trim(fp.sector), '') IS NOT NULL GROUP BY 1 HAVING count(*) >= 5),
  supply AS (
    SELECT lower(s) AS sector, count(DISTINCT investor_id) AS investors, count(DISTINCT deal_id) AS rounds
      FROM _r, unnest(sectors) s WHERE date_announced > current_date - 365 GROUP BY 1)
  SELECT 'demand_supply', jsonb_build_object('rows', coalesce(jsonb_agg(jsonb_build_object('sector', d.label, 'founders', d.founders,
           'investors', coalesce(s.investors, 0), 'rounds', coalesce(s.rounds, 0)) ORDER BY d.founders DESC), '[]'::jsonb))
    FROM demand d LEFT JOIN supply s ON s.sector = d.sector;

  -- Monthly snapshots: months over for 30+ days, from December 2026, written once.
  INSERT INTO public.market_snapshots (month, country, sector, stage, rounds, sized, usd)
  SELECT date_trunc('month', d.date_announced)::date, coalesce(d.country, '??'), coalesce(s, 'Unknown'), coalesce(d.stage, 'Not stated'),
         count(*), count(d.amount_usd), coalesce(sum(d.amount_usd), 0)
    FROM _d d LEFT JOIN LATERAL unnest(CASE WHEN cardinality(d.sectors) = 0 THEN ARRAY[NULL::text] ELSE d.sectors END) s ON true
   WHERE d.date_announced >= '2026-12-01' AND date_trunc('month', d.date_announced) < date_trunc('month', current_date - 30)
     AND NOT EXISTS (SELECT 1 FROM public.market_snapshots m WHERE m.month = date_trunc('month', d.date_announced)::date)
   GROUP BY 1, 2, 3, 4;

  SELECT count(*) INTO _n FROM public.market_patterns;
  RETURN _n;
END $$;
CREATE OR REPLACE FUNCTION public.market_report_body(_from date, _to date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH d AS (
    SELECT d.id, d.amount_usd, public.deal_stage_norm(d.stage) AS stage, c.hq_country AS country, coalesce(c.sectors, '{}') AS sectors, c.name AS company, c.slug
      FROM public.deals d JOIN public.companies c ON c.id = d.company_id
     WHERE d.status = 'published' AND d.scope = 'startup' AND d.date_announced >= _from AND d.date_announced < _to),
  ex AS (
    SELECT d.amount_usd, c.name AS company, c.slug FROM public.deals d JOIN public.companies c ON c.id = d.company_id
     WHERE d.status = 'published' AND d.scope = 'exit' AND d.date_announced >= _from AND d.date_announced < _to),
  prev AS (SELECT count(*) n, sum(amount_usd) usd FROM public.deals WHERE status = 'published' AND scope = 'startup' AND date_announced >= _from - (_to - _from) AND date_announced < _from),
  ly AS (SELECT count(*) n, sum(amount_usd) usd FROM public.deals WHERE status = 'published' AND scope = 'startup'
          AND date_announced >= (_from - interval '1 year')::date AND date_announced < (_to - interval '1 year')::date)
  SELECT jsonb_build_object(
    'month', _from, 'to', _to, 'counts', 'startup rounds; exits listed apart',
    'exits', (SELECT jsonb_build_object('count', count(*), 'usd', coalesce(sum(amount_usd), 0),
               'list', coalesce(jsonb_agg(jsonb_build_object('company', company, 'slug', slug, 'usd', amount_usd) ORDER BY amount_usd DESC NULLS LAST), '[]'::jsonb)) FROM ex),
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
CREATE OR REPLACE FUNCTION public.deal_radar_ingest(_url text, _source text, _p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  _co uuid; _deal uuid; _inv uuid; x jsonb; pp jsonb;
  _date date := CASE WHEN (_p->>'date') ~ '^\d{4}-\d{2}-\d{2}$' THEN (_p->>'date')::date ELSE current_date END;
  _prec text := CASE WHEN _p->>'date_precision' IN ('month', 'quarter', 'year') THEN _p->>'date_precision' ELSE 'day' END;
  _from date; _to date;
  _cname text := nullif(trim(_p->'company'->>'name'), '');
  _country text := nullif(upper(_p->'company'->>'country'), '');
  _sector text := nullif(trim(_p->'company'->>'sector'), '');
  _ext text := CASE WHEN _p->>'extractor' = 'v2' THEN 'v2' ELSE 'v1' END;
  _cur text := nullif(upper(_p->>'currency'), '');
  _orig numeric := nullif(_p->>'amount_original', '')::numeric;
  _usd numeric := nullif(_p->>'amount_usd', '')::numeric;
  _stage text := public.deal_stage_norm(coalesce(nullif(_p->>'stage', ''), _p->>'round'));
  _instr text := public.deal_instrument_norm(_p->>'instrument');
  _role text; _shared boolean; _roles jsonb := '[]'::jsonb;
  _old record; _new boolean := false;
  _ids uuid[] := '{}'; _norms text[] := '{}'; _people int := 0; _fnorm text; _match uuid; i int;
BEGIN
  IF _usd IS NULL AND _orig IS NOT NULL THEN _usd := public.fx_to_usd(_orig, _cur, _date); END IF;
  IF _prec = 'year' THEN _from := date_trunc('year', _date)::date; _to := (date_trunc('year', _date) + interval '1 year - 1 day')::date;
  ELSE _from := _date - 45; _to := _date + 45; END IF;

  IF _p->>'kind' = 'deal' AND _cname IS NOT NULL AND jsonb_array_length(coalesce(_p->'investors', '[]'::jsonb)) > 0 THEN
    _co := public.graph_upsert_node('company', _cname, nullif(_p->'company'->>'website', ''), NULL, NULL, 'deal_radar');
    IF _co IS NOT NULL THEN
      UPDATE public.companies SET
        hq_country = coalesce(hq_country, _country),
        sectors = CASE WHEN cardinality(coalesce(sectors, '{}')) = 0 AND _sector IS NOT NULL THEN ARRAY[_sector] ELSE sectors END
       WHERE id = _co;
      SELECT id INTO _deal FROM public.deals WHERE source_url = _url LIMIT 1;
      IF _deal IS NULL THEN
        SELECT deal_id INTO _deal FROM public.deal_sources WHERE url = _url LIMIT 1;
      END IF;
      IF _deal IS NULL THEN
        SELECT id INTO _deal FROM public.deals WHERE company_id = _co
           AND (date_announced BETWEEN _from AND _to
                OR (date_precision = 'year' AND extract(year FROM date_announced) = extract(year FROM _date)))
         ORDER BY abs(date_announced - _date) LIMIT 1;
      END IF;
      IF _deal IS NULL THEN
        INSERT INTO public.deals (company_id, round_label, stage, instrument, amount_usd, amount_original, date_announced, date_precision,
                                  source_url, source_name, status, data_source, dedupe_key, investor_names, currency)
        VALUES (_co, nullif(_p->>'round', ''), _stage, _instr, _usd, _orig, _date, _prec,
                _url, _source, 'published', 'deal_radar',
                'radar:' || public.company_key(_cname) || ':' || to_char(_date, CASE WHEN _prec = 'year' THEN 'YYYY' ELSE 'YYYY-MM' END) || ':' || coalesce(lower(_p->>'round'), ''),
                (SELECT coalesce(jsonb_agg(v->>'name'), '[]'::jsonb) FROM jsonb_array_elements(_p->'investors') v),
                CASE WHEN _orig IS NOT NULL THEN _cur ELSE 'USD' END)
        ON CONFLICT (dedupe_key) DO UPDATE SET updated_at = now()
        RETURNING id, (xmax = 0) INTO _deal, _new;
      END IF;
      -- A new round takes the scope the article reader gave it (out of scope: rejected).
      IF _new AND _p->>'scope' IN ('startup', 'exit', 'out_of_scope') THEN
        PERFORM public.deal_set_scope(_deal, _p->>'scope', 'extractor', nullif(_p->>'scope_reason', ''));
      ELSIF _new AND public.deal_scope_rule(_stage, _p->>'round', _country) IS NOT NULL THEN
        PERFORM public.deal_set_scope(_deal, public.deal_scope_rule(_stage, _p->>'round', _country), 'rule', 'From the round''s own fields');
      END IF;
      IF NOT _new THEN
        SELECT * INTO _old FROM public.deals WHERE id = _deal;
        -- Two articles disagree on the amount by more than 10%: a person settles it.
        IF _usd IS NOT NULL AND _old.amount_usd IS NOT NULL AND _old.source_url IS DISTINCT FROM _url
           AND abs(_usd - _old.amount_usd) > 0.1 * greatest(_usd, _old.amount_usd) THEN
          INSERT INTO public.deal_review (deal_id, field, current_value, other_value, other_source, reason)
          VALUES (_deal, 'amount_usd', _old.amount_usd::text, _usd::text, _url, 'Two articles give different amounts')
          ON CONFLICT (deal_id, field, other_source) DO NOTHING;
        END IF;
        IF _stage IS NOT NULL AND _old.stage IS NOT NULL AND _stage <> _old.stage AND _old.source_url IS DISTINCT FROM _url THEN
          INSERT INTO public.deal_review (deal_id, field, current_value, other_value, other_source, reason)
          VALUES (_deal, 'round', _old.stage, _stage, _url, 'Two articles name different rounds')
          ON CONFLICT (deal_id, field, other_source) DO NOTHING;
        END IF;
        UPDATE public.deals SET
          amount_usd = coalesce(amount_usd, _usd),
          amount_original = coalesce(amount_original, _orig),
          currency = CASE WHEN amount_original IS NULL AND _orig IS NOT NULL THEN _cur ELSE currency END,
          round_label = coalesce(round_label, nullif(_p->>'round', '')),
          stage = coalesce(stage, _stage),
          instrument = coalesce(instrument, _instr),
          date_announced = CASE WHEN date_precision = 'year' AND _prec = 'day' THEN _date ELSE date_announced END,
          date_precision = CASE WHEN date_precision = 'year' AND _prec = 'day' THEN 'day' ELSE date_precision END,
          corroborating_url = CASE WHEN source_url <> _url THEN coalesce(corroborating_url, _url) ELSE corroborating_url END,
          updated_at = now()
         WHERE id = _deal;
      END IF;

      FOR x IN SELECT * FROM jsonb_array_elements(_p->'investors') LOOP
        _inv := public.graph_upsert_node('investor', x->>'name', NULL, NULL, NULL, 'deal_radar');
        CONTINUE WHEN _inv IS NULL;
        _ids := _ids || _inv;
        _norms := _norms || public.graph_norm(x->>'name');
        _role := CASE
          WHEN x->>'role' IN ('lead', 'co_lead') THEN 'lead'
          WHEN x->>'role' IN ('participant', 'follow_on', 'debt_provider', 'grant_maker') THEN x->>'role'
          WHEN (x->>'lead')::boolean THEN 'lead' ELSE 'participant' END;
        _shared := coalesce(x->>'role' = 'co_lead', false);
        _roles := _roles || jsonb_build_object('name', x->>'name', 'role', coalesce(nullif(x->>'role', ''), _role));
        INSERT INTO public.deal_investors (deal_id, investor_id, role, shared_lead, quote, source_url)
          VALUES (_deal, _inv, _role, _shared, left(nullif(x->>'quote', ''), 400), _url)
          ON CONFLICT (deal_id, investor_id) DO UPDATE SET
            role = CASE WHEN public.deal_role_rank(excluded.role) > public.deal_role_rank(deal_investors.role) THEN excluded.role ELSE deal_investors.role END,
            shared_lead = CASE WHEN public.deal_role_rank(excluded.role) > public.deal_role_rank(deal_investors.role) THEN excluded.shared_lead ELSE deal_investors.shared_lead END,
            quote = coalesce(deal_investors.quote, excluded.quote),
            source_url = coalesce(deal_investors.source_url, excluded.source_url);
        INSERT INTO public.investor_portfolio (investor_id, company_id, source_url, source_name, evidence, first_seen, last_seen)
          VALUES (_inv, _co, _url, _source, 'press', now(), now())
          ON CONFLICT (investor_id, company_id) DO UPDATE SET last_seen = now();
      END LOOP;

      -- This article as a source, with what it said.
      INSERT INTO public.deal_sources (deal_id, url, site, published_on, extractor, roles)
        VALUES (_deal, _url, _source, _date, _ext, _roles)
        ON CONFLICT (deal_id, url) DO UPDATE SET extractor = excluded.extractor, roles = excluded.roles,
          site = coalesce(deal_sources.site, excluded.site);
      INSERT INTO public.deal_facts (deal_id, field, value, quote, source_url, extractor)
      SELECT _deal, f.field, f.value, left(f.quote, 400), _url, _ext
        FROM (VALUES
          ('amount_usd', _usd::text, _p->'evidence'->>'amount'),
          ('amount_original', CASE WHEN _orig IS NOT NULL THEN _orig::text || ' ' || coalesce(_cur, '') END, _p->'evidence'->>'amount'),
          ('round', _stage, _p->'evidence'->>'round'),
          ('date', CASE WHEN _p->>'date' ~ '^\d{4}-\d{2}-\d{2}$' THEN _p->>'date' END, _p->'evidence'->>'date'),
          ('instrument', _instr, _p->'evidence'->>'instrument')
        ) AS f(field, value, quote)
       WHERE f.value IS NOT NULL
      ON CONFLICT (deal_id, field, source_url) DO UPDATE SET value = excluded.value, quote = coalesce(excluded.quote, deal_facts.quote),
        extractor = excluded.extractor;
    END IF;
  END IF;

  FOR pp IN SELECT * FROM jsonb_array_elements(coalesce(_p->'people', '[]'::jsonb)) LOOP
    _fnorm := public.graph_norm(pp->>'firm');
    _match := NULL;
    FOR i IN 1 .. coalesce(array_length(_ids, 1), 0) LOOP
      IF _norms[i] = _fnorm OR _norms[i] LIKE _fnorm || ' %' OR _fnorm LIKE _norms[i] || ' %' THEN _match := _ids[i]; EXIT; END IF;
    END LOOP;
    IF _match IS NULL AND _p->'new_fund' IS NOT NULL AND public.graph_norm(_p->'new_fund'->>'firm') = _fnorm THEN
      _match := public.graph_upsert_node('investor', _p->'new_fund'->>'firm', NULL, NULL, NULL, 'deal_radar');
    END IF;
    CONTINUE WHEN _match IS NULL;
    IF public.investor_team_add(_match, pp->>'name', pp->>'title', NULL, NULL,
         jsonb_strip_nulls(jsonb_build_object('kind', 'deal_quote', 'url', _url, 'quote', left(pp->>'quote', 400), 'date', _date, 'company', _cname)),
         CASE WHEN _sector IS NULL THEN '{}'::text[] ELSE ARRAY[_sector] END,
         CASE WHEN _country IS NULL THEN '{}'::text[] ELSE ARRAY[_country] END) IS NOT NULL THEN
      _people := _people + 1;
    END IF;
  END LOOP;

  IF _p->'new_fund' IS NOT NULL AND nullif(trim(_p->'new_fund'->>'firm'), '') IS NOT NULL THEN
    _inv := public.graph_upsert_node('investor', _p->'new_fund'->>'firm', NULL, NULL, NULL, 'deal_radar');
    IF _inv IS NOT NULL THEN
      INSERT INTO public.fund_news (investor_id, title, amount_usd, url, announced_on)
        VALUES (_inv, coalesce(nullif(_p->'new_fund'->>'name', ''), 'New fund'), nullif(_p->'new_fund'->>'amount_usd', '')::numeric, _url, _date)
        ON CONFLICT (investor_id, url) DO NOTHING;
    END IF;
  END IF;

  RETURN jsonb_build_object('deal_id', _deal, 'investors', coalesce(array_length(_ids, 1), 0), 'people', _people);
END $$;
REVOKE ALL ON FUNCTION public.deal_radar_ingest(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deal_radar_ingest(text, text, jsonb) TO service_role;

-- Look for duplicates now (the nightly run rebuilds analytics and patterns without out-of-scope rounds).
SELECT public.deal_duplicates_scan();

-- ── 10. Schedules ────────────────────────────────────────────────────────────
DO $outer$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     OR to_regclass('vault.decrypted_secrets') IS NULL THEN
    RAISE NOTICE 'market explorer schedules skipped: pg_cron/pg_net/vault not available';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'investor-analytics-nightly') THEN PERFORM cron.unschedule('investor-analytics-nightly'); END IF;
  PERFORM cron.schedule('investor-analytics-nightly', '41 1 * * *',
    $job$SELECT public.deal_duplicates_scan(); SELECT public.deal_country_scan(); SELECT public.recall_match(); SELECT public.rebuild_investor_analytics(); SELECT public.rebuild_market_patterns(); SELECT public.give_to_get_grant();$job$);
  -- The model checks the scope of rounds not yet checked (15 a run), and reads queued
  -- articles (recall misses, links an admin added).
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'deal-radar-scope') THEN PERFORM cron.unschedule('deal-radar-scope'); END IF;
  PERFORM cron.schedule('deal-radar-scope', '13,43 * * * *', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/deal-radar',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'eu-west-1',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
      body := '{"action":"scope","limit":15}'::jsonb,
      timeout_milliseconds := 150000);
  $job$);
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'deal-radar-queue') THEN PERFORM cron.unschedule('deal-radar-queue'); END IF;
  PERFORM cron.schedule('deal-radar-queue', '37 * * * *', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/deal-radar',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'eu-west-1',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
      body := '{"action":"queue","limit":15}'::jsonb,
      timeout_milliseconds := 150000);
  $job$);
  -- Answers to people's questions go out within the hour (the alerts stay daily).
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'market-answers') THEN PERFORM cron.unschedule('market-answers'); END IF;
  PERFORM cron.schedule('market-answers', '47 * * * *', $job$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/market-alerts',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-region', 'eu-west-1',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
      body := '{"only":"answers"}'::jsonb,
      timeout_milliseconds := 60000);
  $job$);
END
$outer$;

-- ── 10. Free while we test: the plan panel shows the free limits ───────────────
-- data_plan() without a plan said 2 alerts and no export; it now gives the free limits
-- (market_free_alerts, market_free_export_rows), and a plan raises them.
CREATE OR REPLACE FUNCTION public.data_plan()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); p record; used int; free_rows int := public.market_setting_int('market_free_export_rows', 1000);
BEGIN
  IF uid IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO p FROM public.data_plan_pass(uid);
  IF p.pass_id IS NULL THEN
    SELECT COALESCE(sum(rows), 0) INTO used FROM public.data_exports WHERE owner_id = uid AND created_at >= public.nairobi_month_start();
    RETURN jsonb_build_object('plan', NULL, 'export_limit', free_rows, 'export_used', used, 'alerts_limit', public.market_alert_limit(uid),
      'seats', 0, 'api', false, 'free', true, 'alerts_used', (SELECT count(*) FROM public.data_alerts WHERE user_id = uid));
  END IF;
  SELECT COALESCE(sum(rows), 0) INTO used FROM public.data_exports WHERE owner_id = p.owner_id AND created_at >= public.nairobi_month_start();
  RETURN jsonb_build_object(
    'plan', (SELECT name FROM public.billing_products WHERE id = p.product_id), 'product_id', p.product_id, 'ends_at', p.ends_at,
    'is_owner', p.owner_id = uid, 'export_limit', greatest(COALESCE((p.allowances->>'data_export')::int, 0), free_rows), 'export_used', used,
    'alerts_limit', public.market_alert_limit(uid), 'alerts_used', (SELECT count(*) FROM public.data_alerts WHERE user_id = uid),
    'seats', COALESCE((p.allowances->>'data_seats')::int, 1), 'api', COALESCE((p.allowances->>'data_api')::int, 0) > 0,
    'seat_emails', CASE WHEN p.owner_id = uid THEN (SELECT coalesce(jsonb_agg(email ORDER BY created_at), '[]'::jsonb) FROM public.data_seats WHERE owner_id = uid) END);
END $$;
