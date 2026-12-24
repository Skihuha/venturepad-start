-- Hub and accelerator cohorts: who may join, who sees what, one package per startup, sharing that
-- can be switched off, checkpoints that don't move, MyGee's tasks, the report, leaving and deleting.
\set ON_ERROR_STOP 1
BEGIN;
CREATE FUNCTION pg_temp.check(ok boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', name; END IF; RAISE NOTICE 'ok  %', name; END $$;
/* Runs a statement that must be refused; checks the words of the refusal. */
CREATE FUNCTION pg_temp.refused(q text, words text, name text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE m text;
BEGIN BEGIN EXECUTE q; EXCEPTION WHEN OTHERS THEN m := SQLERRM; END;
  IF m IS NULL OR m NOT LIKE '%' || words || '%' THEN RAISE EXCEPTION 'FAILED: % (got: %)', name, coalesce(m, 'no error'); END IF; RAISE NOTICE 'ok  %', name; END $$;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql AS $$ SELECT ('00000000-0000-0000-0000-0000000cc' || lpad(n::text, 3, '0'))::uuid $$;
CREATE TEMP TABLE t (k text PRIMARY KEY, v text);
CREATE FUNCTION pg_temp.g(_k text) RETURNS text LANGUAGE sql AS $$ SELECT v FROM t WHERE k = _k $$;

INSERT INTO auth.users (id, email, email_confirmed_at) SELECT pg_temp.u(n), 'p' || n || '@cohort.test', now() FROM generate_series(1, 20) n;
INSERT INTO public.user_roles (user_id, role) VALUES (pg_temp.u(1), 'admin') ON CONFLICT DO NOTHING;
INSERT INTO public.user_roles (user_id, role) SELECT pg_temp.u(n), 'founder' FROM generate_series(2, 20) n ON CONFLICT DO NOTHING;

-- ── setting up ──
SELECT pg_temp.refused(format($$SELECT public.cohort_create(%L, '{"hub":"H Hub","name":"C1","start_date":"2027-01-01","end_date":"2027-03-01"}')$$, pg_temp.u(2)), 'Admins only', 'only a VenturePrep admin makes a cohort');
INSERT INTO t SELECT 'c', public.cohort_create(pg_temp.u(1), jsonb_build_object('hub', 'H Hub', 'name', 'C1', 'start_date', current_date - 20, 'end_date', current_date + 60));
INSERT INTO t SELECT 'c2', public.cohort_create(pg_temp.u(1), jsonb_build_object('hub', 'Other Hub', 'name', 'C2', 'start_date', current_date - 20, 'end_date', current_date + 60));
SELECT pg_temp.check((SELECT count(*) = 11 FROM public.cohort_milestones WHERE cohort_id = pg_temp.g('c')::uuid) AND (SELECT count(*) = 3 FROM public.cohort_checkpoints WHERE cohort_id = pg_temp.g('c')::uuid AND weights <> '{}'), 'a new cohort starts with a plan and three checkpoints with fixed weights');
SELECT public.cohort_update(pg_temp.u(1), pg_temp.g('c')::uuid, '{"status":"live"}'); SELECT public.cohort_update(pg_temp.u(1), pg_temp.g('c2')::uuid, '{"status":"live"}');

-- ── invites and joining ──
CREATE TEMP TABLE inv AS SELECT value AS r FROM jsonb_array_elements(public.cohort_invite_many(pg_temp.u(1), pg_temp.g('c')::uuid, jsonb_build_array(
  '{"email":"p2@cohort.test","role":"admin","token_hash":"h2"}'::jsonb, '{"email":"p3@cohort.test","role":"mentor","token_hash":"h3"}'::jsonb,
  '{"email":"P4@cohort.test","startup":"Alpha","token_hash":"h4"}'::jsonb, '{"email":"p5@cohort.test","startup":"alpha","token_hash":"h5"}'::jsonb,
  '{"email":"p6@cohort.test","startup":"Beta","token_hash":"h6"}'::jsonb, '{"email":"p6@cohort.test","startup":"Beta","token_hash":"h6b"}'::jsonb,
  '{"email":"nonsense","startup":"X","token_hash":"hx"}'::jsonb, '{"email":"p7@cohort.test","token_hash":"h7"}'::jsonb, '{"email":"p8@cohort.test","startup":"Gamma","token_hash":"h8"}'::jsonb)));
SELECT pg_temp.check((SELECT string_agg(CASE WHEN (r->>'ok')::boolean THEN 'y' ELSE 'n' END, '' ORDER BY ordinality) = 'yyyyynnny' FROM (SELECT r, row_number() OVER () AS ordinality FROM inv) q), 'good rows are invited; a repeat, a bad address and a missing startup are each refused');
SELECT pg_temp.check((SELECT count(*) = 3 FROM public.cohort_startups WHERE cohort_id = pg_temp.g('c')::uuid), 'two co-founders share one startup, whatever the capitals');
SELECT pg_temp.check((public.cohort_invite_preview('h4')->>'state') = 'open' AND public.cohort_invite_preview('nope') IS NULL, 'a link shows its programme; a made-up one shows nothing');
SELECT pg_temp.refused(format('SELECT public.cohort_accept(%L, ''h4'', ''{}'')', pg_temp.u(9)), 'Sign in with that email', 'an invite works only for the invited email');
UPDATE auth.users SET email_confirmed_at = NULL WHERE id = pg_temp.u(8);
SELECT pg_temp.refused(format('SELECT public.cohort_accept(%L, ''h8'', ''{}'')', pg_temp.u(8)), 'Sign in with that email', 'an unconfirmed email can''t accept');
UPDATE auth.users SET email_confirmed_at = now() WHERE id = pg_temp.u(8);
SELECT public.cohort_accept(pg_temp.u(2), 'h2', '{}'); SELECT public.cohort_accept(pg_temp.u(3), 'h3', '{}');
SELECT pg_temp.check(public.current_app_role(pg_temp.u(2)) = 'programme', 'a new account that joins as staff becomes a programme account, not a founder');
SELECT public.cohort_accept(pg_temp.u(4), 'h4', '{"progress":true,"tracker":true}'); SELECT public.cohort_accept(pg_temp.u(5), 'h5', '{}'); SELECT public.cohort_accept(pg_temp.u(6), 'h6', '{"progress":true}');
SELECT pg_temp.check((public.cohort_accept(pg_temp.u(4), 'h4', '{}')->>'already')::boolean, 'accepting twice is harmless');
SELECT pg_temp.refused(format('SELECT public.cohort_accept(%L, ''h4'', ''{}'')', pg_temp.u(9)), 'already been used', 'a used link is dead for anyone else');
SELECT public.cohort_invite_change(pg_temp.u(2), (SELECT id FROM public.cohort_invites WHERE token_hash = 'h8'), 'h8new');
SELECT pg_temp.refused(format('SELECT public.cohort_accept(%L, ''h8'', ''{}'')', pg_temp.u(8)), 'isn''t valid', 'sending again kills the old link');
UPDATE public.cohort_invites SET expires_at = now() - interval '1 minute' WHERE token_hash = 'h8new';
SELECT pg_temp.refused(format('SELECT public.cohort_accept(%L, ''h8new'', ''{}'')', pg_temp.u(8)), 'expired', 'an expired link is refused');
INSERT INTO t SELECT 'alpha', id FROM public.cohort_startups WHERE name = 'Alpha'; INSERT INTO t SELECT 'beta', id FROM public.cohort_startups WHERE name = 'Beta';

-- ── one package per startup ──
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.billing_passes WHERE cohort_startup_id = pg_temp.g('alpha')::uuid), 'two co-founders, one package');
SELECT pg_temp.check(public.billing_take(pg_temp.u(5), 'deck') = (SELECT id FROM public.billing_passes WHERE cohort_startup_id = pg_temp.g('alpha')::uuid), 'either co-founder uses the programme package, before their own');
SELECT pg_temp.check((SELECT (used->>'deck')::int = 1 FROM public.billing_passes WHERE cohort_startup_id = pg_temp.g('alpha')::uuid), 'and it is counted once');

