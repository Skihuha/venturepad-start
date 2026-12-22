-- Cross-tenant attack test. Covers EVERY public table and EVERY function the browser
-- can call, so a new table or function is tested without editing this file.
--   1. A victim's row goes into every table (constraints and triggers off, all rolled back).
--      Tables with an owner hold the marker SECRET_A; tables without one hold PUBLIC_M.
--   2. Another founder, an investor, an advisor and a visitor each try to read, change,
--      delete and forge the victim's rows.
--   3. They call every function they may execute with the victim's ids.
-- Fails when anything of the victim's comes back. Deliberate exceptions are listed below.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL statement_timeout = 0;

CREATE TEMP TABLE iso_allow (kind text, name text, why text);
INSERT INTO iso_allow VALUES
  ('read',  'advisor_profiles',     'the advisor directory is public to signed-in people'),
  ('read',  'advisors',             'the advisor directory is public'),
  ('read',  'advisor_reviews',      'reviews are public unless is_public is false'),
  ('read',  'articles',             'published articles are public'),
  ('read',  'testimonials',         'approved testimonials are public'),
  ('read',  'data_corrections',     'corrections to public market records, shown on the profile they fix'),
  ('change','article_open',         'adds one to the article''s view counter'),
  ('func',  'article_open',         'opens a published article'),
  ('func',  'investor_ready_founders', 'counts of founders who opted in to being seen by investors');

CREATE TEMP TABLE iso_cols AS
SELECT c.relname AS t, a.attname AS c, a.attnum, format_type(a.atttypid, a.atttypmod) AS ty, a.atttypid, a.attgenerated <> '' AS gen,
       a.attidentity <> '' AS ident,
       (SELECT confrelid::regclass::text FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'f' AND k.conkey = ARRAY[a.attnum] LIMIT 1) AS ref,
       (SELECT (regexp_match(pg_get_constraintdef(k.oid), format('\m%s = ANY \(+ARRAY\[''([^'']+)''', a.attname)))[1]
          FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'c' AND k.conkey = ARRAY[a.attnum] LIMIT 1) AS allowed
FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r';

-- a table is owned when a column names a person or their founder profile, or it hangs off an owned table
CREATE TEMP TABLE iso_owned AS
WITH RECURSIVE o AS (
  SELECT DISTINCT t FROM iso_cols
   WHERE (c IN ('user_id', 'owner_id', 'founder_id', 'founder_user_id', 'member_id') AND ty = 'uuid') OR t IN ('profiles', 'users')
  UNION
  SELECT i.t FROM iso_cols i JOIN o ON i.ref IN (o.t, 'public.' || o.t)
   WHERE i.t NOT IN ('companies', 'deals', 'investors', 'opportunities', 'company_founders', 'deal_investors')
) SELECT t FROM o WHERE t NOT IN ('company_founders', 'investors', 'companies', 'deals', 'billing_products');

DO $$ DECLARE r record; BEGIN  -- only inside this transaction
  FOR r IN SELECT conrelid::regclass AS t, conname FROM pg_constraint
            WHERE connamespace = 'public'::regnamespace AND contype = 'c' LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT IF EXISTS %I', r.t, r.conname);
  END LOOP;
  FOR r IN SELECT a.attrelid::regclass AS t, a.attname FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
            WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND a.attnum > 0 AND a.attnotnull AND NOT a.attisdropped
              AND a.attidentity = '' AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'p' AND a.attnum = ANY (k.conkey)) LOOP
    EXECUTE format('ALTER TABLE %s ALTER COLUMN %I DROP NOT NULL', r.t, r.attname);
  END LOOP;
END $$;

