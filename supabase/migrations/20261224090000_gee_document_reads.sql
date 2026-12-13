-- ─────────────────────────────────────────────────────────────────────────────
-- Gee reads the founder's own Vault files (pitch deck, business plan, financial
-- model) once per file version and keeps what they state in gee_facts (source
-- 'document', verification 'ai_extracted', with file, page and quote in note).
-- This table remembers which versions were read, so a file is read again only
-- when a new version is uploaded.
--
-- Only the `gee` Edge Function (service role) writes it; founders may read their
-- own rows. Additive and safe to run twice. Rollback:
--   DROP TABLE IF EXISTS public.gee_document_reads;
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.gee_document_reads (
  file_id        uuid NOT NULL REFERENCES public.vault_files(id) ON DELETE CASCADE,
  version        integer NOT NULL,
  user_id        uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status         text NOT NULL CHECK (status IN ('read', 'failed', 'empty')),
  kind           text CHECK (length(kind) <= 40),
  pages          integer NOT NULL DEFAULT 0 CHECK (pages >= 0),
  facts          integer NOT NULL DEFAULT 0 CHECK (facts >= 0),
  dropped        integer NOT NULL DEFAULT 0 CHECK (dropped >= 0),
  model          text CHECK (length(model) <= 120),
  prompt_version text CHECK (length(prompt_version) <= 40),
  read_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (file_id, version)
);
CREATE INDEX IF NOT EXISTS gee_document_reads_user_idx ON public.gee_document_reads (user_id, read_at DESC);

ALTER TABLE public.gee_document_reads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gee_document_reads FROM anon, authenticated;
GRANT ALL ON public.gee_document_reads TO service_role;
GRANT SELECT ON public.gee_document_reads TO authenticated;
DROP POLICY IF EXISTS "Own rows" ON public.gee_document_reads;
CREATE POLICY "Own rows" ON public.gee_document_reads FOR SELECT TO authenticated USING (user_id = auth.uid());
