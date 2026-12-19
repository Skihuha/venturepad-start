-- ── Trust: "Report an error", public corrections, rounds confirmed by the fund ──
-- (INVESTOR_DATA_PRODUCT_PLAN.md §7.3)
--   data_error_reports  what a signed-in person says is wrong (deal, investor, company or
--                       pattern), with an optional source; 20 a day each. Admins work the
--                       queue (admin_error_reports, admin_resolve_error).
--   data_corrections    the public log on each profile: what was corrected and from what.
--                       Written only when an admin marks a report fixed (or by hand).
--   deal_investors.confirmed_by_fund  a claimed fund confirmed it was in that round
--                       (fund_confirm_round); shown as "confirmed by the fund".

CREATE TABLE IF NOT EXISTS public.data_error_reports (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  subject_kind text NOT NULL CHECK (subject_kind IN ('deal', 'investor', 'company', 'pattern')),
  subject_id   text NOT NULL CHECK (length(subject_id) BETWEEN 1 AND 100),
  field        text CHECK (field IS NULL OR length(field) <= 60),
  message      text NOT NULL CHECK (length(message) BETWEEN 3 AND 1000),
  source_url   text CHECK (source_url IS NULL OR (source_url ~* '^https?://' AND length(source_url) <= 500)),
  status       text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'fixed', 'rejected')),
  resolution   text CHECK (resolution IS NULL OR length(resolution) <= 500),
  resolved_by  uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  resolved_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS data_error_reports_open_idx ON public.data_error_reports (status, created_at);
CREATE INDEX IF NOT EXISTS data_error_reports_user_idx ON public.data_error_reports (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.data_corrections (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  subject_kind text NOT NULL CHECK (subject_kind IN ('deal', 'investor', 'company', 'pattern')),
  subject_id   text NOT NULL,
  note         text NOT NULL CHECK (length(note) BETWEEN 3 AND 500),
  source_url   text,
  report_id    uuid REFERENCES public.data_error_reports(id) ON DELETE SET NULL,
  corrected_on date NOT NULL DEFAULT (now() AT TIME ZONE 'Africa/Nairobi')::date,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS data_corrections_subject_idx ON public.data_corrections (subject_kind, subject_id, corrected_on DESC);

ALTER TABLE public.deal_investors ADD COLUMN IF NOT EXISTS confirmed_by_fund boolean NOT NULL DEFAULT false;
ALTER TABLE public.deal_investors ADD COLUMN IF NOT EXISTS confirmed_at timestamptz;

ALTER TABLE public.data_error_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_corrections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.data_error_reports, public.data_corrections FROM anon, authenticated;
GRANT SELECT ON public.data_error_reports, public.data_corrections TO authenticated;
GRANT ALL ON public.data_error_reports, public.data_corrections TO service_role;
DROP POLICY IF EXISTS "Own error reports" ON public.data_error_reports;
CREATE POLICY "Own error reports" ON public.data_error_reports FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "Corrections for graph viewers" ON public.data_corrections;
CREATE POLICY "Corrections for graph viewers" ON public.data_corrections FOR SELECT TO authenticated
  USING (public.can_view_graph() OR public.has_role(auth.uid(), 'admin'));

-- The confirmation is the fund's own word: only fund_confirm_round (or server code) sets
-- it. A browser write to these columns is put back.
CREATE OR REPLACE FUNCTION public.deal_investors_guard_confirm() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN NEW.confirmed_by_fund := false; NEW.confirmed_at := NULL;
  ELSE NEW.confirmed_by_fund := OLD.confirmed_by_fund; NEW.confirmed_at := OLD.confirmed_at; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS deal_investors_guard_confirm ON public.deal_investors;
CREATE TRIGGER deal_investors_guard_confirm BEFORE INSERT OR UPDATE OF confirmed_by_fund, confirmed_at ON public.deal_investors
  FOR EACH ROW EXECUTE FUNCTION public.deal_investors_guard_confirm();

-- ── Report an error ──────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.report_data_error(_kind text, _id text, _message text, _field text DEFAULT NULL, _source text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); rid uuid;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in to report an error' USING ERRCODE = '42501'; END IF;
  IF (SELECT count(*) FROM public.data_error_reports WHERE user_id = uid AND created_at > now() - interval '1 day') >= 20 THEN
    RAISE EXCEPTION 'You have sent 20 reports today. Thank you — please send more tomorrow.' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.data_error_reports (user_id, subject_kind, subject_id, field, message, source_url)
  VALUES (uid, _kind, trim(_id), nullif(trim(_field), ''), trim(_message), nullif(trim(_source), ''))
  RETURNING id INTO rid;
  RETURN rid;
END $$;

CREATE OR REPLACE FUNCTION public.admin_error_reports(_status text DEFAULT 'open')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', r.id, 'subject_kind', r.subject_kind, 'subject_id', r.subject_id, 'field', r.field, 'message', r.message,
      'source_url', r.source_url, 'status', r.status, 'resolution', r.resolution, 'created_at', r.created_at,
      'subject_name', CASE r.subject_kind
        WHEN 'investor' THEN (SELECT i.name FROM public.investors i WHERE i.id::text = r.subject_id OR i.slug = r.subject_id LIMIT 1)
        WHEN 'company' THEN (SELECT c.name FROM public.companies c WHERE c.id::text = r.subject_id OR c.slug = r.subject_id LIMIT 1)
        WHEN 'deal' THEN (SELECT c.name || ' · ' || coalesce(d.stage, 'round') || ' · ' || coalesce(d.date_announced::text, '')
                            FROM public.deals d JOIN public.companies c ON c.id = d.company_id WHERE d.id::text = r.subject_id)
        ELSE r.subject_id END) ORDER BY r.created_at)
    FROM (SELECT * FROM public.data_error_reports WHERE status = _status ORDER BY created_at LIMIT 200) r), '[]'::jsonb);
