-- ── Hub and accelerator cohorts, part 1: join ────────────────────────────────
-- What it adds: a history of tracker moves; cohorts with a status, startups (teams of up
-- to 3), hashed invites, sharing choices, one cohort package per startup; one access rule
-- (cohort_can) used by everything that reads or writes a cohort.
-- Every cohort_* function here takes the person as _actor and is callable by the server
-- only (Edge Function `accelerator`, which has checked the sign-in). Browsers can't.
-- Nothing a founder does is shown to their programme until they switch it on
-- (cohort_sharing); switching it off hides it again at once.
-- Roll back: drop the cohort_* tables and functions; restore billing_take and
-- gee_account_state from 20261212090000 / 20261229090000.

-- ── 0. Tracker moves, so progress over time can be counted ───────────────────
-- No investor name is kept here: only which entry moved, from where to where, and when.
CREATE TABLE IF NOT EXISTS public.crm_stage_events (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entry_id   uuid NOT NULL,                 -- not a foreign key: the move outlives the entry
  from_stage text,
  to_stage   text NOT NULL,                 -- 'removed' when the entry was deleted
  backfilled boolean NOT NULL DEFAULT false, -- true = the stage it was in when history began
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_stage_events_user_idx ON public.crm_stage_events (user_id, created_at);
CREATE INDEX IF NOT EXISTS crm_stage_events_entry_idx ON public.crm_stage_events (entry_id, created_at);
ALTER TABLE public.crm_stage_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Own tracker moves" ON public.crm_stage_events;
CREATE POLICY "Own tracker moves" ON public.crm_stage_events FOR SELECT TO authenticated USING (user_id = auth.uid());
REVOKE ALL ON public.crm_stage_events FROM anon, authenticated;
GRANT SELECT ON public.crm_stage_events TO authenticated;
GRANT ALL ON public.crm_stage_events TO service_role;

CREATE OR REPLACE FUNCTION public.log_crm_stage_move()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.stage_id IS NOT DISTINCT FROM OLD.stage_id THEN RETURN NULL; END IF;
  SELECT f.user_id INTO uid FROM public.founder_profiles f WHERE f.id = coalesce(NEW.founder_id, OLD.founder_id);
  -- the account itself is being deleted: nothing to log
  IF uid IS NULL OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id = uid) THEN RETURN NULL; END IF;
  INSERT INTO public.crm_stage_events (user_id, entry_id, from_stage, to_stage)
  VALUES (uid, coalesce(NEW.id, OLD.id), CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.stage_id END,
          CASE WHEN TG_OP = 'DELETE' THEN 'removed' ELSE NEW.stage_id END);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.log_crm_stage_move() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS log_crm_stage_move ON public.crm_investor_entries;
CREATE TRIGGER log_crm_stage_move AFTER INSERT OR DELETE OR UPDATE OF stage_id ON public.crm_investor_entries
  FOR EACH ROW EXECUTE FUNCTION public.log_crm_stage_move();

INSERT INTO public.crm_stage_events (user_id, entry_id, to_stage, backfilled, created_at)
SELECT f.user_id, e.id, e.stage_id, true, coalesce(e.created_at, now())
  FROM public.crm_investor_entries e JOIN public.founder_profiles f ON f.id = e.founder_id
 WHERE EXISTS (SELECT 1 FROM auth.users u WHERE u.id = f.user_id);

/* How far along a stage is: 1 listed, 2 contacted, 3 met, 4 due diligence, 5 term sheet, 6 closed.
   A stage the founder made up themselves counts as listed only: we don't guess what it means. */
CREATE OR REPLACE FUNCTION public.crm_stage_rank(_stage text)
RETURNS int LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE _stage WHEN 'removed' THEN 0 WHEN 'outreach' THEN 2 WHEN 'first-call' THEN 3
    WHEN 'due-diligence' THEN 4 WHEN 'term-sheet' THEN 5 WHEN 'closed' THEN 6 ELSE 1 END
$$;

/* Tracker counts for a founder as they stood at _at: the furthest each investor had got. */
CREATE OR REPLACE FUNCTION public.crm_counts_at(_user uuid, _at timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH e AS (
    SELECT entry_id, max(crm_stage_rank(to_stage)) AS far, bool_or(to_stage = 'removed') AS gone
      FROM public.crm_stage_events WHERE user_id = _user AND created_at <= _at GROUP BY entry_id)
  SELECT jsonb_build_object('listed', count(*), 'contacted', count(*) FILTER (WHERE far >= 2), 'met', count(*) FILTER (WHERE far >= 3),
           'term_sheets', count(*) FILTER (WHERE far >= 5), 'closed', count(*) FILTER (WHERE far >= 6))
    FROM e WHERE NOT gone
$$;
REVOKE ALL ON FUNCTION public.crm_counts_at(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_counts_at(uuid, timestamptz) TO service_role;

-- ── 1. Tables ────────────────────────────────────────────────────────────────
ALTER TABLE public.organizations
  ALTER COLUMN credit_pool SET DEFAULT 0, ALTER COLUMN credit_limit_per_founder SET DEFAULT 0,  -- retired: packages replaced the pool
  ADD COLUMN IF NOT EXISTS country text,
  ADD COLUMN IF NOT EXISTS contact_email text;

ALTER TABLE public.cohorts ALTER COLUMN start_date TYPE date, ALTER COLUMN end_date TYPE date;
ALTER TABLE public.cohorts
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'live', 'ended', 'archived')),
  ADD COLUMN IF NOT EXISTS time_zone text NOT NULL DEFAULT 'Africa/Nairobi',
  ADD COLUMN IF NOT EXISTS about text CHECK (about IS NULL OR length(about) <= 1000),
  ADD COLUMN IF NOT EXISTS max_startups int NOT NULL DEFAULT 25 CHECK (max_startups BETWEEN 1 AND 100),
  ADD COLUMN IF NOT EXISTS allowances jsonb NOT NULL DEFAULT '{"deck":6,"meeting":16,"investor":20,"dna":2,"gee":10}',
  ADD COLUMN IF NOT EXISTS access_days int NOT NULL DEFAULT 90 CHECK (access_days BETWEEN 0 AND 365),
  ADD COLUMN IF NOT EXISTS require_two_step boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS mygee_on boolean NOT NULL DEFAULT true,   -- the switch that stops MyGee's cohort work
  ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS created_by uuid,
  ADD COLUMN IF NOT EXISTS ended_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.cohorts ADD CONSTRAINT cohorts_dates_check CHECK (end_date > start_date AND end_date - start_date <= 400);

