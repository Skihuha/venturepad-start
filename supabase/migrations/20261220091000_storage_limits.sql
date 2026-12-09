-- ── Upload limits on every bucket (audit #17) ────────────────────────────────
-- advisor-photos is public, so an HTML or SVG file there would be served from our
-- storage domain: only plain photo types are allowed now. The other two buckets
-- get size and type limits matching what the app actually uploads.
-- Rollback: set allowed_mime_types / file_size_limit back to NULL.
UPDATE storage.buckets SET
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
WHERE id = 'advisor-photos';

UPDATE storage.buckets SET
  file_size_limit = 26214400,
  allowed_mime_types = ARRAY[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/msword',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel',
    'text/csv', 'text/plain', 'image/jpeg', 'image/png', 'image/webp']
WHERE id = 'advisor-files';

UPDATE storage.buckets SET
  file_size_limit = 52428800,
  allowed_mime_types = ARRAY[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/jpeg', 'image/png', 'image/webp']
WHERE id = 'ventureprep-uploads';
