-- ── MyGee does the work: tasks with a yes from the person ────────────────────
-- A task is something MyGee noticed and prepared (gee_tasks): why, on what evidence, a draft
-- where words are needed, and one action. Nothing happens until the person says yes; then the
-- server does it (gee_task_decide) and later writes back what came of it (gee_tasks_settle).
-- Fixed rules pick the tasks (_shared/cohort-core.ts); a model may only help with wording.
-- Limits: 3 open at a time (6 for programme staff), one reminder, and a kind a founder
-- turned down twice (staff: five times) rests for 30 days. Two off switches: cohorts.mygee_on and the admin setting
-- gee_tasks_on. Also here: the test cohort for Admin › Programmes.

CREATE TABLE IF NOT EXISTS public.gee_tasks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  cohort_id   uuid REFERENCES public.cohorts(id) ON DELETE CASCADE,
  startup_id  uuid REFERENCES public.cohort_startups(id) ON DELETE CASCADE,
  audience    text NOT NULL DEFAULT 'founder' CHECK (audience IN ('founder', 'staff')),
  kind        text NOT NULL CHECK (kind ~ '^[a-z_]{3,30}$'),
  source      text NOT NULL DEFAULT 'rule' CHECK (source IN ('rule', 'chat')),
  title       text NOT NULL CHECK (length(title) BETWEEN 3 AND 160),
  reason      text NOT NULL CHECK (length(reason) BETWEEN 3 AND 600),
  draft       text CHECK (draft IS NULL OR length(draft) <= 4000),   -- words the person can change first
  action      jsonb NOT NULL,                -- {type, …}: only types gee_task_decide knows
  yes_label   text NOT NULL CHECK (length(yes_label) BETWEEN 2 AND 40),
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'done', 'declined', 'expired')),
  result      text CHECK (result IS NULL OR length(result) <= 600),
  due_on      date,
  dedupe_key  text NOT NULL UNIQUE CHECK (length(dedupe_key) <= 200),
  reminded_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  decided_at  timestamptz,
  done_at     timestamptz
);
CREATE INDEX IF NOT EXISTS gee_tasks_user_idx ON public.gee_tasks (user_id, status, created_at DESC);
ALTER TABLE public.gee_tasks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gee_tasks FROM anon, authenticated;
GRANT SELECT ON public.gee_tasks TO authenticated;
GRANT ALL ON public.gee_tasks TO service_role;
DROP POLICY IF EXISTS "Own MyGee tasks" ON public.gee_tasks;
CREATE POLICY "Own MyGee tasks" ON public.gee_tasks FOR SELECT TO authenticated USING (user_id = auth.uid());

INSERT INTO public.app_settings (key, value) VALUES ('gee_tasks_on', 'true') ON CONFLICT (key) DO NOTHING;

