-- ── Data room platform: phases 1–4 of docs/plans/VAULT_SHARE_DATAROOM_PLAN.md ──
-- Founder side: tables below with row-level security (own rows only).
-- Investor side: only through the `dataroom` Edge Function (service role).
-- Founder AI: the `dataroom-intel` Edge Function (service role, after checking the JWT).

-- ── Documents: kind, rendering, versions, pages ─────────────────────────────────
ALTER TABLE public.vault_files
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'file',            -- pdf|slides|doc|sheet|image|video|text|link|file
  ADD COLUMN IF NOT EXISTS render_status text NOT NULL DEFAULT 'none',   -- none|processing|ready|failed|unsupported
  ADD COLUMN IF NOT EXISTS render_error text,
  ADD COLUMN IF NOT EXISTS page_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS external_url text,                          -- kind = link (Loom, YouTube, Notion, Drive…)
  ADD COLUMN IF NOT EXISTS sheet_meta jsonb,                           -- kind = sheet: [{name, rows, cols}]
  ADD COLUMN IF NOT EXISTS sha256 text,
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'upload',      -- upload|deck_master|link
  ADD COLUMN IF NOT EXISTS source_ref text;                            -- deck_master: deck_uploads.id
-- Production already had a nullable `version` column (default 1); make it dependable.
UPDATE public.vault_files SET version = 1 WHERE version IS NULL;
ALTER TABLE public.vault_files ALTER COLUMN version SET DEFAULT 1, ALTER COLUMN version SET NOT NULL;

CREATE TABLE IF NOT EXISTS public.vault_file_versions (
  file_id uuid NOT NULL REFERENCES public.vault_files(id) ON DELETE CASCADE,
  version integer NOT NULL,
  storage_path text NOT NULL,
  filename text NOT NULL,
  file_type text NOT NULL DEFAULT '',
  file_size bigint NOT NULL DEFAULT 0,
  page_count integer NOT NULL DEFAULT 0,
  change_summary text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (file_id, version)
);

CREATE TABLE IF NOT EXISTS public.vault_file_pages (
  file_id uuid NOT NULL REFERENCES public.vault_files(id) ON DELETE CASCADE,
  version integer NOT NULL,
  page_no integer NOT NULL,
  width integer,
  height integer,
  text text NOT NULL DEFAULT '',
  voice_path text,                 -- founder's voice-over for this page
  voice_seconds integer,
  tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', coalesce(text, ''))) STORED,
  PRIMARY KEY (file_id, version, page_no)
);
CREATE INDEX IF NOT EXISTS vault_file_pages_tsv_idx ON public.vault_file_pages USING gin (tsv);

-- ── Rooms ──────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.dataroom_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL,
  stage text NOT NULL DEFAULT 'seed',             -- pre_seed|seed|series_a: picks the checklist
  description text,
  branding jsonb NOT NULL DEFAULT '{}'::jsonb,    -- {accent, logo_path, welcome}
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dataroom_rooms_user_idx ON public.dataroom_rooms (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.dataroom_room_items (
  room_id uuid NOT NULL REFERENCES public.dataroom_rooms(id) ON DELETE CASCADE,
  file_id uuid NOT NULL REFERENCES public.vault_files(id) ON DELETE CASCADE,
  folder text NOT NULL DEFAULT 'Other',
  position integer NOT NULL DEFAULT 0,
  checklist_key text,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, file_id)
);