-- a = victim, b = other founder, c = investor, d = advisor; 1111… = the id of every victim row
SET LOCAL session_replication_role = replica;
INSERT INTO auth.users (id, email, created_at)
SELECT (repeat(x, 8) || '-0000-4000-8000-000000000000')::uuid, x || '@iso.test', now() - interval '9 days' FROM unnest(ARRAY['a','b','c','d']) x;
CREATE TEMP TABLE iso_seed_fail (t text, err text);
DO $$ DECLARE t0 text; cols text; vals text; a constant text := 'aaaaaaaa-0000-4000-8000-000000000000'; x constant text := '11111111-0000-4000-8000-000000000000'; mark text;
BEGIN
  FOR t0 IN SELECT DISTINCT t FROM iso_cols WHERE t <> 'user_roles' LOOP
    mark := CASE WHEN t0 IN (SELECT t FROM iso_owned) THEN 'SECRET_A' ELSE 'PUBLIC_M' END;
    SELECT string_agg(format('%I', c), ','), string_agg(CASE
        WHEN allowed IS NOT NULL THEN quote_literal(allowed)
        WHEN ty = 'uuid' AND (ref IN ('auth.users', 'profiles') OR c IN ('user_id', 'owner_id', 'founder_user_id', 'member_id', 'sender_id', 'posted_by_user_id')
             OR (t0 IN ('profiles', 'users') AND c = 'id')) AND c <> 'claimed_by' THEN quote_literal(a)
        WHEN ty = 'uuid' THEN quote_literal(x)
        WHEN ty = 'text' THEN quote_literal(mark)
        WHEN ty LIKE 'character varying%' THEN format('left(%L, %s)', mark, coalesce((regexp_match(ty, '\((\d+)\)'))[1], '99'))
        WHEN ty IN ('jsonb', 'json') THEN format('%L', json_build_object('s', mark))
        WHEN ty = 'boolean' THEN 'true'
        WHEN ty = 'text[]' THEN format('ARRAY[%L]', mark)
        WHEN ty = 'uuid[]' THEN format('ARRAY[%L]::uuid[]', x)
        WHEN ty IN ('integer', 'bigint', 'smallint', 'real', 'double precision') OR ty LIKE 'numeric%' THEN '1'
        WHEN ty = 'date' THEN 'current_date'
        WHEN ty LIKE 'timestamp%' THEN CASE WHEN c ~ '(expires|until)' THEN 'now() + interval ''9 days''' WHEN c ~ '(revoked|deleted)' THEN 'NULL' ELSE 'now()' END
        ELSE 'NULL' END, ',' ORDER BY attnum)
      INTO cols, vals FROM (SELECT * FROM iso_cols WHERE t = t0 AND NOT gen AND NOT ident ORDER BY attnum) q;
    SELECT string_agg(format('%I', c), ',' ORDER BY attnum) INTO cols FROM iso_cols WHERE t = t0 AND NOT gen AND NOT ident;
    BEGIN EXECUTE format('INSERT INTO public.%I (%s) VALUES (%s)', t0, cols, vals);
    EXCEPTION WHEN OTHERS THEN INSERT INTO iso_seed_fail VALUES (t0, SQLERRM); END;
  END LOOP;
END $$;
DELETE FROM public.user_roles WHERE user_id::text ~ '^([abcd])\1{7}-0000';
INSERT INTO public.user_roles (user_id, role) VALUES ('aaaaaaaa-0000-4000-8000-000000000000', 'founder'), ('bbbbbbbb-0000-4000-8000-000000000000', 'founder'),
  ('cccccccc-0000-4000-8000-000000000000', 'investor'), ('dddddddd-0000-4000-8000-000000000000', 'advisor');
SET LOCAL session_replication_role = origin;

CREATE TEMP TABLE iso_result (who text, kind text, name text, detail text);
GRANT ALL ON iso_result, iso_allow, iso_cols, iso_owned TO anon, authenticated;

DO $$ DECLARE w record; r record; snap text; before text[]; after text[]; n bigint; out text; args text; variant int; tests int := 0; saw int := 0;
  vic constant text := '(z::text LIKE ''%aaaaaaaa-0000-4000-8000%'' OR z::text LIKE ''%11111111-0000-4000-8000%'' OR z::text LIKE ''%SECRET\_A%'')';