-- ── who sees what ──
INSERT INTO public.deck_reviews (user_id, title, stage, version, page_count, health, status, result, created_at) SELECT pg_temp.u(n), 'SECRETDECK', 'pre_seed', 1, 3, 40 + n, 'done', '{"map":{"rows":[{"label":"Traction","status":"missing"}]}}', now() - interval '15 days' FROM unnest(ARRAY[4, 5, 6]) n;
INSERT INTO public.founder_profiles (user_id) SELECT pg_temp.u(n) FROM unnest(ARRAY[4, 5, 6]) n ON CONFLICT DO NOTHING;
INSERT INTO public.crm_investor_entries (founder_id, name, organization, stage_id) SELECT f.id, 'SECRETINVESTOR', 'SECRETFUND', 'outreach' FROM public.founder_profiles f WHERE f.user_id IN (pg_temp.u(4), pg_temp.u(6));
CREATE TEMP TABLE pg_a AS SELECT public.cohort_startup(pg_temp.u(2), pg_temp.g('alpha')::uuid) AS j;
SELECT pg_temp.check((SELECT f->'progress' <> 'null' AND (f->'progress'->'decks'->0->>'score')::int = 44 FROM pg_a, jsonb_array_elements(j->'founders') f WHERE f->>'id' = pg_temp.u(4)::text), 'the programme sees the scores of a founder who shares');
SELECT pg_temp.check((SELECT f->'progress' = 'null' AND f->'tracker' = 'null' FROM pg_a, jsonb_array_elements(j->'founders') f WHERE f->>'id' = pg_temp.u(5)::text), 'and nothing of a co-founder who doesn''t: null, not zero');
SELECT pg_temp.check((SELECT f->'tracker' = 'null' FROM (SELECT public.cohort_startup(pg_temp.u(2), pg_temp.g('beta')::uuid) AS j) q, jsonb_array_elements(j->'founders') f), 'tracker counts stay hidden when only progress is shared');
SELECT pg_temp.check((SELECT j::text NOT LIKE '%SECRET%' FROM pg_a) AND public.cohort_overview(pg_temp.u(2), pg_temp.g('c')::uuid)::text NOT LIKE '%SECRET%', 'no deck title and no investor name ever reaches the programme');
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.cohort_access_log WHERE startup_id = pg_temp.g('alpha')::uuid AND actor = pg_temp.u(2)), 'opening a startup''s page is logged');
SELECT pg_temp.check(jsonb_array_length(public.cohort_startup(pg_temp.u(4), pg_temp.g('alpha')::uuid)->'opened') = 1, 'and the founder can see who opened it');
SELECT pg_temp.refused(format('SELECT public.cohort_startup(%L, %L)', pg_temp.u(3), pg_temp.g('alpha')), 'can''t do that', 'a mentor sees only startups given to them');
SELECT pg_temp.refused(format('SELECT public.cohort_startup(%L, %L)', pg_temp.u(6), pg_temp.g('alpha')), 'can''t do that', 'a founder never opens another startup');
SELECT pg_temp.refused(format('SELECT public.cohort_startup(%L, %L)', pg_temp.u(9), pg_temp.g('alpha')), 'not found', 'an outsider isn''t told it exists');
SELECT pg_temp.refused(format('SELECT public.cohort_startup(%L, %L)', pg_temp.u(1), pg_temp.g('alpha')), 'not found', 'nor does a VenturePrep admin open a founder''s page');
SELECT pg_temp.refused(format('SELECT public.cohort_overview(%L, %L)', pg_temp.u(2), pg_temp.g('c2')), 'not found', 'one hub''s admin can''t open another hub''s cohort');
SELECT pg_temp.refused(format('SELECT public.cohort_overview(%L, %L)', pg_temp.u(4), pg_temp.g('c')), 'can''t do that', 'founders can''t open the programme''s view');
SELECT public.cohort_assign(pg_temp.u(2), pg_temp.g('alpha')::uuid, pg_temp.u(3), true);
SELECT pg_temp.check(public.cohort_startup(pg_temp.u(3), pg_temp.g('alpha')::uuid)->>'name' = 'Alpha' AND jsonb_array_length(public.cohort_overview(pg_temp.u(3), pg_temp.g('c')::uuid)->'startups') = 1, 'once assigned, the mentor sees that one');
SELECT pg_temp.check((SELECT g->'deck_now' = 'null' AND g->'listed' = 'null' FROM (SELECT public.cohort_overview(pg_temp.u(2), pg_temp.g('c')::uuid)->'group' AS g) q), 'no group figure below 5 startups');
SELECT public.cohort_set_sharing(pg_temp.u(4), pg_temp.g('c')::uuid, 'progress', false);
SELECT pg_temp.check((SELECT f->'progress' = 'null' FROM (SELECT public.cohort_startup(pg_temp.u(2), pg_temp.g('alpha')::uuid) AS j) q, jsonb_array_elements(j->'founders') f WHERE f->>'id' = pg_temp.u(4)::text), 'switching sharing off works at once');
SELECT public.cohort_set_sharing(pg_temp.u(4), pg_temp.g('c')::uuid, 'progress', true);
SELECT pg_temp.check((SELECT count(*) = 5 FROM public.cohort_sharing WHERE user_id = pg_temp.u(4)), 'every choice is kept as a record');

