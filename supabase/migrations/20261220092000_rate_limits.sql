-- ── Rate limits (audit #8, #12, #27) ─────────────────────────────────────────
-- One limiter for the whole app: rl_hit(key, limit, window) records a hit and
-- says whether it is allowed. A per-key lock makes "count, then insert" safe
-- when two requests arrive together (the race the audit describes).
-- Used by Edge Functions (service role) and by the public analytics functions
-- below, which now cap each visitor's address.
-- Rollback: drop rl_hit/client_ip/rate_limit_hits; re-run the previous
-- definitions of the five functions from their original migrations.

CREATE TABLE IF NOT EXISTS public.rate_limit_hits (
  key text NOT NULL,
  at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rate_limit_hits_key_at ON public.rate_limit_hits (key, at DESC);
ALTER TABLE public.rate_limit_hits ENABLE ROW LEVEL SECURITY;  -- no policies: functions only

CREATE OR REPLACE FUNCTION public.rl_hit(_key text, _limit integer, _window_seconds integer)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE n integer;
BEGIN
  IF _key IS NULL OR _limit IS NULL OR _limit < 1 THEN RETURN true; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('rl:' || _key, 0));
  SELECT count(*) INTO n FROM public.rate_limit_hits
   WHERE key = _key AND at > now() - make_interval(secs => _window_seconds);
  IF n >= _limit THEN RETURN false; END IF;
  INSERT INTO public.rate_limit_hits (key) VALUES (_key);
  RETURN true;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.rl_hit(text, integer, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rl_hit(text, integer, integer) TO service_role;

-- The caller's address, as the API gateway passed it on.
CREATE OR REPLACE FUNCTION public.client_ip()
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT coalesce(
    nullif(trim(split_part(coalesce(
      current_setting('request.headers', true)::json ->> 'cf-connecting-ip',
      current_setting('request.headers', true)::json ->> 'x-real-ip',
      current_setting('request.headers', true)::json ->> 'x-forwarded-for'), ',', 1)), ''),
    'unknown');
$$;

-- Who is calling, for limits: the signed-in user, else the address.
CREATE OR REPLACE FUNCTION public.rl_who()
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public
AS $$ SELECT coalesce('u:' || auth.uid()::text, 'ip:' || public.client_ip()); $$;

-- ── Analytics: no more than a busy real visitor would send ──────────────────
CREATE OR REPLACE FUNCTION public.track_event(_token text, _event text, _props jsonb DEFAULT '{}'::jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _event IS NULL OR _event !~ '^[a-z][a-z0-9_]{1,48}$' THEN RETURN; END IF;
  IF NOT public.rl_hit('ev:' || public.rl_who(), 300, 3600) THEN RETURN; END IF;
  IF _token IS NOT NULL AND (length(_token) < 16 OR length(_token) > 64) THEN _token := NULL; END IF;
  IF _props IS NULL OR jsonb_typeof(_props) <> 'object' OR length(_props::text) > 2000 THEN _props := '{}'::jsonb; END IF;
  INSERT INTO public.funnel_events (session_token, user_id, event, props) VALUES (_token, auth.uid(), _event, _props);
END;
$$;

CREATE OR REPLACE FUNCTION public.track_page_visit(_token text, _path text, _title text DEFAULT NULL,
  _referrer text DEFAULT NULL, _user_agent text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s public.user_sessions; uid uuid := auth.uid(); prev_id uuid; prev_at timestamptz;
BEGIN
  IF _token IS NULL OR length(_token) < 16 OR length(_token) > 64 OR _path IS NULL THEN RETURN; END IF;
  IF NOT public.rl_hit('pv:' || public.rl_who(), 300, 3600) THEN RETURN; END IF;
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
  SELECT id, created_at INTO prev_id, prev_at FROM public.page_visits
   WHERE session_id = s.id ORDER BY created_at DESC LIMIT 1;
  IF prev_id IS NOT NULL THEN
    UPDATE public.page_visits
       SET time_spent_seconds = least(extract(epoch FROM now() - prev_at), 1800)
     WHERE id = prev_id AND coalesce(time_spent_seconds, 0) = 0;
  END IF;
  INSERT INTO public.page_visits (session_id, path, title) VALUES (s.id, left(_path, 500), left(_title, 300));
END;
$$;

-- A WhatsApp link click counts once per visitor per post per day.
CREATE OR REPLACE FUNCTION public.wa_click(_code text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _code IS NULL OR _code !~ '^[0-9a-f]{8}$' THEN RETURN; END IF;
  IF NOT public.rl_hit('wa:' || _code || ':' || public.rl_who(), 1, 86400) THEN RETURN; END IF;
  UPDATE public.whatsapp_posts SET clicks = clicks + 1
   WHERE left(id::text, 8) = _code AND created_at > now() - interval '60 days';
END;
$$;

-- An article view counts once per reader per article every 6 hours.
CREATE OR REPLACE FUNCTION public.article_open(_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a public.articles;
BEGIN
  SELECT * INTO a FROM public.articles
   WHERE id = _id AND (is_active OR posted_by_user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
  IF a.id IS NULL THEN RETURN NULL; END IF;
  IF public.rl_hit('art:' || _id::text || ':' || public.rl_who(), 1, 21600) THEN
    PERFORM set_config('app.article_counter', 'on', true);
    UPDATE public.articles SET views_count = views_count + 1 WHERE id = _id RETURNING * INTO a;
    PERFORM set_config('app.article_counter', 'off', true);
  END IF;
  RETURN to_jsonb(a) || jsonb_build_object('liked_by_me',
    auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.article_likes l WHERE l.article_id = _id AND l.user_id = auth.uid()));
END;
$$;

GRANT EXECUTE ON FUNCTION public.track_event(text, text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.track_page_visit(text, text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wa_click(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.article_open(uuid) TO anon, authenticated;

-- ── Free investor unlock: one at a time per founder ─────────────────────────
-- Two clicks at the same moment could both see "no free unlock used today".
CREATE OR REPLACE FUNCTION public.billing_unlock_investor(_key text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); pid uuid; until timestamptz; free_used int;
BEGIN
  IF uid IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'auth_required'); END IF;
  IF _key IS NULL OR length(_key) > 200 THEN RETURN jsonb_build_object('ok', false, 'reason', 'bad_request'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('unlock:' || uid::text, 0));
  SELECT expires_at INTO until FROM public.billing_unlocks WHERE user_id = uid AND investor_key = _key AND expires_at > now() ORDER BY expires_at DESC LIMIT 1;
  IF FOUND THEN RETURN jsonb_build_object('ok', true, 'source', 'already', 'until', until); END IF;
  pid := public.billing_take(uid, 'investor');
  IF pid IS NOT NULL THEN
    SELECT ends_at INTO until FROM public.billing_passes WHERE id = pid;
    INSERT INTO public.billing_unlocks (user_id, investor_key, source, pass_id, expires_at) VALUES (uid, _key, 'pass', pid, until);
    INSERT INTO public.billing_usage (user_id, feature, unit, pass_id) VALUES (uid, 'investor', 'investor', pid);
    RETURN jsonb_build_object('ok', true, 'source', 'pass', 'until', until);
  END IF;
  SELECT count(*) INTO free_used FROM public.billing_unlocks WHERE user_id = uid AND source = 'free' AND created_at > now() - interval '24 hours';
  IF free_used < 1 THEN
    INSERT INTO public.billing_unlocks (user_id, investor_key, source, expires_at) VALUES (uid, _key, 'free', now() + interval '24 hours')
      RETURNING expires_at INTO until;
    RETURN jsonb_build_object('ok', true, 'source', 'free', 'until', until);
  END IF;
  RETURN jsonb_build_object('ok', false, 'reason', 'no_allowance');
END;
$$;
GRANT EXECUTE ON FUNCTION public.billing_unlock_investor(text) TO authenticated;

-- Old limiter rows are cleared nightly (the longest window is one day).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'rate-limit-cleanup';
    PERFORM cron.schedule('rate-limit-cleanup', '23 2 * * *',
      $job$DELETE FROM public.rate_limit_hits WHERE at < now() - interval '2 days'$job$);
  END IF;
END $$;
