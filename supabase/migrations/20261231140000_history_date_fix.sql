-- ── A round can't be dated after the article that reports it ─────────────────
-- An archive article from Jan 2015 gave a date with no year and the round was filed
-- under Sep 2025, next to the same round from another 2015 article. deal-radar now
-- keeps the article's date when the read date is later; this repairs rows already in:
-- the round moves to the article's date, joining the same company's round from those
-- weeks if there is one (its investors and the second source move with it).
DO $$
DECLARE r record; _keep uuid;
BEGIN
  FOR r IN
    SELECT d.id, d.company_id, d.source_url, d.stage, h.published_on
    FROM public.deals d JOIN public.history_articles h ON h.url = d.source_url
    WHERE h.published_on IS NOT NULL AND d.date_announced > h.published_on
  LOOP
    SELECT k.id INTO _keep FROM public.deals k
     WHERE k.company_id = r.company_id AND k.id <> r.id
       AND k.date_announced BETWEEN r.published_on - 45 AND r.published_on + 45
     ORDER BY abs(k.date_announced - r.published_on) LIMIT 1;
    IF _keep IS NOT NULL THEN
      INSERT INTO public.deal_investors (deal_id, investor_id, role, amount_usd)
      SELECT _keep, investor_id, role, amount_usd FROM public.deal_investors WHERE deal_id = r.id
      ON CONFLICT (deal_id, investor_id) DO NOTHING;
      UPDATE public.deals SET corroborating_url = coalesce(corroborating_url, r.source_url), updated_at = now() WHERE id = _keep;
      UPDATE public.deal_radar_seen SET deal_id = _keep WHERE deal_id = r.id;
      DELETE FROM public.deals WHERE id = r.id;
    ELSE
      UPDATE public.deals SET date_announced = r.published_on, date_precision = 'day',
        dedupe_key = regexp_replace(dedupe_key, ':\d{4}(-\d{2})?:', ':' || to_char(r.published_on, 'YYYY-MM') || ':'),
        updated_at = now()
       WHERE id = r.id;
    END IF;
  END LOOP;
END $$;