-- ── the browser gets none of this directly ──
SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000cc004', true) \g /dev/null
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000cc004', 'role', 'authenticated')::text, true) \g /dev/null
SELECT pg_temp.refused('SELECT * FROM public.cohort_notes', 'permission denied', 'browsers can''t read cohort tables');
SELECT pg_temp.refused('UPDATE public.cohort_sharing SET shared = true', 'permission denied', 'or change a sharing record');
SELECT pg_temp.refused('INSERT INTO public.gee_tasks (user_id, kind, title, reason, action, yes_label, dedupe_key) VALUES (auth.uid(), ''deck'', ''abc'', ''abc'', ''{}'', ''ok'', ''z'')', 'permission denied', 'or write MyGee''s tasks');
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.my_billing_passes() WHERE programme = 'C1'), 'a founder sees the programme package among their own');
RESET ROLE;

-- ── milestones, notes, help, sessions ──
SELECT pg_temp.check((SELECT count(*) > 0 FROM public.cohort_milestone_results r JOIN public.cohort_milestones m ON m.id = r.milestone_id WHERE r.startup_id = pg_temp.g('alpha')::uuid AND m.kind = 'deck' AND m.target = 1), 'a reviewed deck ticks its own milestone');
SELECT pg_temp.refused(format('SELECT public.cohort_tick(%L, ''milestone'', %L, true)', pg_temp.u(4), (SELECT id FROM public.cohort_milestones WHERE cohort_id = pg_temp.g('c')::uuid AND kind = 'dna')), 'by the work itself', 'nobody can tick measured work by hand');
INSERT INTO t SELECT 'm', public.cohort_save_milestone(pg_temp.u(2), pg_temp.g('c')::uuid, jsonb_build_object('title', 'Register the company', 'due_on', current_date + 3));
SELECT public.cohort_tick(pg_temp.u(4), 'milestone', pg_temp.g('m')::uuid, true);
SELECT pg_temp.refused(format('SELECT public.cohort_save_milestone(%L, %L, ''{"title":"x x","due_on":"2027-01-01"}'')', pg_temp.u(3), pg_temp.g('c')), 'can''t do that', 'a mentor can''t change the plan');
INSERT INTO t SELECT 'act', public.cohort_write(pg_temp.u(3), pg_temp.g('alpha')::uuid, jsonb_build_object('kind', 'action', 'body', 'Call the lawyer', 'due_on', current_date + 2));
SELECT pg_temp.refused(format('SELECT public.cohort_write(%L, %L, ''{"kind":"note","body":"hi"}'')', pg_temp.u(3), pg_temp.g('beta')), 'can''t do that', 'a mentor can''t write to a startup that isn''t theirs');
SELECT pg_temp.refused(format('SELECT public.cohort_write(%L, %L, ''{"kind":"note","body":"hi"}'')', pg_temp.u(6), pg_temp.g('alpha')), 'can''t do that', 'nor can another founder');
SELECT pg_temp.check((SELECT n->>'body' = 'Call the lawyer' FROM jsonb_array_elements(public.cohort_home(pg_temp.u(5), pg_temp.g('c')::uuid)->'notes') n LIMIT 1), 'founders read everything written about them');
SELECT public.cohort_tick(pg_temp.u(5), 'action', pg_temp.g('act')::uuid, true);
SELECT public.cohort_write(pg_temp.u(6), pg_temp.g('beta')::uuid, '{"kind":"help","body":"Stuck on pricing"}');
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.cohort_attention(pg_temp.g('c')::uuid) WHERE rule = 'help' AND startup = 'Beta' AND reason LIKE '%Stuck on pricing%'), 'asking for help puts a startup at the top of the list, in its own words');
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.cohort_attention(pg_temp.g('c')::uuid) WHERE rule = 'quiet' AND startup_id IN (SELECT s.id FROM public.cohort_startups s WHERE NOT EXISTS (SELECT 1 FROM public.cohort_members m WHERE m.startup_id = s.id AND public.cohort_shares(s.cohort_id, m.user_id, 'progress')))), 'nobody is called quiet for not sharing');
INSERT INTO t SELECT 'ses', public.cohort_save_session(pg_temp.u(2), pg_temp.g('c')::uuid, jsonb_build_object('title', 'Workshop', 'local', to_char(now() AT TIME ZONE 'Africa/Nairobi' - interval '1 hour', 'YYYY-MM-DD"T"HH24:MI'), 'link', 'https://meet.example/x'));
SELECT pg_temp.refused(format('SELECT public.cohort_save_session(%L, %L, ''{"title":"W","local":"2027-01-05T10:00","link":"javascript:alert(1)"}'')', pg_temp.u(2), pg_temp.g('c')), 'https://', 'a session link must be https');
SELECT public.cohort_register(pg_temp.u(2), pg_temp.g('ses')::uuid, jsonb_build_object(pg_temp.u(4), 'present', pg_temp.u(6), 'absent'));
SELECT pg_temp.refused(format('SELECT public.cohort_register(%L, %L, NULL)', pg_temp.u(4), pg_temp.g('ses')), 'can''t do that', 'founders can''t open the register');
SELECT pg_temp.check((public.cohort_startup(pg_temp.u(4), pg_temp.g('alpha')::uuid)->'attendance'->>'attended')::int = 1, 'attendance shows on the startup''s page');

