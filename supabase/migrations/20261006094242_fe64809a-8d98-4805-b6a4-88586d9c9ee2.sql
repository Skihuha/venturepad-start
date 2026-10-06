CREATE TABLE public.vault_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  filename text NOT NULL,
  storage_path text NOT NULL,
  display_name text,
  description text,
  file_type text NOT NULL DEFAULT '',
  file_size bigint NOT NULL DEFAULT 0,
  category text NOT NULL DEFAULT 'general',
  section text NOT NULL DEFAULT 'other',
  is_featured boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vault_files TO authenticated;
GRANT ALL ON public.vault_files TO service_role;
ALTER TABLE public.vault_files ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own vault files" ON public.vault_files FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE TRIGGER vault_files_updated BEFORE UPDATE ON public.vault_files FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.vault_identity (
  user_id uuid PRIMARY KEY DEFAULT auth.uid(),
  profile jsonb NOT NULL DEFAULT '{}'::jsonb,
  dna jsonb NOT NULL DEFAULT '{}'::jsonb,
  voice jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vault_identity TO authenticated;
GRANT ALL ON public.vault_identity TO service_role;
ALTER TABLE public.vault_identity ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own vault identity" ON public.vault_identity FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE TRIGGER vault_identity_updated BEFORE UPDATE ON public.vault_identity FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.dataroom_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  token text NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(16), 'hex'),
  label text,
  investor_name text,
  investor_email text,
  investor_firm text,
  requires_nda boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  expires_at timestamptz,
  total_views integer NOT NULL DEFAULT 0,
  last_viewed_at timestamptz,
  visible_sections jsonb NOT NULL DEFAULT '[]'::jsonb,
  allowed_file_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.dataroom_shares TO authenticated;
GRANT ALL ON public.dataroom_shares TO service_role;
ALTER TABLE public.dataroom_shares ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own dataroom shares" ON public.dataroom_shares FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE public.dataroom_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  share_id uuid NOT NULL REFERENCES public.dataroom_shares(id) ON DELETE CASCADE,
  viewer_name text,
  viewer_email text,
  event text NOT NULL DEFAULT 'view',
  files_viewed jsonb NOT NULL DEFAULT '[]'::jsonb,
  duration_seconds integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.dataroom_views TO authenticated;
GRANT ALL ON public.dataroom_views TO service_role;
ALTER TABLE public.dataroom_views ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read views" ON public.dataroom_views FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.dataroom_shares s WHERE s.id = share_id AND s.user_id = auth.uid()));

CREATE POLICY "Own vault objects read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'vault' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "Own vault objects insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'vault' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "Own vault objects delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'vault' AND (storage.foldername(name))[1] = auth.uid()::text);