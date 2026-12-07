-- ── Last Python screens move to Supabase ──────────────────────────────────────
-- Advisor panel (photos, job files, profile guard), articles written by advisors,
-- CRM interactions and templates, page analytics, and the accelerator portal.
-- The panel, job status changes, CRM writing help and the accelerator portal run in
-- Edge Functions (advisor-panel, crm-ai, accelerator); this file holds the tables,
-- storage and row-level security they and the browser rely on.

-- ── Advisors: profile guard ───────────────────────────────────────────────────
-- Advisors edit their own profile from the browser. They can't unhide a profile the
-- team hid, or change their own rating, job count, verification or owner.
CREATE OR REPLACE FUNCTION public.advisor_profiles_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(), 'admin') THEN
    RETURN NEW;
  END IF;
  IF NEW.availability_status IS DISTINCT FROM OLD.availability_status
     AND (OLD.availability_status = 'hidden' OR NEW.availability_status = 'hidden') THEN
    RAISE EXCEPTION 'This advisor profile is hidden by the VenturePrep team.';
  END IF;
  NEW.avg_rating := OLD.avg_rating;
  NEW.jobs_completed := OLD.jobs_completed;
  NEW.verified := OLD.verified;
  NEW.user_id := OLD.user_id;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS advisor_profiles_guard ON public.advisor_profiles;
CREATE TRIGGER advisor_profiles_guard BEFORE UPDATE ON public.advisor_profiles
  FOR EACH ROW EXECUTE FUNCTION public.advisor_profiles_guard();

-- A written deliverable (notes only, or a Loom link) has no file.
ALTER TABLE public.advisor_deliverables ALTER COLUMN file_url DROP NOT NULL;

-- ── Advisors: storage ─────────────────────────────────────────────────────────
-- advisor-photos: public profile pictures, stored under <user id>/...
-- advisor-files:  files shared inside a job, stored under <job id>/..., readable
--                 only by the founder, the assigned advisor and admins.
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('advisor-photos', 'advisor-photos', true, 5242880),
       ('advisor-files', 'advisor-files', false, 26214400)
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.advisor_file_access(_name text) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE head text := split_part(_name, '/', 1);
BEGIN
  IF head !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN false;
  END IF;
  RETURN public.can_access_advisor_request(head::uuid);
END $$;
REVOKE ALL ON FUNCTION public.advisor_file_access(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.advisor_file_access(text) TO authenticated;

DROP POLICY IF EXISTS "Advisor photos: owner uploads" ON storage.objects;
CREATE POLICY "Advisor photos: owner uploads" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'advisor-photos' AND split_part(name, '/', 1) = auth.uid()::text);
DROP POLICY IF EXISTS "Advisor photos: owner replaces" ON storage.objects;
CREATE POLICY "Advisor photos: owner replaces" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'advisor-photos' AND split_part(name, '/', 1) = auth.uid()::text);
DROP POLICY IF EXISTS "Advisor photos: owner deletes" ON storage.objects;
CREATE POLICY "Advisor photos: owner deletes" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'advisor-photos' AND split_part(name, '/', 1) = auth.uid()::text);
DROP POLICY IF EXISTS "Advisor files: job parties read" ON storage.objects;
CREATE POLICY "Advisor files: job parties read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'advisor-files' AND public.advisor_file_access(name));
DROP POLICY IF EXISTS "Advisor files: job parties upload" ON storage.objects;
CREATE POLICY "Advisor files: job parties upload" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'advisor-files' AND public.advisor_file_access(name));