-- ── Links: what they point at and the founder's switches ──────────────────────
-- file_id set = a single-document link ("Share your deck"); room_id set = a data room.
-- Neither = the original whole-vault link (kept so existing links keep working).
-- Both cascade: deleting the deck or room deletes its links rather than widening them.
ALTER TABLE public.dataroom_shares
  ADD COLUMN IF NOT EXISTS file_id uuid REFERENCES public.vault_files(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS room_id uuid REFERENCES public.dataroom_rooms(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS verify_email boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS allow_domains text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS block_domains text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS crm_entry_id uuid REFERENCES public.crm_investor_entries(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS crm_autopilot boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS enable_qa boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS enable_ai_qa boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS notify_founder boolean NOT NULL DEFAULT true;
CREATE INDEX IF NOT EXISTS dataroom_shares_user_idx ON public.dataroom_shares (user_id, created_at DESC);

-- ── Page-level analytics ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.dataroom_page_views (
  visit_id uuid NOT NULL,
  share_id uuid NOT NULL REFERENCES public.dataroom_shares(id) ON DELETE CASCADE,
  file_id uuid NOT NULL REFERENCES public.vault_files(id) ON DELETE CASCADE,
  version integer NOT NULL,
  page_no integer NOT NULL,
  ms bigint NOT NULL DEFAULT 0,
  views integer NOT NULL DEFAULT 0,
  first_at timestamptz NOT NULL DEFAULT now(),
  last_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (visit_id, file_id, version, page_no)
);
CREATE INDEX IF NOT EXISTS dataroom_page_views_share_idx ON public.dataroom_page_views (share_id);
CREATE INDEX IF NOT EXISTS dataroom_page_views_file_idx ON public.dataroom_page_views (file_id, version);

-- Batched upsert from the viewer (one call every ~10 s per open tab, not one per page turn).
-- The Edge Function only passes files visible on that link; each item is capped at 10 minutes.
CREATE OR REPLACE FUNCTION public.dataroom_track(p_share uuid, p_visit uuid, p_items jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $fn$
  INSERT INTO public.dataroom_page_views AS pv (visit_id, share_id, file_id, version, page_no, ms, views)
  SELECT p_visit, p_share, (i->>'f')::uuid, (i->>'v')::int, (i->>'p')::int,
         least(greatest(coalesce((i->>'ms')::bigint, 0), 0), 600000),
         least(greatest(coalesce((i->>'n')::int, 0), 0), 50)
  FROM jsonb_array_elements(p_items) AS i
  ON CONFLICT (visit_id, file_id, version, page_no)
  DO UPDATE SET ms = pv.ms + EXCLUDED.ms, views = pv.views + EXCLUDED.views, last_at = now();
$fn$;
REVOKE EXECUTE ON FUNCTION public.dataroom_track(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dataroom_track(uuid, uuid, jsonb) TO service_role;

-- ── Optional email verification (one-time codes) ────────────────────────────────
CREATE TABLE IF NOT EXISTS public.dataroom_email_codes (
  id bigserial PRIMARY KEY,
  share_id uuid NOT NULL REFERENCES public.dataroom_shares(id) ON DELETE CASCADE,
  email text NOT NULL,
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dataroom_email_codes_lookup_idx ON public.dataroom_email_codes (share_id, email, created_at DESC);

-- ── Q&A ────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.dataroom_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  share_id uuid NOT NULL REFERENCES public.dataroom_shares(id) ON DELETE CASCADE,
  visit_id uuid,
  viewer_name text,
  viewer_email text,
  file_id uuid REFERENCES public.vault_files(id) ON DELETE SET NULL,
  page_no integer,
  body text NOT NULL,
  answer text,
  answer_source text,                               -- founder|ai|answer_bank
  citations jsonb NOT NULL DEFAULT '[]'::jsonb,     -- [{file_id, page_no, title}]
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'answered', 'ai_answered', 'hidden')),
  created_at timestamptz NOT NULL DEFAULT now(),
  answered_at timestamptz
);
CREATE INDEX IF NOT EXISTS dataroom_questions_share_idx ON public.dataroom_questions (share_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.dataroom_answer_bank (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  question text NOT NULL,
  answer text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dataroom_answer_bank_user_idx ON public.dataroom_answer_bank (user_id);

-- ── AI insights (pre-flight, consistency audit, shadow investor, practice, changes) ──
CREATE TABLE IF NOT EXISTS public.dataroom_insights (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('preflight', 'audit', 'shadow', 'practice', 'changes', 'identity')),
  subject_type text NOT NULL,          -- file|room|share
  subject_id uuid NOT NULL,
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dataroom_insights_lookup_idx ON public.dataroom_insights (user_id, kind, subject_id, created_at DESC);

-- ── Investor updates (after the raise, or between meetings) ────────────────────
CREATE TABLE IF NOT EXISTS public.dataroom_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  room_id uuid REFERENCES public.dataroom_rooms(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  kpis jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{label, value, change}]
  published_at timestamptz,
  emailed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dataroom_updates_room_idx ON public.dataroom_updates (room_id, published_at DESC);

-- ── Exchange-rate cache for the sheet viewer's currency toggle ─────────────────
CREATE TABLE IF NOT EXISTS public.dataroom_fx (
  base text PRIMARY KEY,
  rates jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now()
);

-- ── Grants + row-level security ─────────────────────────────────────────────────
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vault_file_versions, public.vault_file_pages,
  public.dataroom_rooms, public.dataroom_room_items, public.dataroom_answer_bank, public.dataroom_updates TO authenticated;
GRANT SELECT ON public.dataroom_page_views, public.dataroom_insights TO authenticated;
GRANT DELETE ON public.dataroom_insights TO authenticated;
GRANT SELECT, UPDATE ON public.dataroom_questions TO authenticated;
GRANT ALL ON public.vault_file_versions, public.vault_file_pages, public.dataroom_rooms, public.dataroom_room_items,
  public.dataroom_page_views, public.dataroom_email_codes, public.dataroom_questions, public.dataroom_answer_bank,
  public.dataroom_insights, public.dataroom_updates, public.dataroom_fx TO service_role;
GRANT USAGE ON SEQUENCE public.dataroom_email_codes_id_seq TO service_role;

ALTER TABLE public.vault_file_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vault_file_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dataroom_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dataroom_room_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dataroom_page_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dataroom_email_codes ENABLE ROW LEVEL SECURITY;   -- no policies: service role only
ALTER TABLE public.dataroom_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dataroom_answer_bank ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dataroom_insights ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dataroom_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dataroom_fx ENABLE ROW LEVEL SECURITY;             -- no policies: service role only

DROP POLICY IF EXISTS "Own file versions" ON public.vault_file_versions;
CREATE POLICY "Own file versions" ON public.vault_file_versions FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.vault_files f WHERE f.id = file_id AND f.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.vault_files f WHERE f.id = file_id AND f.user_id = auth.uid()));

DROP POLICY IF EXISTS "Own file pages" ON public.vault_file_pages;
CREATE POLICY "Own file pages" ON public.vault_file_pages FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.vault_files f WHERE f.id = file_id AND f.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.vault_files f WHERE f.id = file_id AND f.user_id = auth.uid()));

DROP POLICY IF EXISTS "Own rooms" ON public.dataroom_rooms;
CREATE POLICY "Own rooms" ON public.dataroom_rooms FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- A room item must join the founder's own room to the founder's own file.
DROP POLICY IF EXISTS "Own room items" ON public.dataroom_room_items;
CREATE POLICY "Own room items" ON public.dataroom_room_items FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.dataroom_rooms r WHERE r.id = room_id AND r.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.dataroom_rooms r WHERE r.id = room_id AND r.user_id = auth.uid())
          AND EXISTS (SELECT 1 FROM public.vault_files f WHERE f.id = file_id AND f.user_id = auth.uid()));