-- ── a report shared on purpose ──
SELECT pg_temp.refused(format('SELECT public.cohort_share_report(%L, %L, ''deck'', %L, NULL, true)', pg_temp.u(4), pg_temp.g('c'), (SELECT id FROM public.deck_reviews WHERE user_id = pg_temp.u(6) LIMIT 1)), 'not found', 'nobody shares someone else''s report');
INSERT INTO t SELECT 'sh', public.cohort_share_report(pg_temp.u(4), pg_temp.g('c')::uuid, 'deck', (SELECT id FROM public.deck_reviews WHERE user_id = pg_temp.u(4) LIMIT 1), 'Look at slide 2', true);
SELECT pg_temp.check((public.cohort_open_report(pg_temp.u(3), pg_temp.g('sh')::uuid)->'report'->>'score')::int = 44, 'the startup''s mentor opens it');
SELECT pg_temp.refused(format('SELECT public.cohort_open_report(%L, %L)', pg_temp.u(6), pg_temp.g('sh')), 'can''t do that', 'another founder can''t');
SELECT public.cohort_share_report(pg_temp.u(4), pg_temp.g('c')::uuid, 'deck', (SELECT id FROM public.deck_reviews WHERE user_id = pg_temp.u(4) LIMIT 1), NULL, false);
SELECT pg_temp.refused(format('SELECT public.cohort_open_report(%L, %L)', pg_temp.u(3), pg_temp.g('sh')), 'isn''t shared any more', 'and stops when the founder takes it back');