BEGIN
  -- one fingerprint of every row the victim owns, to catch a function that changes one
  SELECT 'SELECT array_agg(h) FROM (' || string_agg(format('SELECT %L || md5(z::text) AS h FROM public.%I z WHERE ', o.t, o.t) || vic, ' UNION ALL ') || ') q'
    INTO snap FROM iso_owned o;
  FOR w IN SELECT * FROM (VALUES ('victim', 'a', 'authenticated'), ('founder', 'b', 'authenticated'), ('investor', 'c', 'authenticated'), ('advisor', 'd', 'authenticated'), ('visitor', '', 'anon')) v(who, ch, role) LOOP
    PERFORM set_config('request.jwt.claims', CASE WHEN w.ch = '' THEN '{"role":"anon"}' ELSE json_build_object('sub', repeat(w.ch, 8) || '-0000-4000-8000-000000000000', 'role', 'authenticated', 'aal', 'aal1')::text END, true);
    PERFORM set_config('request.jwt.claim.sub', CASE WHEN w.ch = '' THEN '' ELSE repeat(w.ch, 8) || '-0000-4000-8000-000000000000' END, true);
    FOR r IN SELECT o.t FROM iso_owned o ORDER BY 1 LOOP
      EXECUTE format('SET LOCAL ROLE %I', w.role);
      BEGIN EXECUTE format('SELECT count(*) FROM public.%I z WHERE ', r.t) || vic INTO n; EXCEPTION WHEN insufficient_privilege THEN n := 0; END;
      IF w.who = 'victim' THEN saw := saw + (n > 0)::int; RESET ROLE; CONTINUE; END IF;
      tests := tests + 1;
      IF n > 0 THEN INSERT INTO iso_result VALUES (w.who, 'read', r.t, n || ' rows'); END IF;
      -- change and delete: each in a block that always undoes itself
      FOR out IN SELECT unnest(ARRAY['update', 'delete']) LOOP
        n := 0; tests := tests + 1;
        BEGIN
          IF out = 'update' THEN
            EXECUTE format('UPDATE public.%I z SET %2$I = z.%2$I', r.t, (SELECT c FROM iso_cols WHERE t = r.t AND NOT gen AND NOT ident ORDER BY attnum LIMIT 1));
          ELSE EXECUTE format('DELETE FROM public.%I', r.t); END IF;
          GET DIAGNOSTICS n = ROW_COUNT;
          RAISE EXCEPTION USING ERRCODE = 'ZZ001', MESSAGE = n;
        EXCEPTION WHEN SQLSTATE 'ZZ001' THEN n := SQLERRM::bigint; WHEN OTHERS THEN n := 0; END;
        IF n > 0 THEN INSERT INTO iso_result VALUES (w.who, out, r.t, n || ' rows'); END IF;
      END LOOP;
      -- forge a row in the victim's name
      SELECT string_agg(format('%I', c), ','), string_agg(CASE WHEN c = 'id' AND r.t NOT IN ('profiles', 'users') THEN 'gen_random_uuid()' ELSE quote_literal('aaaaaaaa-0000-4000-8000-000000000000') END, ',')
        INTO args, out FROM iso_cols WHERE t = r.t AND ty = 'uuid' AND c IN ('id', 'user_id', 'owner_id', 'founder_user_id', 'posted_by_user_id');
      CONTINUE WHEN args IS NULL OR args = 'id' AND r.t NOT IN ('profiles', 'users');
      n := 0; tests := tests + 1;
      BEGIN
        EXECUTE format('INSERT INTO public.%I (%s) VALUES (%s)', r.t, args, out);
        RAISE EXCEPTION USING ERRCODE = 'ZZ001', MESSAGE = '1';
      EXCEPTION WHEN SQLSTATE 'ZZ001' THEN n := 1; WHEN OTHERS THEN n := 0; END;
      IF n > 0 THEN INSERT INTO iso_result VALUES (w.who, 'forge', r.t, 'row in the victim''s name'); END IF;
    END LOOP;
    RESET ROLE;
    CONTINUE WHEN w.who = 'victim';
    -- every function this role may call, with the victim's ids
    FOR r IN SELECT p.oid, p.proname, p.proargtypes::oid[] AS ta, p.provolatile = 'v' AS writes FROM pg_proc p
              WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f' AND p.prorettype <> 'trigger'::regtype
                AND has_function_privilege(w.role, p.oid, 'EXECUTE')
                AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e') ORDER BY 2 LOOP
      FOR variant IN 1..2 LOOP
        SELECT coalesce(string_agg(CASE format_type(ty, NULL)
            WHEN 'uuid' THEN quote_literal(CASE variant WHEN 1 THEN '11111111-0000-4000-8000-000000000000' ELSE 'aaaaaaaa-0000-4000-8000-000000000000' END) || '::uuid'
            WHEN 'text' THEN CASE variant WHEN 1 THEN quote_literal('11111111-0000-4000-8000-000000000000') ELSE quote_literal('SECRET_A') END || '::text'
            WHEN 'jsonb' THEN '''{}''::jsonb' WHEN 'integer' THEN '10' WHEN 'boolean' THEN 'true'
            ELSE 'NULL::' || format_type(ty, NULL) END, ',' ORDER BY ord), '')
          INTO args FROM unnest(r.ta) WITH ORDINALITY u(ty, ord);
        out := NULL; before := NULL; after := NULL; tests := tests + 1;
        IF r.writes THEN EXECUTE snap INTO before; END IF;
        EXECUTE format('SET LOCAL ROLE %I', w.role);
        BEGIN
          EXECUTE format('SELECT string_agg(z::text, '' '') FROM public.%I(%s) z', r.proname, args) INTO out;
          RESET ROLE;
          IF r.writes THEN EXECUTE snap INTO after; END IF;
          RAISE EXCEPTION USING ERRCODE = 'ZZ001', MESSAGE = coalesce(out, '');
        EXCEPTION WHEN SQLSTATE 'ZZ001' THEN out := SQLERRM; WHEN OTHERS THEN out := NULL; END;
        RESET ROLE;
        IF NOT before <@ after THEN INSERT INTO iso_result VALUES (w.who, 'change', r.proname, 'changed the victim''s rows'); END IF;
        -- echoing back an argument isn't a leak: only the marker counts, and only when it wasn't passed in
        IF out LIKE '%SECRET\_A%' AND variant = 1 THEN INSERT INTO iso_result VALUES (w.who, 'func', r.proname, left(out, 160)); END IF;
      END LOOP;
    END LOOP;
  END LOOP;
  RAISE NOTICE 'isolation: % attacks on % owned tables; the owner sees own rows in %', tests, (SELECT count(*) FROM iso_owned), saw;
  IF saw < 40 THEN RAISE EXCEPTION 'control failed: the victim should see their own rows (saw %)', saw; END IF;
END $$;

DO $$ DECLARE bad text; n int; BEGIN
  SELECT count(*) INTO n FROM iso_seed_fail f JOIN iso_owned USING (t);
  IF n > 0 THEN RAISE NOTICE 'not seeded: %', (SELECT string_agg(t || ' (' || err || ')', '; ') FROM iso_seed_fail JOIN iso_owned USING (t)); END IF;
  SELECT string_agg(format('%s can %s %s: %s', who, kind, name, detail), E'\n' ORDER BY kind, name, who) INTO bad
    FROM iso_result r WHERE NOT EXISTS (SELECT 1 FROM iso_allow a WHERE a.kind = r.kind AND a.name = r.name);
  IF bad IS NOT NULL THEN RAISE EXCEPTION E'cross-tenant access:\n%', bad; END IF;
END $$;
ROLLBACK;