/** Marks the other side's messages in a job as read by the caller. */
CREATE OR REPLACE FUNCTION public.advisor_messages_mark_read(_request uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); is_adv boolean; n integer;
BEGIN
  IF uid IS NULL OR NOT public.can_access_advisor_request(_request) THEN RETURN 0; END IF;
  SELECT EXISTS (SELECT 1 FROM public.advisor_requests r JOIN public.advisor_profiles a ON a.id = r.advisor_id
                  WHERE r.id = _request AND a.user_id = uid) INTO is_adv;
  IF is_adv THEN
    UPDATE public.advisor_messages SET is_read_by_advisor = true, read_at = coalesce(read_at, now())
     WHERE request_id = _request AND sender_id IS DISTINCT FROM uid AND is_read_by_advisor IS NOT TRUE;
  ELSE
    UPDATE public.advisor_messages SET is_read_by_founder = true, read_at = coalesce(read_at, now())
     WHERE request_id = _request AND sender_id IS DISTINCT FROM uid AND is_read_by_founder IS NOT TRUE;
  END IF;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.advisor_messages_mark_read(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.advisor_messages_mark_read(uuid) TO authenticated;

-- Reviews: the advisor comes from the job (not from the browser), 1–5 stars, and the
-- advisor's average rating is recomputed from real reviews.
CREATE OR REPLACE FUNCTION public.advisor_reviews_fill() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  SELECT advisor_id INTO NEW.advisor_id FROM public.advisor_requests WHERE id = NEW.request_id;
  IF NEW.rating IS NULL OR NEW.rating < 1 OR NEW.rating > 5 THEN RAISE EXCEPTION 'Rating must be 1 to 5 stars'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS advisor_reviews_fill ON public.advisor_reviews;
CREATE TRIGGER advisor_reviews_fill BEFORE INSERT ON public.advisor_reviews
  FOR EACH ROW EXECUTE FUNCTION public.advisor_reviews_fill();

CREATE OR REPLACE FUNCTION public.advisor_reviews_rollup() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE adv uuid := coalesce(NEW.advisor_id, OLD.advisor_id);
BEGIN
  IF adv IS NOT NULL THEN
    UPDATE public.advisor_profiles
       SET avg_rating = (SELECT round(avg(rating)::numeric, 2) FROM public.advisor_reviews WHERE advisor_id = adv)
     WHERE id = adv;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS advisor_reviews_rollup ON public.advisor_reviews;
CREATE TRIGGER advisor_reviews_rollup AFTER INSERT OR UPDATE OR DELETE ON public.advisor_reviews
  FOR EACH ROW EXECUTE FUNCTION public.advisor_reviews_rollup();

-- ── Articles written by advisors ──────────────────────────────────────────────
-- Advisors (and admins) post articles under their own name. Counters and featuring
-- are not theirs to set: views and likes change only through the functions below.
DROP POLICY IF EXISTS "Advisors post articles" ON public.articles;
CREATE POLICY "Advisors post articles" ON public.articles FOR INSERT TO authenticated
  WITH CHECK (posted_by_user_id = auth.uid() AND public.has_role(auth.uid(), 'advisor'));
DROP POLICY IF EXISTS "Authors read own articles" ON public.articles;
CREATE POLICY "Authors read own articles" ON public.articles FOR SELECT TO authenticated
  USING (posted_by_user_id = auth.uid());
DROP POLICY IF EXISTS "Authors edit own articles" ON public.articles;
CREATE POLICY "Authors edit own articles" ON public.articles FOR UPDATE TO authenticated
  USING (posted_by_user_id = auth.uid()) WITH CHECK (posted_by_user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.articles_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(), 'admin')
     OR current_setting('app.article_counter', true) = 'on' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.views_count := 0; NEW.likes_count := 0; NEW.is_featured := false; NEW.deal_id := NULL;
  ELSE
    NEW.views_count := OLD.views_count; NEW.likes_count := OLD.likes_count;
    NEW.is_featured := OLD.is_featured; NEW.deal_id := OLD.deal_id;
    NEW.posted_by_user_id := OLD.posted_by_user_id;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS articles_guard ON public.articles;
CREATE TRIGGER articles_guard BEFORE INSERT OR UPDATE ON public.articles
  FOR EACH ROW EXECUTE FUNCTION public.articles_guard();

DROP POLICY IF EXISTS "Own article likes" ON public.article_likes;
CREATE POLICY "Own article likes" ON public.article_likes FOR SELECT TO authenticated
  USING (user_id = auth.uid());

/** Opens an article: counts the view, returns it with liked_by_me. */
CREATE OR REPLACE FUNCTION public.article_open(_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a public.articles;
BEGIN
  PERFORM set_config('app.article_counter', 'on', true);
  UPDATE public.articles SET views_count = views_count + 1
   WHERE id = _id AND (is_active OR posted_by_user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'))
  RETURNING * INTO a;
  PERFORM set_config('app.article_counter', 'off', true);
  IF a.id IS NULL THEN RETURN NULL; END IF;
  RETURN to_jsonb(a) || jsonb_build_object('liked_by_me',
    auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.article_likes l WHERE l.article_id = _id AND l.user_id = auth.uid()));
END $$;
REVOKE ALL ON FUNCTION public.article_open(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.article_open(uuid) TO anon, authenticated;

/** Like / unlike for the signed-in user. */
CREATE OR REPLACE FUNCTION public.article_like_toggle(_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); liked boolean; n integer;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in to like articles.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.articles WHERE id = _id AND is_active) THEN
    RAISE EXCEPTION 'Article not found.';
  END IF;
  DELETE FROM public.article_likes WHERE article_id = _id AND user_id = uid;
  liked := NOT FOUND;
  IF liked THEN
    INSERT INTO public.article_likes (article_id, user_id) VALUES (_id, uid) ON CONFLICT DO NOTHING;
  END IF;
  PERFORM set_config('app.article_counter', 'on', true);
  UPDATE public.articles SET likes_count = (SELECT count(*) FROM public.article_likes WHERE article_id = _id)
   WHERE id = _id RETURNING likes_count INTO n;
  PERFORM set_config('app.article_counter', 'off', true);
  RETURN jsonb_build_object('liked', liked, 'likes_count', n);
END $$;
REVOKE ALL ON FUNCTION public.article_like_toggle(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.article_like_toggle(uuid) TO authenticated;

-- ── CRM: interactions, templates, warm paths ──────────────────────────────────
DROP POLICY IF EXISTS "Own CRM interactions" ON public.crm_investor_interactions;
CREATE POLICY "Own CRM interactions" ON public.crm_investor_interactions FOR ALL TO authenticated
  USING (entry_id IN (SELECT id FROM public.crm_investor_entries WHERE founder_id IN (SELECT public.my_founder_profile_ids())))
  WITH CHECK (entry_id IN (SELECT id FROM public.crm_investor_entries WHERE founder_id IN (SELECT public.my_founder_profile_ids())));
DROP POLICY IF EXISTS "Own outreach templates" ON public.crm_outreach_templates;
CREATE POLICY "Own outreach templates" ON public.crm_outreach_templates FOR ALL TO authenticated
  USING (founder_id IN (SELECT public.my_founder_profile_ids()))
  WITH CHECK (founder_id IN (SELECT public.my_founder_profile_ids()));
DROP POLICY IF EXISTS "Own investor connections" ON public.investor_connections;
CREATE POLICY "Own investor connections" ON public.investor_connections FOR SELECT TO authenticated
  USING (founder_id IN (SELECT public.my_founder_profile_ids()));
CREATE INDEX IF NOT EXISTS crm_investor_interactions_entry_idx ON public.crm_investor_interactions (entry_id);
CREATE INDEX IF NOT EXISTS crm_outreach_templates_founder_idx ON public.crm_outreach_templates (founder_id);

-- ── Page analytics ────────────────────────────────────────────────────────────
-- One row per browser session (by token) plus one per page view. The token is the
-- browser's own; a session already tied to another account is left alone.
CREATE UNIQUE INDEX IF NOT EXISTS user_sessions_token_uidx ON public.user_sessions (session_token);

CREATE OR REPLACE FUNCTION public.track_page_visit(_token text, _path text, _title text DEFAULT NULL,
  _referrer text DEFAULT NULL, _user_agent text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.user_sessions; uid uuid := auth.uid();
BEGIN
  IF _token IS NULL OR length(_token) < 16 OR length(_token) > 64 OR _path IS NULL THEN RETURN; END IF;
  SELECT * INTO s FROM public.user_sessions WHERE session_token = _token;
  IF s.id IS NULL THEN
    INSERT INTO public.user_sessions (user_id, session_token, user_agent, referrer, entry_page, last_activity, is_bounce)
    VALUES (uid, _token, left(_user_agent, 500), left(_referrer, 500), left(_path, 500), now(), true)
    ON CONFLICT (session_token) DO NOTHING
    RETURNING * INTO s;
    IF s.id IS NULL THEN SELECT * INTO s FROM public.user_sessions WHERE session_token = _token; END IF;
  ELSE
    IF s.user_id IS NOT NULL AND uid IS NOT NULL AND s.user_id <> uid THEN RETURN; END IF;
    UPDATE public.user_sessions
       SET last_activity = now(), is_bounce = false, user_id = coalesce(user_id, uid),
           duration_seconds = extract(epoch FROM now() - created_at)
     WHERE id = s.id;
  END IF;
  INSERT INTO public.page_visits (session_id, path, title) VALUES (s.id, left(_path, 500), left(_title, 300));
END $$;
REVOKE ALL ON FUNCTION public.track_page_visit(text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.track_page_visit(text, text, text, text, text) TO anon, authenticated;

-- ── Accelerator portal ────────────────────────────────────────────────────────
-- Invites are single-use rows (the Python API signed them with the JWT secret).
-- Everything here is read and written by the accelerator Edge Function.
CREATE TABLE IF NOT EXISTS public.cohort_invites (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token       text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  cohort_id   uuid NOT NULL REFERENCES public.cohorts(id) ON DELETE CASCADE,
  email       text NOT NULL,
  role        text NOT NULL DEFAULT 'founder' CHECK (role IN ('founder', 'mentor', 'partner')),
  expires_at  timestamptz NOT NULL,
  accepted_at timestamptz,
  accepted_by uuid,
  created_by  uuid,
  created_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.cohort_invites ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins manage cohort_invites" ON public.cohort_invites;
CREATE POLICY "Admins manage cohort_invites" ON public.cohort_invites FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE INDEX IF NOT EXISTS cohort_invites_cohort_idx ON public.cohort_invites (cohort_id);
CREATE INDEX IF NOT EXISTS cohort_members_user_idx ON public.cohort_members (user_id);
CREATE INDEX IF NOT EXISTS group_sessions_cohort_idx ON public.group_sessions (cohort_id);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'cohorts' AND policyname = 'Admins manage cohorts') THEN
    CREATE POLICY "Admins manage cohorts" ON public.cohorts FOR ALL TO authenticated
      USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'organizations' AND policyname = 'Admins manage organizations') THEN
    CREATE POLICY "Admins manage organizations" ON public.organizations FOR ALL TO authenticated
      USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'cohort_members' AND policyname = 'Admins manage cohort_members') THEN
    CREATE POLICY "Admins manage cohort_members" ON public.cohort_members FOR ALL TO authenticated
      USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'cohort_members' AND policyname = 'Own cohort membership') THEN
    CREATE POLICY "Own cohort membership" ON public.cohort_members FOR SELECT TO authenticated
      USING (user_id = auth.uid());
  END IF;
END $$;

-- ── AI writing help: hourly limit per user (crm-ai) ──────────────────────────
CREATE TABLE IF NOT EXISTS public.ai_usage (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL,
  kind       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read ai_usage" ON public.ai_usage;
CREATE POLICY "Admins read ai_usage" ON public.ai_usage FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));
CREATE INDEX IF NOT EXISTS ai_usage_user_time_idx ON public.ai_usage (user_id, created_at DESC);