DROP POLICY IF EXISTS "Owners read page views" ON public.dataroom_page_views;
CREATE POLICY "Owners read page views" ON public.dataroom_page_views FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.dataroom_shares s WHERE s.id = share_id AND s.user_id = auth.uid()));

DROP POLICY IF EXISTS "Owners read questions" ON public.dataroom_questions;
CREATE POLICY "Owners read questions" ON public.dataroom_questions FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.dataroom_shares s WHERE s.id = share_id AND s.user_id = auth.uid()));
DROP POLICY IF EXISTS "Owners answer questions" ON public.dataroom_questions;
CREATE POLICY "Owners answer questions" ON public.dataroom_questions FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.dataroom_shares s WHERE s.id = share_id AND s.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.dataroom_shares s WHERE s.id = share_id AND s.user_id = auth.uid()));

DROP POLICY IF EXISTS "Own answer bank" ON public.dataroom_answer_bank;
CREATE POLICY "Own answer bank" ON public.dataroom_answer_bank FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Own insights read" ON public.dataroom_insights;
CREATE POLICY "Own insights read" ON public.dataroom_insights FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Own insights delete" ON public.dataroom_insights;
CREATE POLICY "Own insights delete" ON public.dataroom_insights FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Own updates" ON public.dataroom_updates;
CREATE POLICY "Own updates" ON public.dataroom_updates FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id AND (room_id IS NULL OR EXISTS (
    SELECT 1 FROM public.dataroom_rooms r WHERE r.id = room_id AND r.user_id = auth.uid())));

-- A link may only point at the founder's own file / room / CRM entry.
CREATE OR REPLACE FUNCTION public.dataroom_shares_check_targets()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
  IF NEW.file_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.vault_files WHERE id = NEW.file_id AND user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Document not found' USING ERRCODE = '42501';
  END IF;
  IF NEW.room_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.dataroom_rooms WHERE id = NEW.room_id AND user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'Data room not found' USING ERRCODE = '42501';
  END IF;
  IF NEW.crm_entry_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.crm_investor_entries c JOIN public.founder_profiles fp ON fp.id = c.founder_id
    WHERE c.id = NEW.crm_entry_id AND fp.user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'CRM investor not found' USING ERRCODE = '42501';
  END IF;
  NEW.allow_domains := ARRAY(SELECT DISTINCT lower(trim(both '@ ' from d)) FROM unnest(NEW.allow_domains) d WHERE trim(d) <> '');
  NEW.block_domains := ARRAY(SELECT DISTINCT lower(trim(both '@ ' from d)) FROM unnest(NEW.block_domains) d WHERE trim(d) <> '');
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS dataroom_shares_check_targets ON public.dataroom_shares;
CREATE TRIGGER dataroom_shares_check_targets BEFORE INSERT OR UPDATE ON public.dataroom_shares
  FOR EACH ROW EXECUTE FUNCTION public.dataroom_shares_check_targets();

DROP TRIGGER IF EXISTS dataroom_rooms_updated ON public.dataroom_rooms;
CREATE TRIGGER dataroom_rooms_updated BEFORE UPDATE ON public.dataroom_rooms
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
DROP TRIGGER IF EXISTS dataroom_answer_bank_updated ON public.dataroom_answer_bank;
CREATE TRIGGER dataroom_answer_bank_updated BEFORE UPDATE ON public.dataroom_answer_bank
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ── Storage: rendered pages (WebP), sheet data (JSON), voice-overs (audio) ─────
UPDATE storage.buckets
SET allowed_mime_types = (
  SELECT ARRAY(SELECT DISTINCT unnest(coalesce(allowed_mime_types, '{}') ||
    ARRAY['application/json', 'audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg'])))
WHERE id = 'vault';

-- Re-rendering a page overwrites its image, which needs UPDATE on the founder's own objects.
DROP POLICY IF EXISTS "Own vault objects update" ON storage.objects;
CREATE POLICY "Own vault objects update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'vault' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'vault' AND (storage.foldername(name))[1] = auth.uid()::text);