-- The admin settings, plus gee_tasks_on (otherwise unchanged).
CREATE OR REPLACE FUNCTION public.admin_set_setting(_key text, _value jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  ELSIF _key = 'gee_tasks_on' THEN
    IF jsonb_typeof(_value) <> 'boolean' THEN RAISE EXCEPTION 'On or off' USING ERRCODE = '22023'; END IF;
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
  ELSIF _key = 'ai_prices' THEN
    -- {"groq:openai/gpt-oss-120b": [USD per million input tokens, USD per million output tokens], …}
    IF jsonb_typeof(_value) <> 'object' OR (SELECT count(*) FROM jsonb_object_keys(_value)) > 40
       OR EXISTS (SELECT 1 FROM jsonb_each(_value) e WHERE e.key !~ '^[a-z]+:[A-Za-z0-9._/:-]{1,100}$'
                    OR jsonb_typeof(e.value) <> 'array' OR jsonb_array_length(e.value) <> 2
                    OR EXISTS (SELECT 1 FROM jsonb_array_elements(e.value) n WHERE jsonb_typeof(n) <> 'number' OR n::text::numeric NOT BETWEEN 0 AND 1000)) THEN
      RAISE EXCEPTION 'Prices are "provider:model": [input, output] in USD per million tokens' USING ERRCODE = '22023';
    END IF;
  ELSE
    RAISE EXCEPTION 'Unknown setting %', _key USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.app_settings (key, value, updated_at, updated_by) VALUES (_key, _value, now(), auth.uid())
  ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now(), updated_by = auth.uid();
  RETURN _value;
END $function$;

/* May MyGee offer this kind of thing to this person now? Returns why not, or null. */
CREATE OR REPLACE FUNCTION public.gee_task_blocked(_user uuid, _kind text, _audience text, _cohort uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN coalesce((SELECT value FROM public.app_settings WHERE key = 'gee_tasks_on'), 'true') <> 'true'::jsonb THEN 'off'
    WHEN _cohort IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.cohorts WHERE id = _cohort AND mygee_on AND status = 'live') THEN 'cohort_off'
    WHEN (SELECT count(*) FROM public.gee_tasks WHERE user_id = _user AND audience = _audience AND status = 'open') >= CASE _audience WHEN 'staff' THEN 6 ELSE 3 END THEN 'enough_open'
    WHEN (SELECT count(*) FROM public.gee_tasks WHERE user_id = _user AND kind = _kind AND status = 'declined' AND decided_at > now() - interval '30 days') >= CASE _audience WHEN 'staff' THEN 5 ELSE 2 END THEN 'resting'
  END
$$;

CREATE OR REPLACE FUNCTION public.gee_task_put(_user uuid, _t jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE tid uuid; aud text := coalesce(_t->>'audience', 'founder'); cid uuid := nullif(_t->>'cohort_id', '')::uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('gee_task:' || _user));
  IF EXISTS (SELECT 1 FROM public.gee_tasks WHERE dedupe_key = _t->>'dedupe_key') THEN RETURN NULL; END IF;
  -- something the person asked for in chat isn't MyGee pushing: only the off switch stops it
  IF coalesce(_t->>'source', 'rule') = 'chat' THEN
    IF coalesce((SELECT value FROM public.app_settings WHERE key = 'gee_tasks_on'), 'true') <> 'true'::jsonb THEN RETURN NULL; END IF;
  ELSIF public.gee_task_blocked(_user, _t->>'kind', aud, cid) IS NOT NULL THEN RETURN NULL; END IF;
  INSERT INTO public.gee_tasks (user_id, cohort_id, startup_id, audience, kind, source, title, reason, draft, action, yes_label, due_on, dedupe_key)
  VALUES (_user, cid, nullif(_t->>'startup_id', '')::uuid, aud, _t->>'kind', coalesce(_t->>'source', 'rule'), left(_t->>'title', 160), left(_t->>'reason', 600), left(_t->>'draft', 4000),
          _t->'action', _t->>'yes_label', nullif(_t->>'due_on', '')::date, _t->>'dedupe_key') RETURNING id INTO tid;
  RETURN tid;
END $$;

/* The person's answer. A yes runs the action as that person, through the same checks as if they
   had done it by hand; _edit may change the words, the date or the time, nothing else. */
CREATE OR REPLACE FUNCTION public.gee_task_decide(_actor uuid, _task uuid, _yes boolean, _edit jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t public.gee_tasks; a jsonb; kind0 text; txt text; e public.crm_investor_entries; d date; done boolean := true; said text; made uuid;
BEGIN
  SELECT * INTO t FROM public.gee_tasks WHERE id = _task AND user_id = _actor FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Not found' USING ERRCODE = 'P0002'; END IF;
  IF t.status <> 'open' THEN RETURN to_jsonb(t); END IF;      -- answered twice (two tabs, a double tap): once is enough
  IF NOT _yes THEN
    UPDATE public.gee_tasks SET status = 'declined', decided_at = now() WHERE id = _task RETURNING * INTO t; RETURN to_jsonb(t);
  END IF;
  a := t.action; kind0 := a->>'type'; txt := left(btrim(coalesce(nullif(_edit->>'text', ''), t.draft, '')), 4000);
  CASE kind0
    WHEN 'open' THEN done := false;                            -- the person does it in the tool; settled when the work appears
    WHEN 'follow_up_sent', 'follow_up_on' THEN
      SELECT x.* INTO e FROM public.crm_investor_entries x JOIN public.founder_profiles f ON f.id = x.founder_id WHERE x.id = (a->>'entry_id')::uuid AND f.user_id = _actor;
      IF NOT FOUND THEN RAISE EXCEPTION 'That investor isn''t in your tracker any more' USING ERRCODE = 'P0002'; END IF;
      d := coalesce(nullif(_edit->>'date', ''), a->>'on')::date;
      IF d < current_date OR d > current_date + 366 THEN RAISE EXCEPTION 'Pick a date in the next year' USING ERRCODE = '22023'; END IF;
      IF kind0 = 'follow_up_sent' THEN
        INSERT INTO public.crm_investor_interactions (entry_id, interaction_type, notes, next_follow_up) VALUES (e.id, 'email', 'Follow-up written with MyGee', d);
        UPDATE public.crm_investor_entries SET next_follow_up = d, last_contact = to_char(now() AT TIME ZONE 'Africa/Nairobi', 'YYYY-MM-DD') WHERE id = e.id;
        said := 'Logged in your tracker. Next check with ' || e.name || ': ' || to_char(d, 'FMDD Mon') || '.';
      ELSE
        UPDATE public.crm_investor_entries SET next_follow_up = d WHERE id = e.id;
        said := 'Follow-up with ' || e.name || ' set for ' || to_char(d, 'FMDD Mon') || '.';
      END IF;
    WHEN 'share_report' THEN
      PERFORM public.cohort_share_report(_actor, t.cohort_id, a->>'kind', (a->>'report_id')::uuid, nullif(txt, ''), true);
      said := 'Shared with your programme. You can stop sharing it on My programme.';
    WHEN 'ask_programme' THEN
      PERFORM public.cohort_write(_actor, (a->>'startup_id')::uuid, jsonb_build_object('kind', 'help', 'body', txt)); said := 'Sent to your programme.';
    WHEN 'message' THEN
      IF txt = '' THEN RAISE EXCEPTION 'Write something first' USING ERRCODE = '22023'; END IF;
      PERFORM public.cohort_write(_actor, t.startup_id, jsonb_build_object('kind', 'message', 'body', txt));
      said := 'Sent to ' || (SELECT name FROM public.cohort_startups WHERE id = t.startup_id) || '.';
    WHEN 'session' THEN
      made := public.cohort_save_session(_actor, t.cohort_id, jsonb_build_object('title', a->>'title', 'description', txt, 'kind', 'workshop', 'minutes', 60, 'local', coalesce(nullif(_edit->>'local', ''), a->>'local')));
      said := 'Session added and founders told.';
    ELSE RAISE EXCEPTION 'MyGee can''t do that' USING ERRCODE = '22023';
  END CASE;
  UPDATE public.gee_tasks SET status = CASE WHEN done THEN 'done' ELSE 'accepted' END, decided_at = now(), done_at = CASE WHEN done THEN now() END, result = said,
         draft = CASE WHEN t.draft IS NULL THEN NULL ELSE nullif(txt, '') END WHERE id = _task RETURNING * INTO t;
  RETURN to_jsonb(t);
END $$;

/* What came of it. Work that appeared since closes its task with what changed; anything left
   for 10 days expires quietly. */
CREATE OR REPLACE FUNCTION public.gee_tasks_settle(_user uuid)
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t record; w jsonb; said text; n int := 0; d record; b int;
BEGIN
  FOR t IN SELECT * FROM public.gee_tasks WHERE user_id = _user AND status IN ('open', 'accepted') AND action->>'type' = 'open' AND action ? 'watch' LOOP
    said := NULL; w := t.action->'watch';
    IF w->>'what' = 'milestone' THEN
      SELECT m.title || ': done.' INTO said FROM public.cohort_milestone_results r JOIN public.cohort_milestones m ON m.id = r.milestone_id WHERE r.milestone_id = (w->>'id')::uuid AND r.startup_id = t.startup_id;
    ELSIF w->>'what' = 'note' THEN
      SELECT 'Done: ' || left(body, 200) INTO said FROM public.cohort_notes WHERE id = (w->>'id')::uuid AND done_at IS NOT NULL;
    ELSIF w->>'what' = 'deck' THEN
      SELECT id, health, created_at INTO d FROM public.deck_reviews WHERE user_id = _user AND status = 'done' AND created_at > t.created_at ORDER BY created_at DESC LIMIT 1;
      IF FOUND THEN b := (w->>'score')::int;
        said := CASE WHEN b IS NULL THEN 'New version reviewed: ' || d.health || '.' WHEN d.health > b THEN 'Your deck went from ' || b || ' to ' || d.health || '.' WHEN d.health = b THEN 'New version reviewed. The score stayed at ' || b || '.' ELSE 'New version reviewed: ' || d.health || ', down from ' || b || '. Look at what changed.' END; END IF;
    ELSIF w->>'what' = 'pitch' THEN
      SELECT p.score INTO b FROM public.cohort_pitches(_user) p WHERE p.at > t.created_at ORDER BY p.at DESC LIMIT 1;
      IF FOUND THEN said := 'You practised: ' || b || ' out of 100.'; END IF;
    END IF;
    IF said IS NOT NULL THEN UPDATE public.gee_tasks SET status = 'done', done_at = now(), result = said WHERE id = t.id; n := n + 1; END IF;
  END LOOP;
  UPDATE public.gee_tasks SET status = 'expired' WHERE user_id = _user AND status IN ('open', 'accepted') AND created_at < now() - interval '10 days' AND (due_on IS NULL OR due_on < current_date);
  RETURN n;
END $$;

/* Open tasks first, then what got done in the last two weeks. */
CREATE OR REPLACE FUNCTION public.gee_tasks_list(_user uuid, _audience text, _cohort uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(t) - 'user_id' - 'dedupe_key' - 'reminded_at' ORDER BY (t.status IN ('open', 'accepted')) DESC, coalesce(t.done_at, t.created_at) DESC), '[]')
    FROM (SELECT * FROM public.gee_tasks WHERE user_id = _user AND audience = _audience AND (_cohort IS NULL OR cohort_id = _cohort OR cohort_id IS NULL)
             AND (status IN ('open', 'accepted') OR (status = 'done' AND done_at > now() - interval '14 days')) ORDER BY created_at DESC LIMIT 20) t
$$;

CREATE OR REPLACE FUNCTION public.prune_gee_tasks()
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int; BEGIN DELETE FROM public.gee_tasks WHERE created_at < now() - interval '12 months'; GET DIAGNOSTICS n = ROW_COUNT; RETURN n; END $$;

DO $$ DECLARE f record; BEGIN
  FOR f IN SELECT oid::regprocedure AS sig FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND (proname LIKE 'gee\_task%' OR proname = 'prune_gee_tasks') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.sig); EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig);
  END LOOP;