END $$;

-- Fixed: the note goes on the public log of that profile (and of the deal's company).
CREATE OR REPLACE FUNCTION public.admin_resolve_error(_id uuid, _status text, _resolution text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.data_error_reports;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF _status NOT IN ('fixed', 'rejected') THEN RAISE EXCEPTION 'Status must be fixed or rejected'; END IF;
  IF _status = 'fixed' AND length(trim(coalesce(_resolution, ''))) < 3 THEN RAISE EXCEPTION 'Say what was corrected'; END IF;
  UPDATE public.data_error_reports SET status = _status, resolution = left(nullif(trim(_resolution), ''), 500), resolved_by = auth.uid(), resolved_at = now()
   WHERE id = _id AND status = 'open' RETURNING * INTO r;
  IF r.id IS NULL THEN RAISE EXCEPTION 'No open report with that id'; END IF;
  IF _status = 'fixed' THEN
    INSERT INTO public.data_corrections (subject_kind, subject_id, note, source_url, report_id)
    VALUES (r.subject_kind, r.subject_id, r.resolution, r.source_url, r.id);
    IF r.subject_kind = 'deal' THEN
      INSERT INTO public.data_corrections (subject_kind, subject_id, note, source_url, report_id)
      SELECT 'company', d.company_id::text, r.resolution, r.source_url, r.id FROM public.deals d WHERE d.id::text = r.subject_id;
    END IF;
  END IF;
END $$;

-- ── Confirmed by the fund ────────────────────────────────────────────────────
-- The signed-in user must have claimed the fund (investors.claimed_by). Confirming says
-- "we were in this round"; un-confirming takes it back. Saying a round is wrong goes
-- through report_data_error like anyone else, marked as from the fund.
CREATE OR REPLACE FUNCTION public.fund_confirm_round(_deal uuid, _investor uuid, _confirm boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.investors WHERE id = _investor AND claimed_by = auth.uid()) THEN
    RAISE EXCEPTION 'Only the fund''s own team can confirm its rounds' USING ERRCODE = '42501';
  END IF;
  UPDATE public.deal_investors SET confirmed_by_fund = _confirm, confirmed_at = CASE WHEN _confirm THEN now() END
   WHERE deal_id = _deal AND investor_id = _investor;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN RAISE EXCEPTION 'That fund is not on that round'; END IF;
END $$;

-- What a profile shows: its corrections, newest first.
CREATE OR REPLACE FUNCTION public.data_corrections_for(_kind text, _id text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.can_view_graph() OR public.has_role(auth.uid(), 'admin')) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('note', note, 'source_url', source_url, 'corrected_on', corrected_on) ORDER BY corrected_on DESC, id DESC)
    FROM (SELECT * FROM public.data_corrections WHERE subject_kind = _kind AND subject_id = _id ORDER BY corrected_on DESC, id DESC LIMIT 50) c), '[]'::jsonb);
END $$;

REVOKE ALL ON FUNCTION public.report_data_error(text, text, text, text, text), public.admin_error_reports(text),
  public.admin_resolve_error(uuid, text, text), public.fund_confirm_round(uuid, uuid, boolean), public.data_corrections_for(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_data_error(text, text, text, text, text), public.admin_error_reports(text),
  public.admin_resolve_error(uuid, text, text), public.fund_confirm_round(uuid, uuid, boolean), public.data_corrections_for(text, text) TO authenticated;

-- The rounds of the fund(s) the signed-in person has claimed, newest first, to confirm.
CREATE OR REPLACE FUNCTION public.fund_my_rounds()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(x ORDER BY x->>'date' DESC NULLS LAST), '[]'::jsonb) FROM (
    SELECT jsonb_build_object('deal_id', d.id, 'investor_id', i.id, 'fund', i.name, 'company', c.name, 'company_slug', c.slug,
             'stage', d.stage, 'amount_usd', d.amount_usd, 'date', d.date_announced, 'role', di.role,
             'confirmed', di.confirmed_by_fund, 'source_url', d.source_url) AS x
      FROM public.investors i JOIN public.deal_investors di ON di.investor_id = i.id
      JOIN public.deals d ON d.id = di.deal_id AND d.status = 'published' JOIN public.companies c ON c.id = d.company_id
     WHERE i.claimed_by = auth.uid() AND auth.uid() IS NOT NULL
     ORDER BY d.date_announced DESC NULLS LAST LIMIT 300) t;
$$;
REVOKE ALL ON FUNCTION public.fund_my_rounds() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fund_my_rounds() TO authenticated;