-- ── checkpoints ──
INSERT INTO t SELECT 'k', id FROM public.cohort_checkpoints WHERE cohort_id = pg_temp.g('c')::uuid AND key = 'baseline';
SELECT pg_temp.check(public.cohort_checkpoint_open(pg_temp.u(4), pg_temp.g('k')::uuid)->>'stage' = 'pre_seed', 'an open checkpoint gives its fixed settings');
SELECT pg_temp.refused(format('SELECT public.cohort_checkpoint_open(%L, %L)', pg_temp.u(4), (SELECT id FROM public.cohort_checkpoints WHERE cohort_id = pg_temp.g('c')::uuid AND key = 'final')), 'opens on', 'the final pitch can''t be taken early');
SELECT pg_temp.refused(format('SELECT public.cohort_checkpoint_open(%L, %L)', pg_temp.u(9), pg_temp.g('k')), 'not found', 'outsiders can''t take it');
INSERT INTO public.simulation_sessions (user_id, status, overall_score, cohort_checkpoint_id, created_at, updated_at) VALUES (pg_temp.u(4), 'completed', 52, pg_temp.g('k')::uuid, now(), now());
SELECT pg_temp.refused(format('SELECT public.cohort_checkpoint_open(%L, %L)', pg_temp.u(4), pg_temp.g('k')), 'only the first counts', 'the first completed pitch is the one that counts');
SELECT pg_temp.check(public.cohort_freeze(pg_temp.g('c')::uuid, 'baseline') = 3 AND public.cohort_freeze(pg_temp.g('c')::uuid, 'baseline') = 0, 'a checkpoint freezes once');
UPDATE public.deck_reviews SET health = 99 WHERE user_id = pg_temp.u(4);
SELECT pg_temp.check((SELECT (data->'deck'->>'score')::int = 44 AND (data->'pitch'->>'score')::int = 52 FROM public.cohort_snapshots WHERE user_id = pg_temp.u(4) AND key = 'baseline'), 'and later changes don''t touch it');

