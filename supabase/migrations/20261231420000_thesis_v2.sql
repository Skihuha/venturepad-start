-- ── Thesis v2: precise stages, business model, instrument, impact, strategic words, investor kind ──
-- Investors said the thesis was too coarse ("Series A+" ran from Series A to growth; no B2B or
-- B2C; no equity against debt) and that angels, DFIs, corporates and accelerators need
-- different things. The thesis now also holds (investor_profiles):
--   thesis_stages      pre_seed, seed, series_a, series_b, series_c_plus, growth (replaces the
--                      four sign-up stages when set)
--   target_business_models  b2b, b2c, b2b2c, marketplace, b2g (column already there, unused)
--   thesis_instruments equity, convertible, debt, grant
--   thesis_impact      climate, financial_inclusion, health_access, food_security,
--                      education_access, jobs, gender, women_led
--   thesis_keywords    up to 10 words a corporate (or anyone) cares about: "payments", "cold chain"
--   invests_via_funds  also invests as an LP in funds (DFIs, family offices): fund closes matter
--   investor_type      adds Corporate and Impact fund to VC, Angel, DFI, Family Office, Accelerator
-- thesis_terms_of(user) reads all of it; thesis_fit uses it:
--   filters  sector, place, stage (precise), business model when the company's is known,
--            instrument when the round's is known (debt and grant rounds pass the stage filter
--            when the investor does debt or grants)
--   reasons  + business model, instrument, impact and woman-led (from the company profile, as
--            the source says), strategic words found in what the company does, and for angels
--            the angels already in the round instead of a meaningless cheque share
--   "no lead named" is now "the article names no lead" (most often the article just doesn't say).
-- investor_fits adds, by kind: angels and accelerators get small and early rounds (≤ $1M,
-- Pre-Seed, grants) and companies founded recently; DFIs get fund closes (fund_news), and the
-- rounds DFIs were in with the private investors next to them; corporates get "Companies that
-- match your words" across three years, not only 30 days.

ALTER TABLE public.investor_profiles
  ADD COLUMN IF NOT EXISTS thesis_stages jsonb,
  ADD COLUMN IF NOT EXISTS thesis_instruments jsonb,
  ADD COLUMN IF NOT EXISTS thesis_impact jsonb,
  ADD COLUMN IF NOT EXISTS thesis_keywords jsonb,
  ADD COLUMN IF NOT EXISTS invests_via_funds boolean;

-- ── Saving the thesis (only known words are kept) ────────────────────────────
CREATE OR REPLACE FUNCTION public.thesis_words(_p jsonb, _allowed text[], _max int DEFAULT 20)
RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN jsonb_typeof(_p) = 'array' THEN
    coalesce((SELECT jsonb_agg(v ORDER BY v) FROM (SELECT DISTINCT lower(trim(v)) AS v FROM jsonb_array_elements_text(_p) v
              WHERE (_allowed IS NULL AND length(trim(v)) BETWEEN 2 AND 40) OR lower(trim(v)) = ANY (_allowed) LIMIT _max) x), '[]'::jsonb) END
$$;

CREATE OR REPLACE FUNCTION public.update_my_investor_profile(p jsonb)
RETURNS public.investor_profiles LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid();
  row public.investor_profiles;
  lo double precision;
  hi double precision;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '28000'; END IF;
  IF NOT (public.has_role(uid, 'investor') OR public.has_role(uid, 'admin')) THEN
    RAISE EXCEPTION 'Only investor accounts have an investor profile' USING ERRCODE = '42501';
  END IF;
  lo := NULLIF(p->>'check_size_min_usd', '')::double precision;
  hi := NULLIF(p->>'check_size_max_usd', '')::double precision;
  IF lo < 0 OR hi < 0 OR (lo IS NOT NULL AND hi IS NOT NULL AND lo > hi) THEN
    RAISE EXCEPTION 'Cheque size: minimum must be ≤ maximum and not negative' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.investor_profiles (user_id, full_name, verified, created_at)
  SELECT uid,
         left(coalesce(NULLIF(trim(p->>'full_name'), ''), u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', split_part(u.email, '@', 1), 'Investor'), 200),
         false, now()
  FROM auth.users u WHERE u.id = uid
  ON CONFLICT (user_id) DO NOTHING;

  UPDATE public.investor_profiles SET
    full_name   = CASE WHEN NULLIF(trim(p->>'full_name'), '') IS NOT NULL THEN left(trim(p->>'full_name'), 200) ELSE full_name END,
    firm_name   = CASE WHEN p ? 'firm_name'    THEN left(NULLIF(trim(p->>'firm_name'), ''), 200)    ELSE firm_name END,
    title       = CASE WHEN p ? 'title'        THEN left(NULLIF(trim(p->>'title'), ''), 120)        ELSE title END,
    investor_type = CASE WHEN p ? 'investor_type' THEN left(NULLIF(trim(p->>'investor_type'), ''), 60) ELSE investor_type END,
    linkedin_url = CASE WHEN p ? 'linkedin_url' THEN left(NULLIF(trim(p->>'linkedin_url'), ''), 300) ELSE linkedin_url END,
    website     = CASE WHEN p ? 'website'      THEN left(NULLIF(trim(p->>'website'), ''), 300)      ELSE website END,
    check_size_min_usd = CASE WHEN p ? 'check_size_min_usd' THEN lo ELSE check_size_min_usd END,
    check_size_max_usd = CASE WHEN p ? 'check_size_max_usd' THEN hi ELSE check_size_max_usd END,
    target_sectors = CASE WHEN jsonb_typeof(p->'target_sectors') = 'array'
      THEN (SELECT to_jsonb(coalesce(array_agg(DISTINCT left(trim(v), 60)), '{}')) FROM jsonb_array_elements_text(p->'target_sectors') v WHERE trim(v) <> '')
      ELSE target_sectors END,
    target_stages = CASE WHEN jsonb_typeof(p->'target_stages') = 'array'
      THEN (SELECT to_jsonb(coalesce(array_agg(DISTINCT left(trim(v), 60)), '{}')) FROM jsonb_array_elements_text(p->'target_stages') v WHERE trim(v) <> '')
      ELSE target_stages END,
    target_geographies = CASE WHEN jsonb_typeof(p->'target_geographies') = 'array'
      THEN (SELECT to_jsonb(coalesce(array_agg(DISTINCT left(trim(v), 60)), '{}')) FROM jsonb_array_elements_text(p->'target_geographies') v WHERE trim(v) <> '')
      ELSE target_geographies END,
    target_business_models = CASE WHEN jsonb_typeof(p->'target_business_models') = 'array'
      THEN public.thesis_words(p->'target_business_models', ARRAY['b2b', 'b2c', 'b2b2c', 'marketplace', 'b2g']) ELSE target_business_models END,
    thesis_stages = CASE WHEN jsonb_typeof(p->'thesis_stages') = 'array'
      THEN public.thesis_words(p->'thesis_stages', ARRAY['pre_seed', 'seed', 'series_a', 'series_b', 'series_c_plus', 'growth']) ELSE thesis_stages END,
    thesis_instruments = CASE WHEN jsonb_typeof(p->'thesis_instruments') = 'array'
      THEN public.thesis_words(p->'thesis_instruments', ARRAY['equity', 'convertible', 'debt', 'grant']) ELSE thesis_instruments END,
    thesis_impact = CASE WHEN jsonb_typeof(p->'thesis_impact') = 'array'
      THEN public.thesis_words(p->'thesis_impact', ARRAY['climate', 'financial_inclusion', 'health_access', 'food_security', 'education_access', 'jobs', 'gender', 'women_led']) ELSE thesis_impact END,
    thesis_keywords = CASE WHEN jsonb_typeof(p->'thesis_keywords') = 'array' THEN public.thesis_words(p->'thesis_keywords', NULL, 10) ELSE thesis_keywords END,
    invests_via_funds = CASE WHEN p ? 'invests_via_funds' THEN (p->>'invests_via_funds')::boolean ELSE invests_via_funds END
  WHERE user_id = uid
  RETURNING * INTO row;
  RETURN row;
END $$;

-- ── The thesis as deal terms ─────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.thesis_kind(_t text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE lower(regexp_replace(coalesce(_t, ''), '[^a-zA-Z]', '', 'g'))
    WHEN 'vc' THEN 'vc' WHEN 'venturecapital' THEN 'vc' WHEN 'angel' THEN 'angel' WHEN 'angelnetwork' THEN 'angel'
    WHEN 'dfi' THEN 'dfi' WHEN 'familyoffice' THEN 'family_office' WHEN 'accelerator' THEN 'accelerator'
    WHEN 'corporate' THEN 'cvc' WHEN 'cvc' THEN 'cvc' WHEN 'corporatevc' THEN 'cvc' WHEN 'impactfund' THEN 'impact_fund'
    ELSE 'vc' END
$$;

CREATE OR REPLACE FUNCTION public.thesis_terms_of(_uid uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE p public.investor_profiles; t jsonb; st text[];
BEGIN
  SELECT * INTO p FROM public.investor_profiles WHERE user_id = _uid ORDER BY created_at DESC LIMIT 1;
  IF p.user_id IS NULL THEN RETURN NULL; END IF;
  t := public.thesis_terms(p.target_sectors, p.target_stages, p.target_geographies, p.check_size_min_usd, p.check_size_max_usd);
  IF jsonb_typeof(p.thesis_stages) = 'array' AND jsonb_array_length(p.thesis_stages) > 0 THEN
    SELECT array_agg(DISTINCT s) INTO st FROM jsonb_array_elements_text(p.thesis_stages) k,
      unnest(CASE k WHEN 'pre_seed' THEN ARRAY['Pre-Seed'] WHEN 'seed' THEN ARRAY['Seed', 'Pre-Series A'] WHEN 'series_a' THEN ARRAY['Series A', 'Pre-Series B']
                    WHEN 'series_b' THEN ARRAY['Series B', 'Pre-Series C'] WHEN 'series_c_plus' THEN ARRAY['Series C', 'Series D+'] WHEN 'growth' THEN ARRAY['Growth'] END) s;
    t := t || jsonb_build_object('stages', to_jsonb(coalesce(st, '{}')),
      'stage_labels', (SELECT jsonb_agg(CASE k WHEN 'pre_seed' THEN 'Pre-Seed' WHEN 'seed' THEN 'Seed' WHEN 'series_a' THEN 'Series A' WHEN 'series_b' THEN 'Series B'
                                               WHEN 'series_c_plus' THEN 'Series C+' ELSE 'Growth' END
                                        ORDER BY array_position(ARRAY['pre_seed', 'seed', 'series_a', 'series_b', 'series_c_plus', 'growth'], k))
                       FROM jsonb_array_elements_text(p.thesis_stages) k),
      'rank_min', (SELECT min(public.thesis_stage_rank(s)) FROM unnest(st) s), 'rank_max', (SELECT max(public.thesis_stage_rank(s)) FROM unnest(st) s));
  END IF;
  RETURN t || jsonb_build_object(
    'kind', public.thesis_kind(p.investor_type),
    'models', coalesce(public.thesis_words(p.target_business_models, ARRAY['b2b', 'b2c', 'b2b2c', 'marketplace', 'b2g']), '[]'),
    'instruments', coalesce(p.thesis_instruments, '[]'), 'impact', coalesce(p.thesis_impact, '[]'),
    'keywords', coalesce(p.thesis_keywords, '[]'), 'via_funds', coalesce(p.invests_via_funds, false));
END $$;
REVOKE ALL ON FUNCTION public.thesis_terms_of(uuid) FROM PUBLIC, anon, authenticated;

/** A thesis we can match: at least a sector, a place or a strategic word. */
CREATE OR REPLACE FUNCTION public.thesis_usable(_t jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT _t IS NOT NULL AND (jsonb_array_length(coalesce(_t->'sectors', '[]')) > 0 OR jsonb_array_length(coalesce(_t->'places', '[]')) > 0
                             OR jsonb_array_length(coalesce(_t->'keywords', '[]')) > 0)
$$;

/** equity, convertible, debt or grant; null when the article doesn't say. */
CREATE OR REPLACE FUNCTION public.deal_instrument_kind(_instrument text, _stage text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN public.deal_instrument_norm(_instrument) IN ('Equity') THEN 'equity'
    WHEN public.deal_instrument_norm(_instrument) IN ('Convertible note', 'SAFE') THEN 'convertible'
    WHEN public.deal_instrument_norm(_instrument) IN ('Venture debt', 'Securitisation', 'Commercial paper') OR public.deal_stage_norm(_stage) = 'Debt' THEN 'debt'
    WHEN public.deal_instrument_norm(_instrument) = 'Grant' OR public.deal_stage_norm(_stage) = 'Grant' THEN 'grant'
  END
$$;

-- ── One round against a thesis (v2) ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.thesis_fit(_t jsonb, _d public.deals, _c public.companies, _next boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE
  sec text; place text; st text; est boolean; r int; score int := 0; why text[] := '{}';
  no_lead boolean; share int; small boolean := false; amt numeric := _d.amount_usd; ins text; kw text; hit text[];
  cmin numeric := (_t->>'cheque_min')::numeric; cmax numeric := (_t->>'cheque_max')::numeric;
  ikind text := coalesce(_t->>'kind', 'vc'); angels text;
  text_of text := lower(coalesce(_c.one_liner, '') || ' ' || coalesce(_c.description, '') || ' ' || array_to_string(coalesce(_c.sectors, '{}'), ' '));
BEGIN
  IF NOT public.thesis_usable(_t) THEN RETURN NULL; END IF;
  -- Strategic words (corporates): a word found in what the company does.
  IF jsonb_array_length(coalesce(_t->'keywords', '[]')) > 0 THEN
    SELECT array_agg(k) INTO hit FROM jsonb_array_elements_text(_t->'keywords') k WHERE text_of ~* ('\m' || regexp_replace(k, '([^a-zA-Z0-9 ])', '\\\1', 'g'));
    -- With only words (no sector, no place), a word must match.
    IF hit IS NULL AND jsonb_array_length(coalesce(_t->'sectors', '[]')) = 0 AND jsonb_array_length(coalesce(_t->'places', '[]')) = 0 THEN RETURN NULL; END IF;
  END IF;
  IF jsonb_array_length(coalesce(_t->'sectors', '[]')) > 0 THEN
    SELECT s INTO sec FROM unnest(coalesce(_c.sectors, '{}')) s WHERE _t->'sectors' ? public.thesis_sector_key(s) LIMIT 1;
    IF sec IS NULL THEN RETURN NULL; END IF;
    score := score + 3; why := why || sec::text;
  END IF;
  IF jsonb_array_length(coalesce(_t->'places', '[]')) > 0 THEN
    SELECT v INTO place FROM jsonb_array_elements_text(_t->'places') v
     WHERE v = upper(coalesce(_c.hq_country, '')) OR public.market_region_has(v, _c.hq_country) LIMIT 1;
    IF place IS NULL THEN RETURN NULL; END IF;
    score := score + 2;
    why := why || coalesce((SELECT name FROM public.ref_countries WHERE iso2 = upper(_c.hq_country)), _c.hq_country);
  END IF;
  -- Business model: a filter when the company's is known.
  IF jsonb_array_length(coalesce(_t->'models', '[]')) > 0 AND _c.business_model IS NOT NULL THEN
    IF NOT _t->'models' ? _c.business_model THEN RETURN NULL; END IF;
    score := score + 2; why := why || upper(_c.business_model);
  END IF;
  -- Instrument: a filter when the round's is known.
  ins := public.deal_instrument_kind(_d.instrument, _d.stage);
  IF NOT _next AND jsonb_array_length(coalesce(_t->'instruments', '[]')) > 0 THEN
    IF ins IS NOT NULL AND NOT _t->'instruments' ? ins THEN RETURN NULL; END IF;
    IF ins IS NOT NULL THEN score := score + 1; END IF;
  END IF;
  st := public.deal_stage_eff(_d.stage, _d.stage_est);
  est := public.deal_stage_norm(_d.stage) IS NULL AND _d.stage_est IS NOT NULL;
  IF jsonb_array_length(coalesce(_t->'stages', '[]')) > 0 AND st IS NOT NULL AND st NOT IN ('Debt', 'Grant', 'Bridge') THEN
    IF _next THEN
      r := public.thesis_stage_rank(st);
      IF r IS NULL OR r < (_t->>'rank_min')::int - 1 OR r > (_t->>'rank_max')::int THEN RETURN NULL; END IF;
    ELSIF NOT _t->'stages' ? st THEN
      RETURN NULL;
    END IF;
    score := score + CASE WHEN est THEN 1 ELSE 2 END;
  ELSIF st IN ('Debt', 'Grant') AND jsonb_array_length(coalesce(_t->'instruments', '[]')) = 0 AND jsonb_array_length(coalesce(_t->'stages', '[]')) > 0 THEN
    -- An equity investor with stages set and no instruments: debt and grants aren't for them.
    RETURN NULL;
  END IF;
  why := why || (CASE WHEN st IS NULL THEN 'stage not stated' WHEN est THEN st || ' (estimated from size)' ELSE st END)::text;
  IF ins IS NOT NULL AND NOT _next AND ins <> 'equity' AND st IS DISTINCT FROM 'Debt' AND st IS DISTINCT FROM 'Grant' THEN why := why || ins; END IF;
  IF hit IS NOT NULL THEN score := score + 3; why := why || ('mentions ' || array_to_string(hit, ', ')); END IF;
  -- Impact and woman-led: reasons (and order), from the company's profile.
  IF jsonb_array_length(coalesce(_t->'impact', '[]')) > 0 THEN
    IF _c.women_led AND (_t->'impact' ? 'women_led' OR _t->'impact' ? 'gender') THEN score := score + 2; why := why || 'woman-led'::text; END IF;
    IF EXISTS (SELECT 1 FROM unnest(coalesce(_c.impact, '{}')) i WHERE _t->'impact' ? i) THEN
      score := score + 2;
      why := why || (SELECT string_agg(replace(i, '_', ' '), ', ') FROM unnest(_c.impact) i WHERE _t->'impact' ? i);
    END IF;
  END IF;
  IF NOT _next THEN
    IF ikind IN ('angel', 'accelerator') THEN
      SELECT string_agg(i.name, ', ' ORDER BY i.name) INTO angels FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id
       WHERE di.deal_id = _d.id AND i.investor_type IN ('angel', 'angel_network');
      IF angels IS NOT NULL THEN score := score + 1; why := why || ('angels in the round: ' || angels); END IF;
      IF amt > 0 AND amt <= 1000000 THEN score := score + 1; why := why || 'small round'::text; END IF;
    ELSIF amt > 0 AND cmax IS NOT NULL THEN
      IF cmin IS NOT NULL AND cmin > amt THEN
        small := true; why := why || 'smaller than your usual cheque'::text;
      ELSIF least(cmax, amt) / amt >= 0.05 THEN
        share := least(100, round(least(cmax, amt) / amt * 100));
        score := score + 1;
        why := why || ('your cheque would be up to ' || share || '% of the round');
      END IF;
    END IF;
  END IF;
  no_lead := NOT EXISTS (SELECT 1 FROM public.deal_investors di WHERE di.deal_id = _d.id AND di.role = 'lead');
  IF NOT _next AND no_lead THEN score := score + 1; why := why || 'the article names no lead'::text; END IF;
  RETURN jsonb_build_object('score', score, 'sector', sec, 'place', place, 'stage', st, 'stage_estimated', est, 'instrument', ins,
    'no_lead', no_lead, 'share', share, 'small', small, 'keywords', to_jsonb(hit), 'why', array_to_string(why, ' · '));
END $$;
REVOKE ALL ON FUNCTION public.thesis_fit(jsonb, public.deals, public.companies, boolean) FROM PUBLIC, anon, authenticated;

-- ── Home: rounds that fit, and what each kind of investor needs ──────────────
CREATE OR REPLACE FUNCTION public.investor_fits(_page integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid(); t jsonb; out jsonb; pg int := greatest(coalesce(_page, 0), 0); ikind text;
  today date := (now() AT TIME ZONE 'Africa/Nairobi')::date;
BEGIN
  IF uid IS NULL OR NOT (public.has_role(uid, 'investor') OR public.has_role(uid, 'admin')) THEN
    RAISE EXCEPTION 'Rounds that fit a thesis are for investor accounts' USING ERRCODE = '42501';
  END IF;
  t := public.thesis_terms_of(uid);
  IF NOT public.thesis_usable(t) THEN
    RETURN jsonb_build_object('has_thesis', false, 'thesis', t, 'kind', coalesce(t->>'kind', 'vc'), 'today', today);
  END IF;
  ikind := t->>'kind';
  WITH fits AS (
    SELECT d.id, c.name AS company, c.slug, c.hq_country AS country, d.amount_usd, d.date_announced AS dt, c.one_liner,
           public.thesis_fit(t, d, c) AS fit,
           (SELECT string_agg(i.name, ', ' ORDER BY i.name) FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id
             WHERE di.deal_id = d.id AND di.role = 'lead') AS leads
      FROM public.deals d JOIN public.companies c ON c.id = d.company_id
     WHERE d.status = 'published' AND d.scope = 'startup' AND d.date_announced > today - 30 AND d.date_announced <= today),
  ok AS (SELECT * FROM fits WHERE fit IS NOT NULL),
  latest AS (
    SELECT DISTINCT ON (d.company_id) d.id
      FROM public.deals d
     WHERE d.status = 'published' AND d.scope = 'startup' AND d.date_announced IS NOT NULL AND d.date_announced <= today
       AND NOT EXISTS (SELECT 1 FROM public.deals e WHERE e.company_id = d.company_id AND e.status = 'published' AND e.scope = 'exit')
     ORDER BY d.company_id, d.date_announced DESC),
  again AS (
    SELECT x.id, c.name AS company, c.slug AS cslug, c.hq_country AS country, x.amount_usd, x.date_announced AS dt,
           public.thesis_fit(t, x, c, true) AS fit,
           (SELECT string_agg(i.name, ', ' ORDER BY i.name) FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id
             WHERE di.deal_id = x.id AND di.role = 'lead') AS leads
      FROM latest l JOIN public.deals x ON x.id = l.id JOIN public.companies c ON c.id = x.company_id
     WHERE x.date_announced <= today - 365 AND x.date_announced > today - 730),
  gaps AS (
    SELECT (dt - prev) / 30.4 AS m FROM (
      SELECT date_announced AS dt, lag(date_announced) OVER (PARTITION BY company_id ORDER BY date_announced) AS prev
        FROM public.deals WHERE status = 'published' AND scope = 'startup' AND date_announced IS NOT NULL) z
     WHERE prev IS NOT NULL AND dt - prev > 60)
  SELECT jsonb_build_object(
    'has_thesis', true, 'thesis', t, 'kind', ikind, 'today', today, 'page', pg, 'page_size', 20,
    'total', (SELECT count(*) FROM ok),
    'this_week', (SELECT count(*) FROM ok WHERE dt > today - 7),
    'no_lead', (SELECT count(*) FROM ok WHERE (fit->>'no_lead')::boolean),
    'rounds', coalesce((SELECT jsonb_agg(x ORDER BY (x->'fit'->>'score')::int DESC, x->>'date' DESC, x->>'company') FROM (
        SELECT jsonb_build_object('id', id, 'company', company, 'slug', slug, 'country', country, 'amount_usd', amount_usd, 'date', dt,
                 'leads', leads, 'one_liner', one_liner, 'fit', fit) AS x
          FROM ok ORDER BY (fit->>'score')::int DESC, dt DESC, company OFFSET pg * 20 LIMIT 20) r), '[]'),
    'raised_before', coalesce((SELECT jsonb_agg(x) FROM (
        SELECT jsonb_build_object('id', id, 'company', company, 'slug', cslug, 'country', country, 'amount_usd', amount_usd, 'date', dt,
                 'months', round((today - dt) / 30.4), 'leads', leads, 'stage', fit->>'stage', 'stage_estimated', (fit->>'stage_estimated')::boolean) AS x
          FROM again WHERE fit IS NOT NULL ORDER BY (fit->>'score')::int DESC, amount_usd DESC NULLS LAST, dt DESC LIMIT 10) r), '[]'),
    'raised_before_total', (SELECT count(*) FROM again WHERE fit IS NOT NULL),
    'gap', (SELECT jsonb_build_object('pairs', count(*), 'p25', round(percentile_cont(0.25) WITHIN GROUP (ORDER BY m)::numeric),
                     'median', round(percentile_cont(0.5) WITHIN GROUP (ORDER BY m)::numeric), 'p75', round(percentile_cont(0.75) WITHIN GROUP (ORDER BY m)::numeric)) FROM gaps),
    'alert', (SELECT frequency FROM public.data_alerts WHERE user_id = uid AND kind = 'thesis'))
  INTO out;

  -- Angels and accelerators: small and early rounds of the last 90 days in the thesis.
  IF ikind IN ('angel', 'accelerator') THEN
    out := out || jsonb_build_object('early', coalesce((SELECT jsonb_agg(x ORDER BY x->>'date' DESC) FROM (
      SELECT jsonb_build_object('id', d.id, 'company', c.name, 'slug', c.slug, 'country', c.hq_country, 'amount_usd', d.amount_usd, 'date', d.date_announced,
               'one_liner', c.one_liner, 'founded_year', c.founded_year, 'fit', public.thesis_fit(t - 'stages', d, c)) AS x
        FROM public.deals d JOIN public.companies c ON c.id = d.company_id
       WHERE d.status = 'published' AND d.scope = 'startup' AND d.date_announced > today - 90 AND d.date_announced <= today
         AND ((d.amount_usd > 0 AND d.amount_usd <= 1000000) OR public.deal_stage_eff(d.stage, d.stage_est) IN ('Pre-Seed', 'Grant')
              OR c.founded_year >= extract(year FROM today)::int - 2)
         AND public.thesis_fit(t - 'stages', d, c) IS NOT NULL
       ORDER BY d.date_announced DESC LIMIT 20) e), '[]'));
  END IF;

  -- DFIs, impact funds, family offices and anyone investing through funds: new funds.
  IF ikind IN ('dfi', 'impact_fund', 'family_office') OR (t->>'via_funds')::boolean THEN
    out := out || jsonb_build_object('fund_closes', coalesce((SELECT jsonb_agg(x ORDER BY x->>'date' DESC NULLS LAST) FROM (
      SELECT jsonb_build_object('title', f.title, 'amount_usd', f.amount_usd, 'url', f.url, 'date', f.announced_on,
               'investor', i.name, 'slug', i.slug, 'hq_country', i.hq_country, 'type', i.investor_type) AS x
        FROM public.fund_news f LEFT JOIN public.investors i ON i.id = f.investor_id
       WHERE coalesce(f.announced_on, f.created_at::date) > today - 180
       ORDER BY coalesce(f.announced_on, f.created_at::date) DESC LIMIT 15) n), '[]'));
  END IF;

  -- DFIs and impact funds: rounds a DFI was in (12 months, thesis places), and the private
  -- investors next to it — who DFIs bring in, and who brings DFIs in.
  IF ikind IN ('dfi', 'impact_fund') THEN
    out := out || (WITH r AS (
      SELECT d.id, c.name AS company, c.slug, c.hq_country, d.amount_usd, d.date_announced AS dt,
             public.deal_instrument_kind(d.instrument, d.stage) AS ins,
             (SELECT jsonb_agg(jsonb_build_object('slug', i.slug, 'name', i.name) ORDER BY i.name) FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id
               WHERE di.deal_id = d.id AND i.investor_type = 'dfi') AS dfis,
             (SELECT jsonb_agg(jsonb_build_object('slug', i.slug, 'name', i.name, 'type', i.investor_type) ORDER BY i.name) FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id
               WHERE di.deal_id = d.id AND i.investor_type IN ('vc', 'angel', 'angel_network', 'cvc', 'pe', 'family_office', 'impact_fund')) AS private
        FROM public.deals d JOIN public.companies c ON c.id = d.company_id
       WHERE d.status = 'published' AND d.scope = 'startup' AND d.date_announced > today - 365 AND d.date_announced <= today
         AND EXISTS (SELECT 1 FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id WHERE di.deal_id = d.id AND i.investor_type = 'dfi')
         AND (jsonb_array_length(coalesce(t->'places', '[]')) = 0 OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(t->'places') v
               WHERE v = upper(coalesce(c.hq_country, '')) OR public.market_region_has(v, c.hq_country))))
    SELECT jsonb_build_object('dfi_rounds', jsonb_build_object(
      'total', (SELECT count(*) FROM r), 'with_private', (SELECT count(*) FROM r WHERE private IS NOT NULL),
      'debt', (SELECT count(*) FROM r WHERE ins = 'debt'),
      'rows', coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'company', company, 'slug', slug, 'country', hq_country, 'amount_usd', amount_usd,
                 'date', dt, 'instrument', ins, 'dfis', dfis, 'private', private) ORDER BY dt DESC) FROM (SELECT * FROM r ORDER BY dt DESC LIMIT 15) z), '[]'))));
  END IF;

  -- Strategic words: companies that match, across three years (not only new rounds).
  IF jsonb_array_length(coalesce(t->'keywords', '[]')) > 0 THEN
    out := out || jsonb_build_object('strategic', coalesce((SELECT jsonb_agg(x ORDER BY x->>'date' DESC NULLS LAST) FROM (
      SELECT jsonb_build_object('company', c.name, 'slug', c.slug, 'country', c.hq_country, 'one_liner', c.one_liner, 'words', f.fit->'keywords',
               'date', f.dt, 'stage', f.fit->>'stage', 'amount_usd', f.amount_usd) AS x
        FROM public.companies c
        CROSS JOIN LATERAL (
          SELECT d.date_announced AS dt, d.amount_usd, public.thesis_fit(t - 'stages' - 'instruments', d, c) AS fit
            FROM public.deals d WHERE d.company_id = c.id AND d.status = 'published' AND d.scope = 'startup' AND d.date_announced > today - 1095
           ORDER BY d.date_announced DESC LIMIT 1) f
       WHERE f.fit IS NOT NULL AND jsonb_typeof(f.fit->'keywords') = 'array'
       ORDER BY f.dt DESC LIMIT 20) s), '[]'));
  END IF;
  RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.investor_fits(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.investor_fits(integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.thesis_alert_set(_frequency text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid();
BEGIN
  IF uid IS NULL OR NOT (public.has_role(uid, 'investor') OR public.has_role(uid, 'admin')) THEN
    RAISE EXCEPTION 'Thesis alerts are for investor accounts' USING ERRCODE = '42501';
  END IF;
  IF _frequency IS NULL OR _frequency = 'off' THEN
    DELETE FROM public.data_alerts WHERE user_id = uid AND kind = 'thesis';
    RETURN NULL;
  END IF;
  IF _frequency NOT IN ('daily', 'weekly') THEN RAISE EXCEPTION 'Pick daily or weekly' USING ERRCODE = '22023'; END IF;
  IF NOT public.thesis_usable(public.thesis_terms_of(uid)) THEN
    RAISE EXCEPTION 'Set your thesis first: at least one sector, place or word' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.data_alerts (user_id, kind, value, label, frequency)
  VALUES (uid, 'thesis', 'thesis', 'Rounds that fit your thesis', _frequency)
  ON CONFLICT (user_id, kind, value) DO UPDATE SET frequency = excluded.frequency;
  RETURN _frequency;
END $$;
REVOKE ALL ON FUNCTION public.thesis_alert_set(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.thesis_alert_set(text) TO authenticated;

-- ── The daily email reads the same thesis ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.data_alerts_due()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE out jsonb;
BEGIN
  DROP TABLE IF EXISTS _due;
  CREATE TEMP TABLE _due ON COMMIT DROP AS
  SELECT a.*, CASE WHEN a.frequency = 'weekly' THEN greatest(coalesce(a.last_sent_at, a.created_at - interval '7 days'), now() - interval '8 days')
                   ELSE greatest(coalesce(a.last_sent_at, a.created_at), now() - interval '3 days') END AS since,
         CASE WHEN a.kind = 'thesis' THEN public.thesis_terms_of(a.user_id) END AS terms
    FROM public.data_alerts a
   WHERE a.frequency = 'daily' OR a.last_sent_at IS NULL OR a.last_sent_at < now() - interval '6 days 12 hours';
  WITH hits AS (
    SELECT a.user_id, a.id AS alert_id, a.label, a.kind, d.id AS deal_id, tf.fit->>'why' AS why, c.name AS company, c.slug AS company_slug,
           public.deal_stage_norm(d.stage) AS stage, d.amount_usd, d.date_announced, d.source_url, d.scope,
           (SELECT string_agg(i.name, ', ') FROM public.deal_investors di JOIN public.investors i ON i.id = di.investor_id WHERE di.deal_id = d.id AND di.role = 'lead') AS leads
      FROM _due a JOIN public.deals d ON d.status = 'published' AND d.created_at > a.since
      JOIN public.companies c ON c.id = d.company_id
      LEFT JOIN LATERAL (SELECT public.thesis_fit(a.terms, d, c) AS fit WHERE a.kind = 'thesis' AND d.scope = 'startup'
                           AND d.date_announced > (now() AT TIME ZONE 'Africa/Nairobi')::date - 30) tf ON true  -- old rounds found in archives are not news
     WHERE (a.kind = 'sector' AND EXISTS (SELECT 1 FROM unnest(coalesce(c.sectors, '{}')) x WHERE lower(x) = lower(a.value)))
        OR (a.kind = 'country' AND (c.hq_country = a.value OR a.value = ANY (coalesce(c.countries, '{}'))))
        OR (a.kind = 'company' AND c.id::text = a.value)
        OR (a.kind = 'investor' AND EXISTS (SELECT 1 FROM public.deal_investors di WHERE di.deal_id = d.id AND di.investor_id::text = a.value
              AND (NOT a.lead_only OR di.role = 'lead')))
        OR (a.kind = 'search' AND a.filters IS NOT NULL AND public.market_deal_match(d, c, a.filters))
        OR (a.kind = 'thesis' AND tf.fit IS NOT NULL))
  SELECT coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'items', items)), '[]'::jsonb) INTO out
    FROM (SELECT user_id, jsonb_agg(jsonb_build_object('alert', label, 'kind', kind, 'company', company, 'company_slug', company_slug, 'stage', stage,
            'amount_usd', amount_usd, 'date', date_announced, 'leads', leads, 'source_url', source_url, 'exit', scope = 'exit', 'why', why)
            ORDER BY date_announced DESC NULLS LAST) AS items
            FROM (SELECT DISTINCT ON (user_id, deal_id) * FROM hits ORDER BY user_id, deal_id, (kind = 'thesis') DESC, alert_id) h GROUP BY user_id) u;
  UPDATE public.data_alerts SET last_sent_at = now() WHERE id IN (SELECT id FROM _due);
  RETURN out;
END $function$;