CREATE TABLE IF NOT EXISTS public.cohort_startups (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cohort_id  uuid NOT NULL REFERENCES public.cohorts(id) ON DELETE CASCADE,
  name       text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS cohort_startups_name_idx ON public.cohort_startups (cohort_id, lower(btrim(name)));

UPDATE public.cohort_members SET role = 'admin' WHERE role = 'partner';
ALTER TABLE public.cohort_members
  ALTER COLUMN credits_consumed SET DEFAULT 0,
  ADD COLUMN IF NOT EXISTS startup_id uuid REFERENCES public.cohort_startups(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS invited_by uuid,
  ADD COLUMN IF NOT EXISTS left_at timestamptz;
ALTER TABLE public.cohort_members ADD CONSTRAINT cohort_members_role_check CHECK (role IN ('founder', 'mentor', 'admin'));
CREATE INDEX IF NOT EXISTS cohort_members_startup_idx ON public.cohort_members (startup_id);

-- Invites: only the SHA-256 of the link's secret is stored, so reading the table opens nothing.
ALTER TABLE public.cohort_invites DROP CONSTRAINT IF EXISTS cohort_invites_role_check;
UPDATE public.cohort_invites SET role = 'admin' WHERE role = 'partner';
ALTER TABLE public.cohort_invites
  ADD CONSTRAINT cohort_invites_role_check CHECK (role IN ('founder', 'mentor', 'admin')),
  ADD COLUMN IF NOT EXISTS token_hash text,
  ADD COLUMN IF NOT EXISTS startup_id uuid REFERENCES public.cohort_startups(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS full_name text,
  ADD COLUMN IF NOT EXISTS sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS send_count int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_error text,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;
UPDATE public.cohort_invites SET token_hash = encode(sha256(convert_to(token, 'UTF8')), 'hex') WHERE token_hash IS NULL;
ALTER TABLE public.cohort_invites ALTER COLUMN token_hash SET NOT NULL, DROP COLUMN token;
CREATE UNIQUE INDEX IF NOT EXISTS cohort_invites_hash_idx ON public.cohort_invites (token_hash);
CREATE UNIQUE INDEX IF NOT EXISTS cohort_invites_open_idx ON public.cohort_invites (cohort_id, lower(email)) WHERE accepted_at IS NULL AND cancelled_at IS NULL;

-- What each founder shows their programme. Append-only: the newest row per scope counts, and
-- the history proves what was agreed, when, and to which wording.
CREATE TABLE IF NOT EXISTS public.cohort_sharing (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cohort_id  uuid NOT NULL REFERENCES public.cohorts(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scope      text NOT NULL CHECK (scope IN ('progress', 'tracker', 'numbers')),
  shared     boolean NOT NULL,
  wording    int NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cohort_sharing_idx ON public.cohort_sharing (cohort_id, user_id, scope, id DESC);

CREATE TABLE IF NOT EXISTS public.cohort_assignments (
  cohort_id  uuid NOT NULL REFERENCES public.cohorts(id) ON DELETE CASCADE,
  startup_id uuid NOT NULL REFERENCES public.cohort_startups(id) ON DELETE CASCADE,
  mentor_id  uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (startup_id, mentor_id)
);

-- Every time programme staff open a startup or a shared report. The founder can see it.
CREATE TABLE IF NOT EXISTS public.cohort_access_log (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cohort_id  uuid NOT NULL REFERENCES public.cohorts(id) ON DELETE CASCADE,
  startup_id uuid REFERENCES public.cohort_startups(id) ON DELETE CASCADE,
  actor      uuid NOT NULL,
  what       text NOT NULL CHECK (length(what) <= 60),
  report_id  uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cohort_access_log_idx ON public.cohort_access_log (startup_id, created_at DESC);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['cohort_startups', 'cohort_sharing', 'cohort_assignments', 'cohort_access_log'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;
GRANT SELECT ON public.cohort_sharing TO authenticated;   -- own choices (also reaches "download my data")
DROP POLICY IF EXISTS "Own sharing choices" ON public.cohort_sharing;
CREATE POLICY "Own sharing choices" ON public.cohort_sharing FOR SELECT TO authenticated USING (user_id = auth.uid());

-- ── 2. The one access rule ───────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.cohort_today(_cohort uuid)
RETURNS date LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (now() AT TIME ZONE coalesce((SELECT time_zone FROM public.cohorts WHERE id = _cohort), 'Africa/Nairobi'))::date
$$;

/* May this person do this in this cohort (and, where it matters, with this startup)?
     member   anyone in the cohort who hasn't left
     staff    programme admins and mentors
     manage   programme admins, while the cohort is being set up or running
     setup    manage, or a VenturePrep admin (who sets cohorts up but reads no founder's work)
     startup  programme admins; mentors given this startup; the startup's own founders
     coach    startup, minus the founders (who may write notes and open shared reports)
     own      the startup's own founders
   Staff keep read access for access_days after the end, then nobody has any. */
CREATE OR REPLACE FUNCTION public.cohort_can(_actor uuid, _cohort uuid, _startup uuid, _scope text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE c record; m record; is_vp boolean;
BEGIN
  IF _actor IS NULL OR _cohort IS NULL THEN RETURN false; END IF;
  SELECT status, end_date, access_days INTO c FROM public.cohorts WHERE id = _cohort;
  IF NOT FOUND THEN RETURN false; END IF;
  IF _startup IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.cohort_startups WHERE id = _startup AND cohort_id = _cohort) THEN RETURN false; END IF;
  IF _scope = 'setup' THEN
    SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _actor AND role = 'admin') INTO is_vp;
    IF is_vp THEN RETURN true; END IF;
  END IF;
  SELECT role, startup_id INTO m FROM public.cohort_members WHERE cohort_id = _cohort AND user_id = _actor AND left_at IS NULL;
  IF NOT FOUND THEN RETURN false; END IF;
  IF c.status = 'archived' OR (m.role <> 'founder' AND public.cohort_today(_cohort) > c.end_date + c.access_days) THEN RETURN false; END IF;
  RETURN CASE _scope
    WHEN 'member'  THEN true
    WHEN 'staff'   THEN m.role IN ('admin', 'mentor')
    WHEN 'manage'  THEN m.role = 'admin' AND c.status IN ('draft', 'live')
    WHEN 'setup'   THEN m.role = 'admin' AND c.status IN ('draft', 'live')
    WHEN 'own'     THEN m.role = 'founder' AND _startup IS NOT NULL AND m.startup_id = _startup
    WHEN 'coach'   THEN _startup IS NOT NULL AND (m.role = 'admin' OR (m.role = 'mentor' AND EXISTS (
                          SELECT 1 FROM public.cohort_assignments a WHERE a.startup_id = _startup AND a.mentor_id = _actor)))
    WHEN 'startup' THEN _startup IS NOT NULL AND (m.role = 'admin' OR (m.role = 'founder' AND m.startup_id = _startup)
                          OR (m.role = 'mentor' AND EXISTS (SELECT 1 FROM public.cohort_assignments a WHERE a.startup_id = _startup AND a.mentor_id = _actor)))
    ELSE false END;
END $$;

/* Raises when the answer is no. "Not found" for outsiders, so a cohort's existence isn't confirmed. */
CREATE OR REPLACE FUNCTION public.cohort_need(_actor uuid, _cohort uuid, _startup uuid, _scope text)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.cohort_can(_actor, _cohort, _startup, _scope) THEN RETURN; END IF;
  IF public.cohort_can(_actor, _cohort, NULL, 'member') THEN
    RAISE EXCEPTION 'You can''t do that in this programme' USING ERRCODE = '42501';
  END IF;
  RAISE EXCEPTION 'Programme not found' USING ERRCODE = 'P0002';
END $$;

/* Has this founder switched this on for this cohort? No answer means no. */
CREATE OR REPLACE FUNCTION public.cohort_shares(_cohort uuid, _user uuid, _scope text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT shared FROM public.cohort_sharing WHERE cohort_id = _cohort AND user_id = _user AND scope = _scope ORDER BY id DESC LIMIT 1), false)
     AND EXISTS (SELECT 1 FROM public.cohort_members WHERE cohort_id = _cohort AND user_id = _user AND left_at IS NULL)
$$;

-- ── 3. One package per startup, used before the founder's own ────────────────
INSERT INTO public.billing_products (id, name, tagline, price_kes, hours, allowances, sort, public, active)
VALUES ('cohort_pilot', 'Programme package', 'From your programme, for the length of the cohort', 0, 24, '{}', 40, false, true)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.billing_passes ADD COLUMN IF NOT EXISTS cohort_startup_id uuid REFERENCES public.cohort_startups(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS billing_passes_cohort_startup_idx ON public.billing_passes (cohort_startup_id) WHERE cohort_startup_id IS NOT NULL;

/* The packages a person can use: their own, and the one their startup got from a programme
   (shared by the team, not multiplied by it). */
CREATE OR REPLACE FUNCTION public.billing_passes_for(_user uuid)
RETURNS SETOF public.billing_passes LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.* FROM public.billing_passes p WHERE p.user_id = _user AND p.cohort_startup_id IS NULL
  UNION ALL
  SELECT p.* FROM public.billing_passes p
    JOIN public.cohort_members m ON m.startup_id = p.cohort_startup_id AND m.user_id = _user AND m.role = 'founder' AND m.left_at IS NULL
$$;

CREATE OR REPLACE FUNCTION public.billing_take(_user uuid, _unit text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pid uuid;
BEGIN
  -- The programme's package first, then the founder's own that ends soonest. Two people of one
  -- team can ask at once: the row is locked and its count checked again before it is used.
  FOR pid IN
    SELECT p.id FROM public.billing_passes_for(_user) p
     WHERE now() >= p.starts_at AND now() < p.ends_at
       AND COALESCE((p.allowances->>_unit)::int, 0) > COALESCE((p.used->>_unit)::int, 0)
     ORDER BY (p.cohort_startup_id IS NULL), p.ends_at
  LOOP
    UPDATE public.billing_passes SET used = jsonb_set(used, ARRAY[_unit], to_jsonb(COALESCE((used->>_unit)::int, 0) + 1))
     WHERE id = pid AND COALESCE((allowances->>_unit)::int, 0) > COALESCE((used->>_unit)::int, 0);
    IF FOUND THEN RETURN pid; END IF;
  END LOOP;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.gee_account_state(_user uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  u record; best record; any_pass boolean; any_active boolean; last_end timestamptz;
  free_allow integer := public.gee_free_allowance(); free_used integer;
BEGIN
  SELECT id, email, banned_until, deleted_at INTO u FROM auth.users WHERE id = _user;
  IF NOT FOUND THEN RETURN jsonb_build_object('exists', false); END IF;

  SELECT EXISTS (SELECT 1 FROM public.billing_passes_for(_user)) INTO any_pass;
  SELECT EXISTS (SELECT 1 FROM public.billing_passes_for(_user) WHERE now() >= starts_at AND now() < ends_at) INTO any_active;
  SELECT max(ends_at) INTO last_end FROM public.billing_passes_for(_user) WHERE ends_at <= now()
     AND COALESCE((allowances->>'gee')::int, 0) > 0;
  SELECT COALESCE((SELECT used FROM public.gee_free_uses WHERE user_id = _user), 0) INTO free_used;

  SELECT p.id, p.product_id, pr.name AS product_name, p.ends_at,
         COALESCE((p.allowances->>'gee')::int, 0) AS allowance, COALESCE((p.used->>'gee')::int, 0) AS used
    INTO best
    FROM public.billing_passes_for(_user) p LEFT JOIN public.billing_products pr ON pr.id = p.product_id
   WHERE now() >= p.starts_at AND now() < p.ends_at
     AND COALESCE((p.allowances->>'gee')::int, 0) > 0
   ORDER BY (COALESCE((p.allowances->>'gee')::int, 0) > COALESCE((p.used->>'gee')::int, 0)) DESC, p.ends_at
   LIMIT 1;

  RETURN jsonb_build_object(
    'exists', true,
    'suspended', (u.banned_until IS NOT NULL AND u.banned_until > now()) OR u.deleted_at IS NOT NULL,
    'has_any_pass', any_pass,
    'has_active_pass', any_active,
    'gee_pass', CASE WHEN best.id IS NULL THEN NULL ELSE jsonb_build_object(
        'id', best.id, 'product_id', best.product_id, 'product_name', best.product_name, 'ends_at', best.ends_at,
        'allowance', best.allowance, 'used', best.used,
        'remaining', (SELECT COALESCE(sum(greatest(COALESCE((allowances->>'gee')::int, 0) - COALESCE((used->>'gee')::int, 0), 0)), 0)
                        FROM public.billing_passes_for(_user) WHERE now() >= starts_at AND now() < ends_at)) END,
    'last_gee_pass_ended_at', last_end,
    'free', jsonb_build_object('allowance', free_allow, 'used', least(free_used, free_allow), 'remaining', greatest(free_allow - free_used, 0))
  );
END $$;

/* The founder's packages for the Packages page and the balance in the header, the team's
   programme package included. */
CREATE OR REPLACE FUNCTION public.my_billing_passes()
RETURNS TABLE (id uuid, product_id text, starts_at timestamptz, ends_at timestamptz, allowances jsonb, used jsonb, programme text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.product_id, p.starts_at, p.ends_at, p.allowances, p.used, c.name::text
    FROM public.billing_passes_for(auth.uid()) p
    LEFT JOIN public.cohort_startups s ON s.id = p.cohort_startup_id LEFT JOIN public.cohorts c ON c.id = s.cohort_id
   WHERE p.ends_at > now() ORDER BY p.ends_at
$$;

-- ── 4. Set-up ────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.cohort_notify(_user uuid, _title text, _message text, _link text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.notifications (user_id, type, title, message, link) VALUES (_user, 'programme', left(_title, 200), left(coalesce(_message, ''), 600), _link)
$$;

/* A new cohort under a hub (found by name, or made). VenturePrep admins only. */
CREATE OR REPLACE FUNCTION public.cohort_create(_actor uuid, _p jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE org uuid; cid uuid; tz text := coalesce(nullif(_p->>'time_zone', ''), 'Africa/Nairobi');
        hub text := btrim(coalesce(_p->>'hub', '')); nm text := btrim(coalesce(_p->>'name', '')); s date; e date; base text; slug0 text; n int := 1;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _actor AND role = 'admin') THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF length(hub) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'Name the hub or accelerator' USING ERRCODE = '22023'; END IF;
  IF length(nm) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'Name the cohort' USING ERRCODE = '22023'; END IF;
  BEGIN s := (_p->>'start_date')::date; e := (_p->>'end_date')::date; EXCEPTION WHEN OTHERS THEN s := NULL; END;
  IF s IS NULL OR e IS NULL OR e <= s OR e - s > 400 THEN RAISE EXCEPTION 'Pick a start date and a later end date, at most 400 days apart' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = tz) THEN RAISE EXCEPTION 'Unknown time zone' USING ERRCODE = '22023'; END IF;
  SELECT id INTO org FROM public.organizations WHERE lower(name) = lower(hub) LIMIT 1;
  IF org IS NULL THEN
    base := coalesce(nullif(trim(BOTH '-' FROM regexp_replace(lower(hub), '[^a-z0-9]+', '-', 'g')), ''), 'hub'); slug0 := left(base, 60);
    WHILE EXISTS (SELECT 1 FROM public.organizations WHERE slug = slug0) LOOP n := n + 1; slug0 := left(base, 56) || '-' || n; END LOOP;
    INSERT INTO public.organizations (name, slug, credit_pool, credit_limit_per_founder, country, contact_email)
    VALUES (hub, slug0, 0, 0, nullif(btrim(coalesce(_p->>'country', '')), ''), nullif(btrim(coalesce(_p->>'contact_email', '')), '')) RETURNING id INTO org;
  END IF;
  INSERT INTO public.cohorts (organization_id, name, start_date, end_date, time_zone, about, max_startups, require_two_step, is_test, created_by)
  VALUES (org, nm, s, e, tz, nullif(left(btrim(coalesce(_p->>'about', '')), 1000), ''), least(greatest(coalesce((_p->>'max_startups')::int, 25), 1), 100),
          coalesce((_p->>'require_two_step')::boolean, true), coalesce((_p->>'is_test')::boolean, false), _actor)
  RETURNING id INTO cid;
  PERFORM public.cohort_seed_plan(cid);
  RETURN cid;
END $$;

/* Edit dates, name, limits, switches; go live; end; archive. */
CREATE OR REPLACE FUNCTION public.cohort_update(_actor uuid, _cohort uuid, _p jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.cohorts; vp boolean := EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _actor AND role = 'admin'); st text := _p->>'status'; k text;
BEGIN
  PERFORM public.cohort_need(_actor, _cohort, NULL, 'setup');
  SELECT * INTO c FROM public.cohorts WHERE id = _cohort FOR UPDATE;
  IF NOT vp AND (_p ?| ARRAY['max_startups', 'allowances', 'access_days', 'require_two_step', 'is_test', 'end_date', 'start_date'] OR st = 'archived') THEN
    RAISE EXCEPTION 'Ask VenturePrep to change dates, limits or sign-in rules' USING ERRCODE = '42501';
  END IF;
  IF _p ? 'name' THEN c.name := btrim(_p->>'name'); IF length(c.name) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'Name the cohort' USING ERRCODE = '22023'; END IF; END IF;
  IF _p ? 'about' THEN c.about := nullif(left(btrim(_p->>'about'), 1000), ''); END IF;
  IF _p ? 'mygee_on' THEN c.mygee_on := (_p->>'mygee_on')::boolean; END IF;
  IF _p ? 'start_date' THEN c.start_date := (_p->>'start_date')::date; END IF;
  IF _p ? 'end_date' THEN c.end_date := (_p->>'end_date')::date; END IF;
  IF _p ? 'max_startups' THEN c.max_startups := (_p->>'max_startups')::int; END IF;
  IF _p ? 'access_days' THEN c.access_days := (_p->>'access_days')::int; END IF;
  IF _p ? 'require_two_step' THEN c.require_two_step := (_p->>'require_two_step')::boolean; END IF;
  IF _p ? 'allowances' THEN
    FOR k IN SELECT jsonb_object_keys(_p->'allowances') LOOP
      IF k NOT IN ('deck', 'meeting', 'investor', 'dna', 'gee', 'practice', 'termsheet') OR (_p->'allowances'->>k) !~ '^\d{1,3}$' THEN RAISE EXCEPTION 'Unknown allowance' USING ERRCODE = '22023'; END IF;
    END LOOP;
    c.allowances := c.allowances || (_p->'allowances');
  END IF;
  IF st IS NOT NULL AND st <> c.status THEN
    IF (c.status, st) NOT IN (('draft', 'live'), ('live', 'ended'), ('ended', 'live'), ('ended', 'archived'), ('draft', 'archived')) THEN
      RAISE EXCEPTION 'A % cohort can''t become %', c.status, st USING ERRCODE = '22023';
    END IF;
    IF st = 'live' AND c.end_date < public.cohort_today(_cohort) THEN RAISE EXCEPTION 'The end date has passed: move it first' USING ERRCODE = '22023'; END IF;
    IF c.status = 'ended' AND st = 'live' AND NOT vp THEN RAISE EXCEPTION 'Ask VenturePrep to reopen it' USING ERRCODE = '42501'; END IF;
    c.status := st; c.ended_at := CASE WHEN st = 'ended' THEN now() WHEN st = 'live' THEN NULL ELSE c.ended_at END;
  END IF;
  UPDATE public.cohorts SET name = c.name, about = c.about, mygee_on = c.mygee_on, start_date = c.start_date, end_date = c.end_date, max_startups = c.max_startups,
    access_days = c.access_days, require_two_step = c.require_two_step, allowances = c.allowances, status = c.status, ended_at = c.ended_at, updated_at = now() WHERE id = _cohort;
  -- The startups' packages follow the cohort: same end, same allowance, nothing used is lost.
  UPDATE public.billing_passes p SET allowances = c.allowances,
         ends_at = CASE WHEN c.status IN ('ended', 'archived') THEN least(p.ends_at, now()) ELSE ((c.end_date + 1)::timestamp AT TIME ZONE c.time_zone) END
    FROM public.cohort_startups s WHERE s.cohort_id = _cohort AND p.cohort_startup_id = s.id;
END $$;

-- ── 5. Invites ───────────────────────────────────────────────────────────────
/* Adds invites. _rows: [{email, name?, startup?, role?, token_hash}]. Each row gets its own answer,
   so one bad address doesn't stop the list. 100 new invites a day per cohort. */
CREATE OR REPLACE FUNCTION public.cohort_invite_many(_actor uuid, _cohort uuid, _rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.cohorts; r jsonb; out jsonb := '[]'; em text; rl text; st text; sid uuid; left_today int; iid uuid; why text; mem record;
BEGIN
  PERFORM public.cohort_need(_actor, _cohort, NULL, 'setup');
  SELECT * INTO c FROM public.cohorts WHERE id = _cohort FOR UPDATE;
  IF c.status NOT IN ('draft', 'live') THEN RAISE EXCEPTION 'This cohort has ended' USING ERRCODE = '22023'; END IF;
  left_today := 100 - (SELECT count(*) FROM public.cohort_invites WHERE cohort_id = _cohort AND created_at > now() - interval '1 day');
  FOR r IN SELECT * FROM jsonb_array_elements(_rows) LIMIT 100 LOOP
    em := lower(btrim(coalesce(r->>'email', ''))); rl := coalesce(nullif(r->>'role', ''), 'founder'); st := left(btrim(coalesce(r->>'startup', '')), 120);
    why := NULL; sid := NULL; iid := NULL;
    IF em !~ '^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$' OR length(em) > 200 THEN why := 'not an email address';
    ELSIF rl NOT IN ('founder', 'mentor', 'admin') THEN why := 'unknown role';
    ELSIF rl = 'founder' AND st = '' THEN why := 'needs a startup name';
    ELSIF left_today <= 0 THEN why := 'over 100 invites today: add the rest tomorrow';
    ELSIF c.is_test AND NOT public.cohort_test_address(_cohort, em) THEN why := 'a test cohort can only invite its own test addresses';
    ELSIF EXISTS (SELECT 1 FROM public.cohort_invites WHERE cohort_id = _cohort AND lower(email) = em AND accepted_at IS NULL AND cancelled_at IS NULL) THEN why := 'already invited: use Send again';
    ELSE
      SELECT m.role, m.left_at INTO mem FROM public.cohort_members m JOIN auth.users u ON u.id = m.user_id WHERE m.cohort_id = _cohort AND lower(u.email) = em;
      IF FOUND AND mem.left_at IS NULL THEN why := 'already in the cohort'; END IF;
    END IF;
    IF why IS NULL AND rl = 'founder' THEN
      SELECT id INTO sid FROM public.cohort_startups WHERE cohort_id = _cohort AND lower(btrim(name)) = lower(st);
      IF sid IS NULL THEN
        IF (SELECT count(*) FROM public.cohort_startups WHERE cohort_id = _cohort AND removed_at IS NULL) >= c.max_startups THEN why := format('the cohort is full (%s startups)', c.max_startups);
        ELSE INSERT INTO public.cohort_startups (cohort_id, name) VALUES (_cohort, st) RETURNING id INTO sid; END IF;
      ELSE
        UPDATE public.cohort_startups SET removed_at = NULL WHERE id = sid;
        IF (SELECT count(*) FROM public.cohort_members WHERE startup_id = sid AND left_at IS NULL)
         + (SELECT count(*) FROM public.cohort_invites WHERE startup_id = sid AND accepted_at IS NULL AND cancelled_at IS NULL) >= 3 THEN why := 'that startup already has 3 founders'; END IF;
      END IF;
    END IF;
    IF why IS NULL THEN
      INSERT INTO public.cohort_invites (cohort_id, email, role, startup_id, full_name, token_hash, expires_at, created_by)
      VALUES (_cohort, em, rl, sid, nullif(left(btrim(coalesce(r->>'name', '')), 120), ''), r->>'token_hash', now() + interval '14 days', _actor) RETURNING id INTO iid;
      left_today := left_today - 1;
    END IF;
    out := out || jsonb_build_array(jsonb_build_object('email', em, 'role', rl, 'ok', why IS NULL, 'why', why, 'invite_id', iid, 'token_hash', r->>'token_hash'));
  END LOOP;
  RETURN out;
END $$;

/* In a test cohort invites reach only the tester's own inbox (same address, any +tag). */
CREATE OR REPLACE FUNCTION public.cohort_test_address(_cohort uuid, _email text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.cohort_members m JOIN auth.users u ON u.id = m.user_id JOIN public.test_accounts t ON t.user_id = m.user_id
                  WHERE m.cohort_id = _cohort AND split_part(split_part(lower(u.email), '@', 1), '+', 1) = split_part(split_part(lower(_email), '@', 1), '+', 1)
                    AND split_part(lower(u.email), '@', 2) = split_part(lower(_email), '@', 2))
$$;

/* A new link for an invite (the old one stops working), or cancel it. */
CREATE OR REPLACE FUNCTION public.cohort_invite_change(_actor uuid, _invite uuid, _token_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i public.cohort_invites;
BEGIN
  SELECT * INTO i FROM public.cohort_invites WHERE id = _invite FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invite not found' USING ERRCODE = 'P0002'; END IF;
  PERFORM public.cohort_need(_actor, i.cohort_id, NULL, 'setup');
  IF i.accepted_at IS NOT NULL THEN RAISE EXCEPTION 'They have already joined' USING ERRCODE = '22023'; END IF;
  IF i.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'That invite was cancelled' USING ERRCODE = '22023'; END IF;
  IF _token_hash IS NULL THEN
    UPDATE public.cohort_invites SET cancelled_at = now() WHERE id = _invite;
    -- a startup nobody joined and nobody is still invited to goes with its last invite
    DELETE FROM public.cohort_startups s WHERE s.id = i.startup_id AND NOT EXISTS (SELECT 1 FROM public.cohort_members WHERE startup_id = s.id)
       AND NOT EXISTS (SELECT 1 FROM public.cohort_invites x WHERE x.startup_id = s.id AND x.cancelled_at IS NULL);
  ELSE
    IF i.send_count >= 5 THEN RAISE EXCEPTION 'Sent 5 times already: check the address, then cancel and invite again' USING ERRCODE = '22023'; END IF;
    UPDATE public.cohort_invites SET token_hash = _token_hash, expires_at = now() + interval '14 days' WHERE id = _invite;
  END IF;
  RETURN jsonb_build_object('id', i.id, 'email', i.email, 'role', i.role, 'cohort_id', i.cohort_id);
END $$;

/* What an invite link shows before anyone signs in: the programme, never who else is in it. */
CREATE OR REPLACE FUNCTION public.cohort_invite_preview(_token_hash text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object('state', CASE WHEN i.accepted_at IS NOT NULL THEN 'used' WHEN i.cancelled_at IS NOT NULL THEN 'cancelled'
             WHEN c.status NOT IN ('draft', 'live') OR c.end_date < public.cohort_today(c.id) THEN 'over' WHEN i.expires_at < now() THEN 'expired' ELSE 'open' END,
           'hub', o.name, 'cohort', c.name, 'about', c.about, 'start_date', c.start_date, 'end_date', c.end_date, 'role', i.role,
           'startup', s.name, 'email', i.email, 'name', i.full_name, 'allowances', c.allowances, 'expires_at', i.expires_at)
    FROM public.cohort_invites i JOIN public.cohorts c ON c.id = i.cohort_id JOIN public.organizations o ON o.id = c.organization_id
    LEFT JOIN public.cohort_startups s ON s.id = i.startup_id WHERE i.token_hash = _token_hash
$$;

/* Accepting, all or nothing: membership, account role for new staff, the startup's package, the
   sharing choices made on the join page. The email they signed in with must be the invited one. */
CREATE OR REPLACE FUNCTION public.cohort_accept(_actor uuid, _token_hash text, _sharing jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i public.cohort_invites; c public.cohorts; u record; cur text; m public.cohort_members; k text; hub text; who text; a record;
BEGIN
  SELECT * INTO i FROM public.cohort_invites WHERE token_hash = _token_hash FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'This invite link isn''t valid. Ask your programme for a new one.' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO c FROM public.cohorts WHERE id = i.cohort_id;
  SELECT * INTO m FROM public.cohort_members WHERE cohort_id = i.cohort_id AND user_id = _actor;
  IF i.accepted_at IS NOT NULL THEN
    IF i.accepted_by = _actor AND m.left_at IS NULL THEN RETURN jsonb_build_object('cohort_id', c.id, 'role', m.role, 'already', true); END IF;
    RAISE EXCEPTION 'This invite has already been used' USING ERRCODE = '22023';
  END IF;
  IF i.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'This invite was cancelled. Ask your programme for a new one.' USING ERRCODE = '22023'; END IF;
  IF i.expires_at < now() THEN RAISE EXCEPTION 'This invite has expired. Ask your programme to send it again.' USING ERRCODE = '22023'; END IF;
  IF c.status NOT IN ('draft', 'live') OR c.end_date < public.cohort_today(c.id) THEN RAISE EXCEPTION 'This programme has ended' USING ERRCODE = '22023'; END IF;
  SELECT email, email_confirmed_at, created_at INTO u FROM auth.users WHERE id = _actor;
  IF u.email_confirmed_at IS NULL OR lower(u.email) <> lower(i.email) THEN
    RAISE EXCEPTION 'This invite is for %. Sign in with that email.', regexp_replace(i.email, '^(.).*@', '\1***@') USING ERRCODE = '42501';
  END IF;
  IF m.id IS NOT NULL AND m.left_at IS NULL THEN RAISE EXCEPTION 'You''re already in this cohort' USING ERRCODE = '22023'; END IF;
  cur := public.primary_app_role(_actor);
  IF c.is_test AND public.account_unused(_actor) THEN   -- someone trying the join page on a test cohort
    INSERT INTO public.test_accounts (user_id, kind, created_by) VALUES (_actor, 'Cohort invite', i.created_by) ON CONFLICT (user_id) DO NOTHING;
    INSERT INTO public.analytics_excluded (user_id, note) VALUES (_actor, 'test: Cohort invite') ON CONFLICT (user_id) DO NOTHING;
  END IF;

  IF i.role = 'founder' THEN
    IF public.current_app_role(_actor) IS DISTINCT FROM 'founder' THEN RAISE EXCEPTION 'Founder invites need a founder account. This one is set up as %.', cur USING ERRCODE = '22023'; END IF;
    PERFORM 1 FROM public.cohort_startups WHERE id = i.startup_id FOR UPDATE;
    IF (SELECT count(*) FROM public.cohort_members WHERE startup_id = i.startup_id AND left_at IS NULL) >= 3 THEN RAISE EXCEPTION 'That startup already has 3 founders in the cohort' USING ERRCODE = '22023'; END IF;
  ELSIF public.current_app_role(_actor) IS NOT DISTINCT FROM 'founder' AND public.account_unused(_actor) THEN
    -- Made only to accept this invite: a programme account, not a founder's.
    DELETE FROM public.user_roles WHERE user_id = _actor AND role = 'founder';
    INSERT INTO public.user_roles (user_id, role) VALUES (_actor, 'programme') ON CONFLICT DO NOTHING;
    INSERT INTO public.signup_role_claims (user_id, role) VALUES (_actor, 'programme') ON CONFLICT DO NOTHING;
    IF i.full_name IS NOT NULL THEN UPDATE public.profiles SET full_name = i.full_name WHERE id = _actor AND coalesce(btrim(full_name), '') = ''; END IF;
  END IF;

  INSERT INTO public.cohort_members (cohort_id, user_id, role, startup_id, invited_by, credits_consumed)
  VALUES (c.id, _actor, i.role, i.startup_id, i.created_by, 0)
  ON CONFLICT (cohort_id, user_id) DO UPDATE SET role = EXCLUDED.role, startup_id = EXCLUDED.startup_id, invited_by = EXCLUDED.invited_by, left_at = NULL, joined_at = now();
  UPDATE public.cohort_invites SET accepted_at = now(), accepted_by = _actor WHERE id = i.id;

  IF i.role = 'founder' THEN
    INSERT INTO public.billing_passes (user_id, product_id, starts_at, ends_at, allowances, cohort_startup_id)
    VALUES (_actor, 'cohort_pilot', least(now(), c.start_date::timestamp AT TIME ZONE c.time_zone), (c.end_date + 1)::timestamp AT TIME ZONE c.time_zone, c.allowances, i.startup_id)
    ON CONFLICT (cohort_startup_id) WHERE cohort_startup_id IS NOT NULL DO NOTHING;
    FOREACH k IN ARRAY ARRAY['progress', 'tracker', 'numbers'] LOOP
      INSERT INTO public.cohort_sharing (cohort_id, user_id, scope, shared) VALUES (c.id, _actor, k, coalesce((_sharing->>k)::boolean, false));
    END LOOP;
  END IF;
  SELECT coalesce(nullif(btrim(full_name), ''), 'Someone') INTO who FROM public.profiles WHERE id = _actor;
  FOR a IN SELECT user_id FROM public.cohort_members WHERE cohort_id = c.id AND role = 'admin' AND left_at IS NULL AND user_id <> _actor LOOP
    PERFORM public.cohort_notify(a.user_id, coalesce(who, 'Someone') || ' joined ' || c.name,
      CASE i.role WHEN 'founder' THEN 'From ' || (SELECT name FROM public.cohort_startups WHERE id = i.startup_id) ELSE 'As a ' || i.role END, '/portal/' || c.id || '/startups');
  END LOOP;
  RETURN jsonb_build_object('cohort_id', c.id, 'role', i.role, 'startup_id', i.startup_id, 'account_role', public.current_app_role(_actor));
END $$;

/* An account that has done nothing as a founder: no startup, no tool used, no purchase. */
CREATE OR REPLACE FUNCTION public.account_unused(_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.founder_profiles WHERE user_id = _uid AND coalesce(btrim(startup_name), '') <> '')
     AND NOT EXISTS (SELECT 1 FROM public.founder_goals WHERE user_id = _uid)
     AND NOT EXISTS (SELECT 1 FROM public.billing_usage WHERE user_id = _uid)
     AND NOT EXISTS (SELECT 1 FROM public.deck_reviews WHERE user_id = _uid)
     AND NOT EXISTS (SELECT 1 FROM public.simulation_sessions WHERE user_id = _uid)
     AND NOT EXISTS (SELECT 1 FROM public.billing_passes WHERE user_id = _uid AND product_id <> 'welcome')
     AND NOT EXISTS (SELECT 1 FROM public.agent0_sessions WHERE user_id = _uid)
     AND NOT EXISTS (SELECT 1 FROM public.cohort_members WHERE user_id = _uid AND role = 'founder')
$$;

-- ── 6. Sharing and leaving ───────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.cohort_set_sharing(_actor uuid, _cohort uuid, _scope text, _on boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.cohort_members WHERE cohort_id = _cohort AND user_id = _actor AND role = 'founder' AND left_at IS NULL) THEN
    RAISE EXCEPTION 'Programme not found' USING ERRCODE = 'P0002'; END IF;
  IF _scope NOT IN ('progress', 'tracker', 'numbers') OR _on IS NULL THEN RAISE EXCEPTION 'Unknown sharing choice' USING ERRCODE = '22023'; END IF;
  IF public.cohort_shares(_cohort, _actor, _scope) <> _on THEN
    INSERT INTO public.cohort_sharing (cohort_id, user_id, scope, shared) VALUES (_cohort, _actor, _scope, _on);
  END IF;
  RETURN public.cohort_sharing_of(_cohort, _actor);
END $$;

CREATE OR REPLACE FUNCTION public.cohort_sharing_of(_cohort uuid, _user uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_object_agg(k, public.cohort_shares(_cohort, _user, k)) FROM unnest(ARRAY['progress', 'tracker', 'numbers']) k
$$;

DO $$ DECLARE f record; BEGIN  -- server only, except the caller's own packages
  FOR f IN SELECT oid::regprocedure AS sig, proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace
            AND (proname LIKE 'cohort\_%' OR proname IN ('billing_passes_for', 'billing_take', 'gee_account_state', 'account_unused', 'my_billing_passes', 'crm_stage_rank')) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig);
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.my_billing_passes() TO authenticated;