END $$;

-- ── A test cohort, for checking every screen ─────────────────────────────────
-- Admin › Programmes › Make a test cohort. The people are test accounts (test_accounts): left
-- out of analytics, never able to reach a real advisor, investor or founder. Their scores are
-- made up and the cohort says "Test" everywhere. Making it again starts over.
CREATE OR REPLACE FUNCTION public.guard_test_advisor_request()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.is_test_account(NEW.user_id) OR EXISTS (SELECT 1 FROM public.founder_profiles f WHERE f.id = NEW.founder_id AND public.is_test_account(f.user_id)) THEN
    RAISE EXCEPTION 'Test accounts can''t contact advisors' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_test_advisor_request() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_test_advisor_request ON public.advisor_requests;
CREATE TRIGGER guard_test_advisor_request BEFORE INSERT ON public.advisor_requests FOR EACH ROW EXECUTE FUNCTION public.guard_test_advisor_request();

CREATE OR REPLACE FUNCTION public.guard_test_visibility()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN IF NEW.visible_to_investors AND public.is_test_account(NEW.user_id) THEN NEW.visible_to_investors := false; END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.guard_test_visibility() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_test_visibility ON public.founder_profiles;
CREATE TRIGGER guard_test_visibility BEFORE INSERT OR UPDATE OF visible_to_investors ON public.founder_profiles FOR EACH ROW EXECUTE FUNCTION public.guard_test_visibility();

