-- ── Rounds filed under the wrong date ────────────────────────────────────────
-- Some news sites print today's date at the top of every page, so a round from 2022 was
-- filed as December 2026 ("Monday, December 21 2026"). Year-only rounds were re-read as
-- "1 January", and the first import stamped rounds days after their own article. The reader
-- is fixed (_shared/deal-date.ts); this repairs what is stored, by the same rules:
--   the date in the article's address, else a date quoted from the page in the filed year,
--   else only the year the article was filed under.
CREATE TEMP TABLE _date_fix AS
WITH u AS (
  SELECT d.id, d.company_id, d.date_announced AS was, d.date_precision AS was_prec, d.source_url,
         regexp_replace(split_part(split_part(d.source_url, '?', 1), '#', 1), '^https?://web\.archive\.org/web/\d+[a-z_]*/', '') AS url,
         coalesce((SELECT min(n.year) FROM public.sme_funding_news n WHERE n.url = d.source_url),
                  (SELECT min(h.year) FROM public.history_articles h WHERE h.url = d.source_url)) AS listed
    FROM public.deals d
   WHERE d.status = 'published' AND d.date_announced IS NOT NULL AND d.date_precision IN ('day', 'year')
), m AS (
  SELECT u.*, regexp_match(url, '/(20[12]\d)/(0[1-9]|1[0-2])/(0[1-9]|[12]\d|3[01])(?:/|$)') AS x,
         regexp_match(url, '/(20[12]\d)/(0[1-9]|1[0-2])/') AS y FROM u
), k AS (
  SELECT m.*, CASE WHEN x IS NOT NULL AND x[3]::int <= extract(day FROM make_date(x[1]::int, x[2]::int, 1) + interval '1 month - 1 day')
                   THEN make_date(x[1]::int, x[2]::int, x[3]::int) END AS url_day,
         CASE WHEN y IS NOT NULL THEN make_date(y[1]::int, y[2]::int, 1) END AS url_month,
         (was_prec = 'day' AND to_char(was, 'MM-DD') = '01-01'
           AND NOT EXISTS (SELECT 1 FROM public.deal_facts f WHERE f.deal_id = m.id AND f.field = 'date' AND f.quote ~* '\mjan')) AS stamped,
         coalesce(was > make_date(listed + 1, 3, 31), false) AS too_late
    FROM m
), q AS (
  SELECT k.*, (SELECT min(to_date(left(g[1], 3) || ' ' || g[2] || ' ' || g[3], 'Mon DD YYYY'))
                 FROM public.deal_facts f, LATERAL regexp_match(f.quote,
                   '\m((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*)\.? (0?[1-9]|[12]\d|30),? (20[12]\d)\M') g
                WHERE f.deal_id = k.id AND f.field = 'date' AND g IS NOT NULL AND (g[1] !~ '^Feb' OR g[2]::int <= 28)
                  AND g[3]::int = coalesce(k.listed, extract(year FROM k.was)::int)) AS quoted
    FROM k
), r AS (
  SELECT q.*,
    CASE
      WHEN url_day IS NOT NULL AND ((was_prec = 'day' AND (was > url_day OR stamped OR too_late))
                                    OR (was_prec = 'year' AND extract(year FROM url_day) = extract(year FROM was))) THEN url_day
      WHEN url_day IS NULL AND url_month IS NOT NULL AND ((was_prec = 'day' AND (was >= url_month + interval '1 month' OR stamped OR too_late))
                                    OR (was_prec = 'year' AND extract(year FROM url_month) = extract(year FROM was))) THEN url_month
      WHEN url_month IS NULL AND (stamped OR too_late OR was_prec = 'year') AND quoted IS NOT NULL THEN quoted
      WHEN url_month IS NULL AND (stamped OR too_late) THEN make_date(coalesce(CASE WHEN too_late THEN listed END, extract(year FROM was)::int), 1, 1)
    END AS now_date,
    CASE
      WHEN url_day IS NOT NULL THEN 'day' WHEN url_month IS NOT NULL THEN 'month' WHEN quoted IS NOT NULL THEN 'day' ELSE 'year'
    END AS now_prec
    FROM q)