-- ── the startup's own numbers ──
SELECT pg_temp.refused(format('SELECT public.cohort_submit_numbers(%L, %L, ''{"point":"baseline","monthly_revenue":"5"}'')', pg_temp.u(4), pg_temp.g('c')), 'Fill in every number', 'half-filled numbers are refused');
SELECT public.cohort_submit_numbers(pg_temp.u(4), pg_temp.g('c')::uuid, '{"point":"baseline","currency":"KES","monthly_revenue":"100000","customers":"12","jobs_full":"2","jobs_part":"1"}');
SELECT pg_temp.check((public.cohort_startup(pg_temp.u(2), pg_temp.g('alpha')::uuid)->'numbers') = 'null', 'numbers are hidden until the founder shares them');

-- ── the tracker's history ──
SELECT pg_temp.check((public.crm_counts_at(pg_temp.u(4), now())->>'contacted')::int = 1 AND (public.crm_counts_at(pg_temp.u(4), now() - interval '1 year')->>'listed')::int = 0, 'the tracker can say what it held on any day');

-- ── MyGee's tasks ──
CREATE FUNCTION pg_temp.put(who int, kind text, key text, act jsonb, extra jsonb DEFAULT '{}') RETURNS uuid LANGUAGE sql AS $$
  SELECT public.gee_task_put(pg_temp.u(who), jsonb_build_object('kind', kind, 'title', 'A task', 'reason', 'Because', 'yes_label', 'Do it', 'dedupe_key', key, 'action', act, 'cohort_id', pg_temp.g('c')) || extra) $$;
INSERT INTO t SELECT 't1', pg_temp.put(4, 'follow_up', 'a1', jsonb_build_object('type', 'follow_up_on', 'on', current_date + 5, 'entry_id', (SELECT e.id FROM public.crm_investor_entries e JOIN public.founder_profiles f ON f.id = e.founder_id WHERE f.user_id = pg_temp.u(4))));
SELECT pg_temp.check(pg_temp.put(4, 'follow_up', 'a1', '{"type":"open"}') IS NULL, 'the same task is never offered twice');
SELECT pg_temp.check((SELECT next_follow_up IS NULL FROM public.crm_investor_entries e JOIN public.founder_profiles f ON f.id = e.founder_id WHERE f.user_id = pg_temp.u(4)), 'nothing happens before the yes');
SELECT pg_temp.refused(format('SELECT public.gee_task_decide(%L, %L, true)', pg_temp.u(5), pg_temp.g('t1')), 'Not found', 'nobody answers for someone else');
SELECT public.gee_task_decide(pg_temp.u(4), pg_temp.g('t1')::uuid, true);
SELECT pg_temp.check((SELECT status = 'done' FROM public.gee_tasks WHERE dedupe_key = 'a1') AND (SELECT next_follow_up = current_date + 5 FROM public.crm_investor_entries e JOIN public.founder_profiles f ON f.id = e.founder_id WHERE f.user_id = pg_temp.u(4)), 'a yes does it: the date is in the tracker');
INSERT INTO t SELECT 't2', pg_temp.put(4, 'follow_up', 'a2', jsonb_build_object('type', 'follow_up_on', 'on', current_date + 5, 'entry_id', (SELECT e.id FROM public.crm_investor_entries e JOIN public.founder_profiles f ON f.id = e.founder_id WHERE f.user_id = pg_temp.u(6))));
SELECT pg_temp.refused(format('SELECT public.gee_task_decide(%L, %L, true)', pg_temp.u(4), pg_temp.g('t2')), 'isn''t in your tracker', 'a task can''t reach another founder''s tracker, whatever it says');
SELECT public.gee_task_decide(pg_temp.u(4), pg_temp.g('t2')::uuid, false); INSERT INTO t SELECT 't3', pg_temp.put(4, 'follow_up', 'a3', '{"type":"open"}'); SELECT public.gee_task_decide(pg_temp.u(4), pg_temp.g('t3')::uuid, false);
SELECT pg_temp.check(pg_temp.put(4, 'follow_up', 'a4', '{"type":"open"}') IS NULL, 'two no''s and that kind rests');
SELECT pg_temp.check(pg_temp.put(4, 'deck', 'b1', '{"type":"open","watch":{"what":"deck","score":44}}') IS NOT NULL AND pg_temp.put(4, 'pitch', 'b2', '{"type":"open"}') IS NOT NULL AND pg_temp.put(4, 'numbers', 'b3', '{"type":"open"}') IS NOT NULL AND pg_temp.put(4, 'share', 'b4', '{"type":"open"}') IS NULL, 'three open at a time, not four');
UPDATE public.gee_tasks SET created_at = now() - interval '1 day' WHERE dedupe_key = 'b1';
INSERT INTO public.deck_reviews (user_id, title, stage, version, page_count, health, status, result) VALUES (pg_temp.u(4), 'v2', 'pre_seed', 2, 3, 61, 'done', '{}'); SELECT public.gee_tasks_settle(pg_temp.u(4));
SELECT pg_temp.check((SELECT status = 'done' AND result = 'Your deck went from 44 to 61.' FROM public.gee_tasks WHERE dedupe_key = 'b1'), 'and it says what came of it');
INSERT INTO t SELECT 'msg', pg_temp.put(2, 'message', 'c1', '{"type":"message"}', jsonb_build_object('audience', 'staff', 'startup_id', pg_temp.g('beta'), 'draft', 'How is it going?'));
SELECT public.gee_task_decide(pg_temp.u(2), pg_temp.g('msg')::uuid, true, '{"text":"How is pricing going?"}');
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.cohort_notes WHERE startup_id = pg_temp.g('beta')::uuid AND kind = 'message' AND body = 'How is pricing going?'), 'the programme''s message goes out in the words they approved');
SELECT public.cohort_update(pg_temp.u(2), pg_temp.g('c')::uuid, '{"mygee_on":false}');
SELECT pg_temp.check(pg_temp.put(6, 'deck', 'd1', '{"type":"open"}') IS NULL, 'the programme''s switch stops MyGee there'); SELECT public.cohort_update(pg_temp.u(2), pg_temp.g('c')::uuid, '{"mygee_on":true}');