/* Marks one sign-in as a test account of this kind. Refuses a real person's account. */
CREATE OR REPLACE FUNCTION public.cohort_test_account(_uid uuid, _kind text, _name text, _by uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_test_account(_uid) AND NOT (public.account_unused(_uid) AND EXISTS (SELECT 1 FROM auth.users WHERE id = _uid AND created_at > now() - interval '10 minutes')) THEN RAISE EXCEPTION 'That email belongs to a real account' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.test_accounts (user_id, kind, created_by) VALUES (_uid, _kind, _by) ON CONFLICT (user_id) DO UPDATE SET kind = EXCLUDED.kind;
  INSERT INTO public.analytics_excluded (user_id, note) VALUES (_uid, 'test: ' || _kind) ON CONFLICT (user_id) DO NOTHING;
  UPDATE public.profiles SET full_name = _name WHERE id = _uid;
  DELETE FROM public.user_roles WHERE user_id = _uid AND role <> 'admin';
  INSERT INTO public.user_roles (user_id, role) VALUES (_uid, CASE WHEN _kind = 'Cohort founder' THEN 'founder' ELSE 'programme' END::public.app_role) ON CONFLICT DO NOTHING;
END $$;

/* _p: {admin, mentor, founders: [6 ids]}. Six startups in different places: ahead, steady, stuck
   on the same slide, quiet, asking for help, and one that shares nothing. */
CREATE OR REPLACE FUNCTION public.cohort_test_seed(_actor uuid, _p jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid; old uuid; ad uuid := (_p->>'admin')::uuid; me uuid := (_p->>'mentor')::uuid; f uuid[]; u uuid; i int; sid uuid; sids uuid[] := '{}'; s0 date; k uuid; fp uuid; x int; j int; eid uuid; sess uuid; rid uuid;
  nm text[] := ARRAY['Test Shamba Credit', 'Test AfyaLink', 'Test Soko Cart', 'Test Maji Meter', 'Test Darasa', 'Test Jua Grid'];
  sec text[] := ARRAY['Fintech', 'Healthtech', 'E-commerce', 'Climate/Cleantech', 'Edtech', 'Climate/Cleantech'];
  decks int[][] := ARRAY[[48, 61, 74], [52, 58, 0], [41, 43, 44], [55, 0, 0], [46, 50, 0], [60, 66, 0]];
  pitch int[] := ARRAY[51, 57, 38, 49, 44, 62]; inv int[] := ARRAY[14, 9, 6, 2, 7, 12];
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _actor AND role = 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  SELECT array_agg(v::uuid) INTO f FROM jsonb_array_elements_text(_p->'founders') v;
  IF array_length(f, 1) <> 6 OR EXISTS (SELECT 1 FROM unnest(f || ad || me) z WHERE NOT public.is_test_account(z)) THEN RAISE EXCEPTION 'Test accounts only' USING ERRCODE = '22023'; END IF;
  FOR old IN SELECT DISTINCT c.id FROM public.cohorts c JOIN public.cohort_members m ON m.cohort_id = c.id WHERE c.is_test AND m.user_id = ANY (f || ad || me) LOOP PERFORM public.cohort_delete(_actor, old); END LOOP;
  DELETE FROM public.deck_reviews WHERE user_id = ANY (f); DELETE FROM public.simulation_sessions WHERE user_id = ANY (f);
  DELETE FROM public.crm_investor_entries WHERE founder_id IN (SELECT id FROM public.founder_profiles WHERE user_id = ANY (f)); DELETE FROM public.crm_stage_events WHERE user_id = ANY (f);
  DELETE FROM public.gee_tasks WHERE user_id = ANY (f || ad || me); DELETE FROM public.notifications WHERE user_id = ANY (f || ad || me);

  s0 := (now() AT TIME ZONE 'Africa/Nairobi')::date - 40;     -- just before halfway of 12 weeks
  cid := public.cohort_create(_actor, jsonb_build_object('hub', 'Test Hub', 'name', 'Test cohort', 'start_date', s0, 'end_date', s0 + 83, 'about', 'A test cohort with made-up people and scores, for checking how everything works.', 'require_two_step', false, 'is_test', true));
  UPDATE public.cohorts SET status = 'live' WHERE id = cid;
  INSERT INTO public.cohort_members (cohort_id, user_id, role, credits_consumed, joined_at) VALUES (cid, ad, 'admin', 0, s0 - 5), (cid, me, 'mentor', 0, s0 - 3);
  SELECT id INTO k FROM public.cohort_checkpoints WHERE cohort_id = cid AND key = 'baseline';
  FOR i IN 1..6 LOOP
    u := f[i];
    INSERT INTO public.cohort_startups (cohort_id, name) VALUES (cid, nm[i]) RETURNING id INTO sid; sids := sids || sid;
    INSERT INTO public.founder_profiles (user_id) VALUES (u) ON CONFLICT (user_id) DO NOTHING;
    UPDATE public.founder_profiles SET startup_name = nm[i], sector = sec[i], stage = 'pre_seed', country = (ARRAY['Kenya', 'Uganda', 'Nigeria', 'Kenya', 'Ghana', 'Rwanda'])[i], business_model = 'b2b', target_raise_usd = 250000 WHERE user_id = u RETURNING id INTO fp;
    UPDATE public.profiles SET sector = sec[i], stage = 'pre_seed' WHERE id = u;
    INSERT INTO public.founder_goals (user_id, goal, win_30d, raising_status) VALUES (u, 'raise_first', 'deck_ready', 'soon') ON CONFLICT (user_id) DO NOTHING;
    INSERT INTO public.cohort_members (cohort_id, user_id, role, startup_id, credits_consumed, joined_at) VALUES (cid, u, 'founder', sid, 0, s0 - 2);
    INSERT INTO public.billing_passes (user_id, product_id, starts_at, ends_at, allowances, used, cohort_startup_id)
      SELECT u, 'cohort_pilot', s0, s0 + 84, c.allowances, jsonb_build_object('deck', (SELECT count(*) FROM generate_series(1, 3) z WHERE decks[i][z] > 0), 'meeting', 1), sid FROM public.cohorts c WHERE c.id = cid;
    INSERT INTO public.cohort_sharing (cohort_id, user_id, scope, shared, created_at) SELECT cid, u, z, i <> 6, s0 - 2 FROM unnest(ARRAY['progress', 'tracker', 'numbers']) z;
    FOR x IN 1..3 LOOP CONTINUE WHEN decks[i][x] = 0;
      INSERT INTO public.deck_reviews (user_id, title, file_name, stage, version, page_count, slides, result, health, status, created_at)
      VALUES (u, nm[i] || ' deck (test)', 'test-deck.pdf', 'pre_seed', x, 3, '[{"n":1,"text":"Test slide: problem","words":3,"portrait":false,"thumb":null},{"n":2,"text":"Test slide: solution","words":3,"portrait":false,"thumb":null},{"n":3,"text":"Test slide: team","words":3,"portrait":false,"thumb":null}]',
        jsonb_build_object('schema', 1, 'stage', 'pre_seed', 'health', decks[i][x], 'required', '[]'::jsonb, 'compare', NULL, 'previous_health', NULL, 'ask', NULL,
          'format', '{"is_deck":true,"reasons":[],"warnings":[],"unreadable":[],"walls":[]}'::jsonb,
          'cards', '[{"n":1,"jobs":["problem"],"verdict":"works","doing":"Names the problem and who has it.","pushbacks":[],"edits":[],"missing":[]},{"n":2,"jobs":["solution"],"verdict":"fix","doing":"Shows the product.","pushbacks":[{"question":"Why will customers switch to you?","why":"They have a way of doing this today."}],"edits":[],"missing":[]},{"n":3,"jobs":["team"],"verdict":"works","doing":"Shows why this team.","pushbacks":[],"edits":[],"missing":[]}]'::jsonb,
          'map', jsonb_build_object('crammed', '[]'::jsonb, 'rows', (SELECT jsonb_agg(jsonb_build_object('job', q.j, 'label', q.l, 'status', CASE WHEN q.m THEN 'missing' ELSE 'present' END, 'slides', CASE WHEN q.m THEN '[]'::jsonb ELSE '[1]'::jsonb END))
             FROM (VALUES ('problem', 'Problem', false), ('solution', 'Solution', false), ('team', 'Team', false), ('traction', 'Traction', x = 1 OR i = 3), ('competition', 'Competition', (x < 3 AND i <> 2) OR i = 3), ('ask', 'The ask', x = 1)) q(j, l, m))),
          'deck', '{"verdict":"Made-up test review: a clear problem, thin proof.","top_changes":[{"slide":2,"change":"Show one customer result next to the product.","why":"Investors believe results more than features."}],"consistency":[],"drafts":[]}'::jsonb),
        decks[i][x], 'done', (s0 + (ARRAY[3, 17, 33])[x])::timestamptz + interval '9 hours');
    END LOOP;
    INSERT INTO public.simulation_sessions (founder_id, user_id, persona_id, difficulty, status, overall_score, score, created_at, updated_at, persona, cohort_checkpoint_id, reasoning_state)
    VALUES (fp, u, 'cohort-checkpoint', 'medium', 'completed', pitch[i], pitch[i], (s0 + 6)::timestamptz + interval '9 hours', (s0 + 6)::timestamptz + interval '10 hours', '{"name":"Test investor","firm":"an early-stage Africa fund"}', k,
      jsonb_build_object('engine', 'v2', '_report_status', 'completed', '_report', jsonb_build_object('engine', 'v2', 'score', pitch[i], 'coverage', 80, 'outcome', 'Not yet', 'outcome_reason', 'Made-up test debrief.', 'headline', 'Made-up test debrief', 'stage', 'pre_seed', 'difficulty', 'medium', 'mode', 'real',
        'ic_memo', '{"summary":"Made-up test debrief: the problem was clear, the numbers were not."}'::jsonb, 'practice_focus', 'Your numbers', 'key_moments', '[]'::jsonb, 'contradictions', '[]'::jsonb, 'answers', '[]'::jsonb, 'persona', '{"name":"Test investor","firm":"an early-stage Africa fund"}'::jsonb,
        'dimensions', jsonb_build_array(jsonb_build_object('key', 'market', 'label', 'Market', 'weight', 20, 'score', pitch[i] + 12, 'status', 'covered', 'feedback', ''), jsonb_build_object('key', 'unit_economics', 'label', 'Unit economics', 'weight', 20, 'score', pitch[i] - 14, 'status', 'gap', 'feedback', '')),
        'next_meeting_prep', '["What does it cost you to win one customer?"]'::jsonb)));
    FOR j IN 1..inv[i] LOOP
      INSERT INTO public.crm_investor_entries (founder_id, name, organization, stage_id, created_at, next_follow_up)
      VALUES (fp, 'Test Investor ' || j, 'Test Fund ' || j, CASE WHEN j <= inv[i] / 4 THEN 'first-call' WHEN j <= inv[i] / 2 THEN 'outreach' ELSE 'lead' END, s0 + 10, CASE WHEN j = 1 AND i IN (1, 2) THEN current_date - 1 END) RETURNING id INTO eid;
      UPDATE public.crm_stage_events SET created_at = s0 + 10 + j WHERE entry_id = eid;
    END LOOP;
    INSERT INTO public.cohort_milestone_results (milestone_id, startup_id, done_at) SELECT m.id, sid, s0 + 4 FROM public.cohort_milestones m WHERE m.cohort_id = cid AND m.kind = 'dna' AND i <> 4;
    IF i <> 4 THEN INSERT INTO public.cohort_numbers (cohort_id, startup_id, point, submitted_by, currency, monthly_revenue, customers, jobs_full, jobs_part, raised_equity, raised_debt, raised_grant, created_at)
      VALUES (cid, sid, 'baseline', u, 'USD', 400 * i, 30 * i, 1 + i, i, 0, 0, 0, s0 + 8); END IF;
  END LOOP;
  INSERT INTO public.cohort_assignments (cohort_id, startup_id, mentor_id, created_by) VALUES (cid, sids[1], me, ad), (cid, sids[3], me, ad);
  INSERT INTO public.group_sessions (cohort_id, created_by, title, description, session_type, scheduled_at, duration_minutes, meeting_link, status) VALUES
    (cid, ad, 'Test workshop: telling your story', 'A made-up past session.', 'workshop', (s0 + 14)::timestamptz + interval '8 hours', 90, NULL, 'scheduled') RETURNING id INTO sess;
  INSERT INTO public.group_session_attendees (session_id, user_id, reply, attendance, attended, marked_by, marked_at) SELECT sess, f[z], 'going', CASE WHEN z = 4 THEN 'absent' WHEN z = 2 THEN 'late' ELSE 'present' END, z <> 4, ad, s0 + 14 FROM generate_series(1, 6) z;
  INSERT INTO public.group_sessions (cohort_id, created_by, title, description, session_type, scheduled_at, duration_minutes, meeting_link, status)
    VALUES (cid, ad, 'Test office hours', 'Bring one question.', 'office_hours', (((now() AT TIME ZONE 'Africa/Nairobi')::date + 1) + time '10:00') AT TIME ZONE 'Africa/Nairobi', 60, 'https://example.com/test-meeting', 'scheduled');
  INSERT INTO public.cohort_notes (cohort_id, startup_id, author_id, kind, body, due_on, created_at) VALUES
    (cid, sids[1], me, 'note', 'Strong progress. The proof slide is much better than last time.', NULL, now() - interval '5 days'),
    (cid, sids[1], me, 'action', 'Send the short version of the deck to two investors from your tracker.', current_date + 4, now() - interval '5 days'),
    (cid, sids[3], me, 'action', 'Add a competition slide before the next review.', current_date - 2, now() - interval '9 days'),
    (cid, sids[5], f[5], 'help', 'I don''t know how to answer when investors ask about our margins.', NULL, now() - interval '1 day');
  SELECT id INTO rid FROM public.deck_reviews WHERE user_id = f[1] ORDER BY created_at DESC LIMIT 1;
  INSERT INTO public.cohort_report_shares (cohort_id, startup_id, user_id, kind, report_id, note) VALUES (cid, sids[1], f[1], 'deck', rid, 'Is the proof slide clear now?');
  PERFORM public.cohort_sync(cid);
  UPDATE public.cohort_milestone_results r SET done_at = least(now(), m.due_on::timestamptz - interval '1 day') FROM public.cohort_milestones m WHERE m.id = r.milestone_id AND m.cohort_id = cid;
  DELETE FROM public.cohort_attention_marks WHERE startup_id = ANY (sids);
  RETURN cid;
END $$;
DO $$ DECLARE f record; BEGIN
  FOR f IN SELECT oid::regprocedure AS sig FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname LIKE 'cohort\_test\_%' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.sig); EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig);
  END LOOP;