SELECT id, company_id, source_url, was, was_prec, listed, now_date, now_prec FROM r
 WHERE now_date IS NOT NULL AND (now_date, now_prec) IS DISTINCT FROM (was, was_prec);

DO $$
DECLARE r record; _keep uuid; _key text; fixed int := 0; merged int := 0;
BEGIN
  FOR r IN SELECT * FROM _date_fix ORDER BY id LOOP
    SELECT regexp_replace(dedupe_key, ':\d{4}(-\d{2})?:', ':' || to_char(r.now_date, CASE WHEN r.now_prec = 'year' THEN 'YYYY' ELSE 'YYYY-MM' END) || ':')
      INTO _key FROM public.deals WHERE id = r.id AND dedupe_key LIKE 'radar:%';
    UPDATE public.deals d SET date_announced = r.now_date, date_precision = r.now_prec,
      -- A dollar value worked out at the old day's rate is worked out again at the right one.
      amount_usd = CASE WHEN d.amount_original IS NOT NULL AND d.currency <> 'USD' AND d.amount_usd IS NOT NULL
                         AND abs(d.amount_usd - public.fx_to_usd(d.amount_original, d.currency, r.was)) <= 0.005 * d.amount_usd
                        THEN coalesce(public.fx_to_usd(d.amount_original, d.currency, r.now_date), d.amount_usd) ELSE d.amount_usd END,
      dedupe_key = CASE WHEN _key IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.deals o WHERE o.dedupe_key = _key AND o.id <> r.id) THEN _key ELSE d.dedupe_key END
     WHERE d.id = r.id;
    UPDATE public.deal_sources SET published_on = r.now_date WHERE deal_id = r.id AND url = r.source_url AND published_on = r.was;
    DELETE FROM public.deal_facts WHERE deal_id = r.id AND field = 'date' AND source_url = r.source_url AND value = r.was::text;
    fixed := fixed + 1;
    -- On its real date it may be a round we already have: same company, a shared investor,
    -- and nothing that contradicts (amount within 10%, same stage, where both are known).
    SELECT o.id INTO _keep FROM public.deals o JOIN public.deals d ON d.id = r.id
     WHERE o.company_id = r.company_id AND o.id <> r.id AND o.status = 'published' AND o.scope IS NOT DISTINCT FROM d.scope
       AND CASE WHEN r.now_prec = 'year' OR o.date_precision = 'year' THEN extract(year FROM o.date_announced) = extract(year FROM r.now_date)
                ELSE abs(o.date_announced - r.now_date) <= 45 END
       AND (o.amount_usd IS NULL OR d.amount_usd IS NULL OR abs(o.amount_usd - d.amount_usd) <= 0.1 * greatest(o.amount_usd, d.amount_usd))
       AND (o.stage IS NULL OR d.stage IS NULL OR public.deal_stage_norm(o.stage) = public.deal_stage_norm(d.stage))
       AND EXISTS (SELECT 1 FROM public.deal_investors a JOIN public.deal_investors b USING (investor_id) WHERE a.deal_id = o.id AND b.deal_id = d.id)
     ORDER BY (o.date_precision = 'day') DESC, abs(o.date_announced - r.now_date) LIMIT 1;
    IF _keep IS NOT NULL THEN
      -- The round with the more exact date stays.
      IF r.now_prec = 'day' AND (SELECT date_precision FROM public.deals WHERE id = _keep) <> 'day' THEN
        PERFORM public.deal_merge(r.id, _keep);
      ELSE
        PERFORM public.deal_merge(_keep, r.id);
      END IF;
      merged := merged + 1;
    END IF;
  END LOOP;
  RAISE NOTICE 'round dates: % repaired, % joined to a round already on file', fixed, merged;
END $$;

DROP TABLE _date_fix;

-- What is worked out from the dates: estimated stages, investor activity, patterns, homepage counts.
SELECT public.deal_stage_est_refresh();
SELECT public.rebuild_investor_analytics();
SELECT public.rebuild_market_patterns();
SELECT public.refresh_investor_activity_cache();
DELETE FROM public.public_stats_cache;
