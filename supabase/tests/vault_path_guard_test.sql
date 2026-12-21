-- §2 CRITICAL regression: a vault_files / vault_file_versions row's storage_path must
-- stay under the owner's own "{uid}/…" folder, so nobody can point their own row at
-- another founder's object and read it through a data room (review 2026-12, §2).
\set ON_ERROR_STOP 1
BEGIN;

CREATE FUNCTION pg_temp.refused(stmt text, name text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE passed boolean := false;
BEGIN
  BEGIN EXECUTE stmt; passed := true;
  EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'ok  % (refused: %)', name, SQLERRM; END;
  IF passed THEN RAISE EXCEPTION 'FAILED: % (was allowed)', name; END IF;
END $$;
CREATE FUNCTION pg_temp.allowed(stmt text, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN EXECUTE stmt; RAISE NOTICE 'ok  %', name; END $$;

INSERT INTO auth.users (id, email, created_at) VALUES
  ('11111111-1111-1111-1111-1111111111a1', 'vault-a@test.local', now()),
  ('22222222-2222-2222-2222-2222222222b2', 'vault-b@test.local', now());

-- A owns a file under their own folder: allowed.
SELECT pg_temp.allowed($$
  INSERT INTO public.vault_files (id, user_id, filename, storage_path, file_type, file_size, kind)
  VALUES ('33333333-3333-3333-3333-3333333333f1', '11111111-1111-1111-1111-1111111111a1',
          'own.pdf', '11111111-1111-1111-1111-1111111111a1/own.pdf', 'application/pdf', 10, 'pdf')
$$, 'own-folder vault file is allowed');

-- A tries to register a file pointing at B's folder: refused.
SELECT pg_temp.refused($$
  INSERT INTO public.vault_files (user_id, filename, storage_path, file_type, file_size, kind)
  VALUES ('11111111-1111-1111-1111-1111111111a1', 'steal.pdf',
          '22222222-2222-2222-2222-2222222222b2/secret.pdf', 'application/pdf', 10, 'pdf')
$$, 'cross-tenant storage_path is refused on insert');

-- A tries to repoint an existing own file at B's folder: refused.
SELECT pg_temp.refused($$
  UPDATE public.vault_files SET storage_path = '22222222-2222-2222-2222-2222222222b2/secret.pdf'
  WHERE id = '33333333-3333-3333-3333-3333333333f1'
$$, 'cross-tenant storage_path is refused on update');

-- A links a version at B's folder: refused.
SELECT pg_temp.refused($$
  INSERT INTO public.vault_file_versions (file_id, version, storage_path, filename, file_type, file_size)
  VALUES ('33333333-3333-3333-3333-3333333333f1', 2,
          '22222222-2222-2222-2222-2222222222b2/secret.pdf', 'v2.pdf', 'application/pdf', 10)
$$, 'cross-tenant version storage_path is refused');

-- A link row (no storage object) is allowed with an empty path.
SELECT pg_temp.allowed($$
  INSERT INTO public.vault_files (user_id, filename, storage_path, file_type, file_size, kind, external_url)
  VALUES ('11111111-1111-1111-1111-1111111111a1', 'a link', '', 'text/html', 0, 'link', 'https://example.com')
$$, 'link row with no storage object is allowed');

ROLLBACK;
\echo 'Vault path guard tests passed'