END $$;

-- ── Schedules (Nairobi is UTC+3) ─────────────────────────────────────────────
DO $$
DECLARE
  jobs text[][] := ARRAY[
    ARRAY['cohort-jobs-daily',  '37 4 * * *', 'daily'],     -- 07:37: session reminders, one nudge, settling
    ARRAY['cohort-jobs-weekly', '7 5 * * 1',  'weekly'],    -- Monday 08:07: the founder's plan, the programme's brief
    ARRAY['cohort-jobs-friday', '7 13 * * 5', 'friday']];   -- Friday 16:07: what moved
  j text[];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('gee-tasks-prune') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'gee-tasks-prune');
    PERFORM cron.schedule('gee-tasks-prune', '53 0 * * *', 'SELECT public.prune_gee_tasks()');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') OR NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     OR to_regclass('vault.decrypted_secrets') IS NULL OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'cron_secret')
     OR NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'project_url') THEN
    RAISE NOTICE 'cohort-jobs schedules skipped: pg_cron/pg_net/vault secrets not available'; RETURN;
  END IF;
  FOREACH j SLICE 1 IN ARRAY jobs LOOP
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = j[1]) THEN PERFORM cron.unschedule(j[1]); END IF;
    PERFORM cron.schedule(j[1], j[2], format($job$
      SELECT net.http_post(
        url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'project_url') || '/functions/v1/cohort-jobs',
        headers := jsonb_build_object('Content-Type', 'application/json',
          'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret')),
        body := jsonb_build_object('job', %L),
        timeout_milliseconds := 150000);
    $job$, j[3]));
  END LOOP;
END $$;
