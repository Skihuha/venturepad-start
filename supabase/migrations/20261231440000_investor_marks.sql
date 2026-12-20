-- ── Investor Home: save, pipeline, not a fit; signals since a company's last round ──
-- An investor marks companies from their Home lists: saved, in their pipeline, or not a fit
-- (hidden from their lists). Marks are private to the investor. company_signals gives, for
-- companies whose last round was a while ago, what happened since in our records: a
-- programme picked it, or an investor from its rounds announced a new fund (money to
-- follow on with). Facts only, each with its date and source.

CREATE TABLE IF NOT EXISTS public.investor_company_marks (
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  mark       text NOT NULL CHECK (mark IN ('saved', 'pipeline', 'not_fit')),
  note       text CHECK (char_length(note) <= 500),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, company_id)
);
ALTER TABLE public.investor_company_marks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own marks" ON public.investor_company_marks;
CREATE POLICY "own marks" ON public.investor_company_marks FOR SELECT TO authenticated USING (user_id = auth.uid());
REVOKE ALL ON public.investor_company_marks FROM anon;
GRANT SELECT ON public.investor_company_marks TO authenticated;

-- _mark: saved | pipeline | not_fit | none (removes)
CREATE OR REPLACE FUNCTION public.company_mark_set(_company text, _mark text, _note text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); cid uuid;
BEGIN
  IF uid IS NULL OR NOT (public.has_role(uid, 'investor') OR public.has_role(uid, 'admin')) THEN
    RAISE EXCEPTION 'Marks are for investor accounts' USING ERRCODE = '42501';
  END IF;
  SELECT id INTO cid FROM public.companies WHERE slug = _company OR id::text = _company LIMIT 1;
  IF cid IS NULL THEN RAISE EXCEPTION 'Company not found' USING ERRCODE = '22023'; END IF;
  IF _mark = 'none' THEN
    DELETE FROM public.investor_company_marks WHERE user_id = uid AND company_id = cid;
    RETURN NULL;
  END IF;
  IF _mark NOT IN ('saved', 'pipeline', 'not_fit') THEN RAISE EXCEPTION 'Unknown mark' USING ERRCODE = '22023'; END IF;
  IF (SELECT count(*) FROM public.investor_company_marks WHERE user_id = uid) >= 2000 THEN
    RAISE EXCEPTION 'You have marked 2,000 companies; remove some first' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.investor_company_marks (user_id, company_id, mark, note) VALUES (uid, cid, _mark, left(nullif(trim(_note), ''), 500))
  ON CONFLICT (user_id, company_id) DO UPDATE SET mark = EXCLUDED.mark, note = coalesce(EXCLUDED.note, investor_company_marks.note), updated_at = now();
  RETURN _mark;
END $$;
REVOKE ALL ON FUNCTION public.company_mark_set(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_mark_set(text, text, text) TO authenticated;

-- The investor's marks, with each company's latest round.
CREATE OR REPLACE FUNCTION public.my_company_marks()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('slug', c.slug, 'name', c.name, 'mark', m.mark, 'note', m.note, 'updated_at', m.updated_at,
           'country', c.hq_country, 'one_liner', c.one_liner,
           'last_round', (SELECT jsonb_build_object('id', d.id, 'date', d.date_announced, 'stage', public.deal_stage_eff(d.stage, d.stage_est), 'amount_usd', d.amount_usd)
                            FROM public.deals d WHERE d.company_id = c.id AND d.status = 'published' AND d.scope = 'startup'
                           ORDER BY d.date_announced DESC NULLS LAST LIMIT 1))
           ORDER BY m.updated_at DESC), '[]')
    FROM public.investor_company_marks m JOIN public.companies c ON c.id = m.company_id
   WHERE m.user_id = auth.uid()
$$;
REVOKE ALL ON FUNCTION public.my_company_marks() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_company_marks() TO authenticated;

-- What happened since each company's latest round (up to 50 companies a call).
CREATE OR REPLACE FUNCTION public.company_signals(_companies text[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.can_view_graph() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  RETURN coalesce((
    WITH cs AS (
      SELECT c.id, c.slug,
             (SELECT max(d.date_announced) FROM public.deals d WHERE d.company_id = c.id AND d.status = 'published' AND d.scope = 'startup') AS last_dt
        FROM public.companies c WHERE c.slug = ANY (_companies[1:50]))
    SELECT jsonb_object_agg(cs.slug, coalesce((
      SELECT jsonb_agg(s ORDER BY s->>'date' DESC) FROM (
        SELECT jsonb_build_object('kind', 'programme', 'date', p.announced_on, 'text', p.programme || ' picked it', 'url', p.url) AS s
          FROM public.cohort_companies cc JOIN public.programme_cohorts p ON p.id = cc.cohort_id
         WHERE cc.company_id = cs.id AND p.announced_on > cs.last_dt
        UNION ALL
        SELECT jsonb_build_object('kind', 'investor_fund', 'date', coalesce(f.announced_on, f.created_at::date),
                 'text', i.name || ', which backed it, announced a new fund', 'url', f.url, 'investor', i.slug)
          FROM (SELECT DISTINCT di.investor_id FROM public.deal_investors di JOIN public.deals d ON d.id = di.deal_id
                 WHERE d.company_id = cs.id AND d.status = 'published') inv
          JOIN public.fund_news f ON f.investor_id = inv.investor_id JOIN public.investors i ON i.id = inv.investor_id
         WHERE coalesce(f.announced_on, f.created_at::date) > cs.last_dt
         LIMIT 5) x), '[]'))
      FROM cs), '{}');
END $$;
REVOKE ALL ON FUNCTION public.company_signals(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_signals(text[]) TO authenticated;