-- ── the report ──
CREATE TEMP TABLE rep AS SELECT public.cohort_report(pg_temp.u(2), pg_temp.g('c')::uuid) AS j;
SELECT pg_temp.check((SELECT (j->>'total')::int = 2 AND (j->'group'->'deck') - 'n' = '{}' FROM rep), 'the report counts everyone and gives no median for two startups');
SELECT public.cohort_set_sharing(pg_temp.u(6), pg_temp.g('c')::uuid, 'progress', false);
SELECT pg_temp.check((SELECT (j->>'total')::int = 2 AND (j->>'sharing')::int = 1 AND j::text NOT LIKE '%Beta%' FROM (SELECT public.cohort_report(pg_temp.u(2), pg_temp.g('c')::uuid) AS j) q), 'a startup that doesn''t share is counted, never named');
SELECT pg_temp.refused(format('SELECT public.cohort_report(%L, %L)', pg_temp.u(3), pg_temp.g('c')), 'can''t do that', 'mentors don''t get the report');
SELECT pg_temp.check((SELECT x::text NOT LIKE '%Alpha%' AND NOT x ? 'notes' FROM jsonb_array_elements(public.cohort_admin_list(pg_temp.u(1))) x WHERE x->>'id' = pg_temp.g('c')), 'VenturePrep''s own view is counts: no startup, score or note');
SELECT pg_temp.refused(format('SELECT public.cohort_admin_list(%L)', pg_temp.u(2)), 'Admins only', 'and only for VenturePrep''s admins');

