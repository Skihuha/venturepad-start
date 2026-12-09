-- Every bucket has a size limit and a list of allowed file types (audit #17).
\set ON_ERROR_STOP 1
DO $$
DECLARE b record;
BEGIN
  FOR b IN SELECT id, public, file_size_limit, allowed_mime_types FROM storage.buckets LOOP
    IF b.file_size_limit IS NULL OR b.allowed_mime_types IS NULL THEN
      RAISE EXCEPTION 'FAILED: bucket % has no size or type limit', b.id;
    END IF;
    IF b.public AND EXISTS (SELECT 1 FROM unnest(b.allowed_mime_types) m WHERE m !~ '^image/(jpeg|png|webp)$') THEN
      RAISE EXCEPTION 'FAILED: public bucket % allows non-photo types', b.id;
    END IF;
    RAISE NOTICE 'ok  bucket % is limited', b.id;
  END LOOP;
END $$;
\echo 'Storage limit tests passed'
