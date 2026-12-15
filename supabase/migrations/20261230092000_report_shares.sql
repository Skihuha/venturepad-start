-- ── Share a report with an advisor (A-P7) ────────────────────────────────────
-- A founder sends a Deck Doctor or Simulator report to an advisor they have worked
-- with (an advisor on one of their advisor_requests) for comment. The advisor reads
-- it and writes one comment; each side gets an in-app notice (emailed under the
-- "advisor updates" switch by email-sweep). Everything goes through these
-- functions; nobody writes report_shares directly.

CREATE TABLE IF NOT EXISTS public.report_shares (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  founder_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  advisor_id       uuid NOT NULL REFERENCES public.advisor_profiles(id) ON DELETE CASCADE,
  advisor_user_id  uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind             text NOT NULL CHECK (kind IN ('deck', 'sim')),
  report_id        uuid NOT NULL,
  note             text CHECK (note IS NULL OR length(note) <= 1000),
  comment          text CHECK (comment IS NULL OR length(comment) BETWEEN 1 AND 4000),
  commented_at     timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  revoked_at       timestamptz,
  UNIQUE (founder_id, advisor_id, kind, report_id)
);
CREATE INDEX IF NOT EXISTS report_shares_advisor_idx ON public.report_shares (advisor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS report_shares_report_idx ON public.report_shares (founder_id, kind, report_id);
ALTER TABLE public.report_shares ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.report_shares FROM anon, authenticated;
GRANT SELECT ON public.report_shares TO authenticated;
GRANT ALL ON public.report_shares TO service_role;
DROP POLICY IF EXISTS "Founders read own report_shares" ON public.report_shares;
CREATE POLICY "Founders read own report_shares" ON public.report_shares FOR SELECT TO authenticated USING (founder_id = auth.uid());

-- The advisors a founder has worked with (assigned to one of their requests).
CREATE OR REPLACE FUNCTION public.my_advisors()
RETURNS TABLE (advisor_id uuid, full_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT ap.id, ap.full_name::text
    FROM public.advisor_requests r
    JOIN public.advisor_profiles ap ON ap.id = r.advisor_id AND ap.user_id IS NOT NULL
   WHERE auth.uid() IS NOT NULL
     AND (r.user_id = auth.uid() OR r.founder_id IN (SELECT fp.id FROM public.founder_profiles fp WHERE fp.user_id = auth.uid()))
     AND coalesce(r.status, '') NOT IN ('cancelled', 'declined', 'rejected')
     AND ap.user_id <> auth.uid()
   ORDER BY 2;
$$;
REVOKE ALL ON FUNCTION public.my_advisors() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_advisors() TO authenticated;

CREATE OR REPLACE FUNCTION public.share_report_with_advisor(_advisor uuid, _kind text, _report uuid, _note text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); adv_user uuid; share uuid; who text; what text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'sign in first'; END IF;
  IF _kind NOT IN ('deck', 'sim') THEN RAISE EXCEPTION 'unknown report kind'; END IF;
  IF _kind = 'deck' AND NOT EXISTS (SELECT 1 FROM public.deck_reviews d WHERE d.id = _report AND d.user_id = me AND d.status = 'done') THEN
    RAISE EXCEPTION 'report not found';
  END IF;
  IF _kind = 'sim' AND NOT EXISTS (SELECT 1 FROM public.simulation_sessions s WHERE s.id = _report AND s.user_id = me)
     AND NOT EXISTS (SELECT 1 FROM public.simulation_reports sr WHERE sr.session_id = _report AND sr.user_id = me) THEN
    RAISE EXCEPTION 'report not found';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.my_advisors() a WHERE a.advisor_id = _advisor) THEN
    RAISE EXCEPTION 'you can share with advisors you have worked with';
  END IF;
  IF (SELECT count(*) FROM public.report_shares WHERE founder_id = me AND created_at > now() - interval '1 day') >= 20 THEN
    RAISE EXCEPTION 'too many shares today';
  END IF;
  SELECT user_id INTO adv_user FROM public.advisor_profiles WHERE id = _advisor;
  INSERT INTO public.report_shares (founder_id, advisor_id, advisor_user_id, kind, report_id, note)
  VALUES (me, _advisor, adv_user, _kind, _report, nullif(left(btrim(coalesce(_note, '')), 1000), ''))
  ON CONFLICT (founder_id, advisor_id, kind, report_id)
    DO UPDATE SET note = EXCLUDED.note, revoked_at = NULL, created_at = now()
  RETURNING id INTO share;
  SELECT coalesce(nullif(btrim(p.full_name), ''), 'A founder') INTO who FROM public.profiles p WHERE p.id = me;
  what := CASE _kind WHEN 'deck' THEN 'Deck Doctor report' ELSE 'Pitch Simulator debrief' END;
  INSERT INTO public.notifications (user_id, type, title, message, link)
  VALUES (adv_user, 'advisor', coalesce(who, 'A founder') || ' shared a ' || what || ' with you',
          coalesce(nullif(left(btrim(coalesce(_note, '')), 300), ''), 'They would like your comments.'), '/advisor/panel?tab=shared');
  RETURN share;
END $$;
REVOKE ALL ON FUNCTION public.share_report_with_advisor(uuid, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.share_report_with_advisor(uuid, text, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.revoke_report_share(_share uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.report_shares SET revoked_at = now() WHERE id = _share AND founder_id = auth.uid() AND revoked_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'share not found'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.revoke_report_share(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_report_share(uuid) TO authenticated;

-- What an advisor can read: reports shared with them and not taken back.
CREATE OR REPLACE FUNCTION public.advisor_shared_reports()
RETURNS TABLE (id uuid, founder_name text, startup text, kind text, title text, note text, comment text,
               commented_at timestamptz, created_at timestamptz, score numeric, report jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.id,
         coalesce(nullif(btrim(p.full_name), ''), 'Founder')::text,
         fp.startup_name::text,
         s.kind,
         CASE s.kind WHEN 'deck' THEN d.title ELSE 'Pitch Simulator debrief' END,
         s.note, s.comment, s.commented_at, s.created_at,
         CASE s.kind WHEN 'deck' THEN d.health::numeric ELSE sr.score END,
         CASE s.kind WHEN 'deck' THEN d.result ELSE sr.report_data END
    FROM public.report_shares s
    LEFT JOIN public.profiles p ON p.id = s.founder_id
    LEFT JOIN public.founder_profiles fp ON fp.user_id = s.founder_id
    LEFT JOIN public.deck_reviews d ON s.kind = 'deck' AND d.id = s.report_id AND d.user_id = s.founder_id
    LEFT JOIN LATERAL (
      SELECT x.score, x.report_data FROM public.simulation_reports x
       WHERE s.kind = 'sim' AND x.session_id = s.report_id AND x.user_id = s.founder_id
       ORDER BY x.created_at DESC LIMIT 1) sr ON true
   WHERE s.advisor_user_id = auth.uid() AND s.revoked_at IS NULL
   ORDER BY s.created_at DESC
   LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.advisor_shared_reports() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.advisor_shared_reports() TO authenticated;

CREATE OR REPLACE FUNCTION public.comment_on_shared_report(_share uuid, _comment text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.report_shares; who text; txt text := left(btrim(coalesce(_comment, '')), 4000);
BEGIN
  IF txt = '' THEN RAISE EXCEPTION 'write a comment first'; END IF;
  SELECT * INTO r FROM public.report_shares WHERE id = _share AND advisor_user_id = auth.uid() AND revoked_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'share not found'; END IF;
  UPDATE public.report_shares SET comment = txt, commented_at = now() WHERE id = _share;
  SELECT coalesce(nullif(btrim(ap.full_name), ''), 'Your advisor') INTO who FROM public.advisor_profiles ap WHERE ap.id = r.advisor_id;
  INSERT INTO public.notifications (user_id, type, title, message, link)
  VALUES (r.founder_id, 'advisor', who || ' commented on your ' || CASE r.kind WHEN 'deck' THEN 'Deck Doctor report' ELSE 'Pitch Simulator debrief' END,
          left(txt, 300), CASE r.kind WHEN 'deck' THEN '/deck/review' ELSE '/simulation' END);
END $$;
REVOKE ALL ON FUNCTION public.comment_on_shared_report(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.comment_on_shared_report(uuid, text) TO authenticated;