-- ── leaving, ending, deleting ──
SELECT public.cohort_leave(pg_temp.u(4), pg_temp.g('c')::uuid, pg_temp.u(4));
SELECT pg_temp.check((SELECT user_id = pg_temp.u(5) FROM public.billing_passes WHERE cohort_startup_id = pg_temp.g('alpha')::uuid) AND public.billing_take(pg_temp.u(5), 'deck') IS NOT NULL, 'when one co-founder leaves the other keeps the package');
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.billing_passes_for(pg_temp.u(4)) WHERE cohort_startup_id IS NOT NULL) AND (SELECT count(*) = 0 FROM public.cohort_snapshots WHERE user_id = pg_temp.u(4)) AND NOT public.cohort_shares(pg_temp.g('c')::uuid, pg_temp.u(4), 'tracker'), 'the one who left loses it, and their snapshots and sharing end');
SELECT pg_temp.check((SELECT count(*) = 2 FROM public.deck_reviews WHERE user_id = pg_temp.u(4)), 'their own reviews stay theirs');
SELECT public.cohort_leave(pg_temp.u(2), pg_temp.g('c')::uuid, pg_temp.u(5));
SELECT pg_temp.check((SELECT ends_at <= now() FROM public.billing_passes WHERE cohort_startup_id = pg_temp.g('alpha')::uuid) AND (SELECT count(*) = 0 FROM public.cohort_numbers WHERE startup_id = pg_temp.g('alpha')::uuid), 'the last founder out ends the package and takes the numbers with them');
SELECT pg_temp.refused(format('SELECT public.cohort_leave(%L, %L, %L)', pg_temp.u(2), pg_temp.g('c'), pg_temp.u(2)), 'only programme admin', 'a cohort is never left without an admin');
SELECT pg_temp.refused(format('SELECT public.cohort_delete(%L, %L)', pg_temp.u(1), pg_temp.g('c')), 'Archive it first', 'a running cohort can''t be deleted');
UPDATE public.cohorts SET start_date = current_date - 80, end_date = current_date - 2 WHERE id = pg_temp.g('c')::uuid; SELECT public.cohort_nightly();
SELECT pg_temp.check((SELECT status = 'ended' FROM public.cohorts WHERE id = pg_temp.g('c')::uuid) AND (SELECT bool_and(frozen_at IS NOT NULL) FROM public.cohort_checkpoints WHERE cohort_id = pg_temp.g('c')::uuid), 'the night after the last day it ends and every checkpoint is closed');
SELECT pg_temp.check(public.cohort_report(pg_temp.u(2), pg_temp.g('c')::uuid) IS NOT NULL, 'the programme can still read its report');
UPDATE public.cohorts SET end_date = current_date - 95 , start_date = current_date - 200 WHERE id = pg_temp.g('c')::uuid; SELECT public.cohort_nightly();
SELECT pg_temp.refused(format('SELECT public.cohort_report(%L, %L)', pg_temp.u(2), pg_temp.g('c')), 'not found', 'until its access time is over');
SELECT public.cohort_delete(pg_temp.u(1), pg_temp.g('c')::uuid);
SELECT pg_temp.check((SELECT count(*) = 0 FROM public.cohort_notes WHERE cohort_id = pg_temp.g('c')::uuid) AND (SELECT count(*) = 0 FROM public.cohort_members WHERE cohort_id = pg_temp.g('c')::uuid), 'deleting removes everything the programme held');

-- ── the test cohort ──
INSERT INTO auth.users (id, email, email_confirmed_at, created_at) SELECT pg_temp.u(100 + n), 'me+vp-' || n || '@cohort.test', now(), now() FROM generate_series(1, 8) n;
SELECT pg_temp.refused(format('SELECT public.cohort_test_account(%L, ''Cohort founder'', ''X'', %L)', pg_temp.u(4), pg_temp.u(1)), 'real account', 'a real person''s account never becomes a test account');
SELECT public.cohort_test_account(pg_temp.u(100 + n), CASE n WHEN 7 THEN 'Cohort admin' WHEN 8 THEN 'Cohort mentor' ELSE 'Cohort founder' END, 'Test ' || n, pg_temp.u(1)) FROM generate_series(1, 8) n;
INSERT INTO t SELECT 'seed', jsonb_build_object('admin', pg_temp.u(107), 'mentor', pg_temp.u(108), 'founders', (SELECT jsonb_agg(pg_temp.u(100 + n)) FROM generate_series(1, 6) n));
SELECT pg_temp.refused(format('SELECT public.cohort_test_seed(%L, %L)', pg_temp.u(107), pg_temp.g('seed')), 'Admins only', 'only a VenturePrep admin makes the test cohort');
SELECT public.cohort_test_seed(pg_temp.u(1), pg_temp.g('seed')::jsonb); INSERT INTO t SELECT 'tc', public.cohort_test_seed(pg_temp.u(1), pg_temp.g('seed')::jsonb);
SELECT pg_temp.check((SELECT count(*) = 1 FROM public.cohorts WHERE is_test), 'making it again starts over instead of piling up');
SELECT pg_temp.check((SELECT array_agg(DISTINCT rule ORDER BY rule) @> ARRAY['help', 'quiet', 'stuck'] FROM public.cohort_attention(pg_temp.g('tc')::uuid)), 'it shows each kind of founder who needs a hand');
SELECT pg_temp.check((public.cohort_overview(pg_temp.u(107), pg_temp.g('tc')::uuid)->'group'->>'deck_now')::int > 0, 'and has enough startups for group figures');
SELECT pg_temp.check((SELECT r->>'why' LIKE '%own test addresses%' FROM jsonb_array_elements(public.cohort_invite_many(pg_temp.u(107), pg_temp.g('tc')::uuid, '[{"email":"stranger@else.test","startup":"Z","token_hash":"zz"}]')) r), 'a test cohort can''t email a stranger');
SELECT pg_temp.refused(format('INSERT INTO public.advisor_requests (user_id, service_type) VALUES (%L, ''x'')', pg_temp.u(101)), 'can''t contact advisors', 'test founders can''t reach real advisors');
ROLLBACK;
